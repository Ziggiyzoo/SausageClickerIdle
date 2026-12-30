// Deploys a pull request's build to a throwaway Pages project, checks it is live, and deletes it, so a wrangler, Node, Vite
// or public/_headers change that breaks the deploy fails its pull request instead of the owner's next production deploy.
// The proposed deploy-test job in ci.yaml runs it on every pull request with DEV_DEPLOY_SECRET from the development
// environment: a token for a separate Cloudflare test account, never DEPLOY_TOKEN. docs/deploy.md has the setup.
//
// It shares the production deploy's steps (scripts/deploy-pages.mjs), and its log goes through the same redactor, because
// the repository's Actions logs are public (security.md; ASVS 5.0.0 13.3.1, 16.2.5). It catches a broken wrangler, not a
// malicious one, and it does not cover the custom domain's zone settings, which only the production deploy checks.
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import {
  BRANCH,
  LIVE,
  MAX_PAGES,
  PROJECT,
  PROJECT_NOT_FOUND,
  SUBDOMAIN,
  cloudflare,
  describeFailure,
  findAccount,
  liveCheck,
  readDist,
  reason,
  redactor,
  runChild,
  succeeded,
  upload,
} from './deploy-pages.mjs'

export const SECRET = 'DEV_DEPLOY_SECRET'
export const PREFIX = 'sausage-clicker-ci-'
// Every name goes through this before it is put in a DELETE path, so nothing but a test project can be deleted.
const TEST_PROJECT = /^sausage-clicker-ci-\d+-\d+$/
const RUN_ID = /^[1-9]\d{0,14}$/
const RUN_ATTEMPT = /^[1-9]\d{0,3}$/
// Longer than the job's 20-minute limit, so a sweep never deletes the project of a run still in progress.
export const SWEEP_AGE_MS = 3_600_000
// Date.parse reads "123" as the year 123, which would make a project look old.
const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/
// Wrangler pages the project list 10 at a time and stops at the first short page.
const PAGE_SIZE = 10

// What a pull request must touch for its deploy to be tested: wrangler and its lockfile, what the build ships or reads,
// the Node line, and the deploy scripts and workflows. docs/deploy.md lists the same paths. A folder ends in "/".
export const WATCHED = [
  'deploy/',
  'public/',
  'package.json',
  'package-lock.json',
  'toolchain.env',
  'index.html',
  'vite.config.ts',
  'scripts/deploy.sh',
  'scripts/deploy-pages.mjs',
  'scripts/deploy-test.mjs',
  'scripts/pages-headers.mjs',
  'scripts/check-release-bundle.mjs',
  '.github/workflows/ci.yaml',
  '.github/workflows/deploy.yaml',
]

export const touchesDeploy = (files) =>
  files.some((file) => WATCHED.some((path) => (path.endsWith('/') ? file.startsWith(path) : file === path)))

/**
 * The files a pull request changes, read from the merge commit GitHub tests it on: its first parent is the base branch.
 * Undefined when HEAD is not a merge or git fails, which the caller treats as a deploy-relevant change.
 */
export function changedFiles(cwd) {
  const git = (...args) => spawnSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  if (git('rev-parse', '--verify', '--quiet', 'HEAD^2').status !== 0) return undefined
  // Without renames, a file moved out of a watched path is listed under its old name too.
  const diff = git('diff', '-z', '--name-only', '--no-renames', '--no-ext-diff', 'HEAD^1', 'HEAD')
  if (diff.status !== 0) return undefined
  return diff.stdout.split('\0').filter((file) => file !== '')
}

const BUILD = [
  ['npm', ['ci', '--no-audit', '--no-fund'], 'npm ci'],
  ['npm', ['run', 'build'], 'npm run build'],
  [process.execPath, ['scripts/check-release-bundle.mjs', 'dist'], 'the release-bundle check'],
]

/**
 * @param {{ env: Record<string, string | undefined>, root: string, fetch: typeof fetch,
 *   run: (command: string, args: string[], options: { env: Record<string, string | undefined>, cwd: string,
 *   redact: (text: string) => string }) => Promise<number>, log: (line: string) => void, error: (line: string) => void,
 *   wait: (ms: number) => Promise<void>, changes: () => string[] | undefined, now: () => number }} io
 * @returns {Promise<number>} the exit status
 */
export async function deployTest({ env, root, fetch, run, log, error, wait, changes, now }) {
  const token = env[SECRET]
  const secrets = [token, env.DEPLOY_TOKEN]
  const redact = (text) => redactor(secrets)(text)
  const say = (line) => log(redact(`deploy-test: ${line}`))
  const fail = (line) => {
    error(redact(`deploy-test: ${line}`))
    return 1
  }
  try {
    // A pull request job never gets the production environment, so DEPLOY_TOKEN here, even empty, means the job is wired
    // to it by mistake. Checked before anything else so that mistake fails every pull request.
    if (env.DEPLOY_TOKEN !== undefined)
      return fail('DEPLOY_TOKEN is set; the deploy test must never run with the production token.')

    let files
    try {
      files = changes()
    } catch {
      files = undefined
    }
    if (files === undefined) say("could not list the pull request's files, so its deploy is tested.")
    else if (!touchesDeploy(files)) {
      say('no deploy-relevant file changed, so there is nothing to test.')
      return 0
    }

    // Fails closed: a pull request without the secret (from a fork, or before the owner adds it) cannot pass this check.
    if (token === undefined || token === '')
      return fail(`${SECRET} is not set; it is set in the development environment (docs/deploy.md).`)
    const runId = env.GITHUB_RUN_ID ?? ''
    const attempt = env.GITHUB_RUN_ATTEMPT ?? ''
    if (!RUN_ID.test(runId)) return fail('GITHUB_RUN_ID is not a run number; run this from the deploy-test job.')
    if (!RUN_ATTEMPT.test(attempt))
      return fail('GITHUB_RUN_ATTEMPT is not an attempt number; run this from the deploy-test job.')
    const name = `${PREFIX}${runId}-${attempt}`

    // npm ci runs every dependency's install script, so the build never sees the secret, and no request is made until it
    // passes.
    const base = { ...env }
    delete base[SECRET]
    for (const [command, args, what] of BUILD) {
      const code = await run(command, args, { env: base, cwd: root, redact })
      if (code !== 0) return fail(`${what} exited with ${code}; nothing was deployed.`)
    }
    const dist = readDist(root)
    if (dist.problem !== undefined) return fail(dist.problem)

    const call = cloudflare({ fetch, token })
    const account = await findAccount({ call, secret: SECRET, secrets, redact })
    if (account.problem !== undefined) return fail(account.problem)
    const projects = `/accounts/${account.id}/pages/projects`

    // Every page is read before anything is created or deleted. An account holding the production project means the
    // secret is a production token, and nothing is touched.
    const list = async () => {
      const all = []
      for (let page = 1; ; page++) {
        if (page > MAX_PAGES) return { problem: `the project list runs past ${MAX_PAGES} pages` }
        const listed = await call('list the Pages projects', `${projects}?per_page=${PAGE_SIZE}&page=${page}`)
        if (listed.problem !== undefined) return { problem: listed.problem }
        if (!succeeded(listed.response))
          return { problem: `could not list the Pages projects: ${describeFailure(listed.response, redact)}` }
        const result = listed.response.body.result
        if (!Array.isArray(result)) return { problem: 'the project list Cloudflare returned is not a list' }
        all.push(...result)
        if (result.length < PAGE_SIZE) break
      }
      if (all.some((project) => project?.name === PROJECT))
        return {
          problem: `the account holds the production project ${PROJECT}, so ${SECRET} is not a token for the separate test account (docs/deploy.md)`,
        }
      return { projects: all }
    }
    // Resolves to { deleted }, { missing } when Cloudflare says the project does not exist, or { problem }.
    const remove = async (project) => {
      if (!TEST_PROJECT.test(project)) return { problem: 'the name is not a test project name' }
      const gone = await call('delete a test project', `${projects}/${project}`, { method: 'DELETE' })
      if (gone.problem !== undefined) return { problem: gone.problem }
      if (succeeded(gone.response)) return { deleted: true }
      const errors = gone.response.body?.errors
      if (gone.response.status === 404 && Array.isArray(errors) && errors.some((e) => e?.code === PROJECT_NOT_FOUND))
        return { missing: true }
      return { problem: describeFailure(gone.response, redact) }
    }

    const guard = await list()
    if (guard.problem !== undefined) return fail(`${guard.problem}; nothing was created.`)

    // From here the project may exist, so it is deleted whatever happens, even after a create lost on the network.
    const tested = await (async () => {
      try {
        const made = await call('create the test project', projects, {
          method: 'POST',
          body: JSON.stringify({ name, production_branch: BRANCH }),
        })
        if (made.problem !== undefined) return fail(made.problem)
        if (!succeeded(made.response))
          return fail(`could not create the test project: ${describeFailure(made.response, redact)}`)
        const { subdomain, production_branch: productionBranch } = made.response.body.result ?? {}
        if (productionBranch !== BRANCH)
          return fail(`the test project ${name} has a production branch other than ${BRANCH}.`)
        if (typeof subdomain !== 'string' || !SUBDOMAIN.test(subdomain))
          return fail(`the test project ${name} has no pages.dev address this script recognizes.`)
        say(`created the test project ${name}.`)

        const uploaded = await upload({ run, env, root, redact, secret: SECRET, id: account.id, project: name })
        if (uploaded.problem !== undefined) return fail(uploaded.problem)
        const address = `https://${subdomain}`
        const pending = await liveCheck({ fetch, addresses: [address], page: dist.page, headers: dist.headers, wait })
        if (pending.size > 0)
          return fail(`${address} is not live with this build after ${LIVE.tries} tries: ${pending.get(address)}.`)
        say(`live at ${address} with this build and the headers in public/_headers.`)
        return 0
      } catch (e) {
        return fail(`stopped: ${reason(e)}`)
      }
    })()

    let cleaned = 0
    const own = await remove(name)
    if (own.deleted) say(`deleted the test project ${name}.`)
    else if (own.missing) say(`the test project ${name} was never created, so there is nothing to delete.`)
    else
      cleaned = fail(
        `could not delete the test project ${name} (${own.problem}); the next deploy-test run's sweep deletes it once it is an hour old.`,
      )

    // Projects left by cancelled or failed runs. This run's own project was handled above.
    const sweep = await list()
    if (sweep.problem !== undefined) return fail(`the sweep for leftover test projects stopped: ${sweep.problem}.`)
    const stale = sweep.projects
      .filter(
        (project) =>
          typeof project?.name === 'string' &&
          TEST_PROJECT.test(project.name) &&
          project.name !== name &&
          typeof project.created_on === 'string' &&
          ISO_DATE.test(project.created_on) &&
          now() - Date.parse(project.created_on) > SWEEP_AGE_MS,
      )
      .map((project) => project.name)
    const failures = []
    for (const project of stale) {
      const left = await remove(project)
      if (left.problem !== undefined) failures.push(left.problem)
    }
    if (failures.length > 0)
      cleaned = fail(
        `${failures.length} of ${stale.length} leftover test projects could not be deleted (${failures[0]}); the next run tries again.`,
      )
    else if (stale.length > 0)
      say(`deleted ${stale.length} leftover test project${stale.length === 1 ? '' : 's'} from earlier runs.`)
    return tested === 0 && cleaned === 0 ? 0 : 1
  } catch (e) {
    return fail(`stopped: ${reason(e)}`)
  }
}

if (import.meta.main) {
  const root = fileURLToPath(new URL('..', import.meta.url))
  process.exitCode = await deployTest({
    env: process.env,
    root,
    fetch: globalThis.fetch,
    run: runChild,
    log: (line) => console.log(line),
    error: (line) => console.error(line),
    wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    changes: () => changedFiles(root),
    now: () => Date.now(),
  })
}
