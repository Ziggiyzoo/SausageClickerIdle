import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
// @ts-expect-error plain .mjs script with no type declarations
import { BRANCH, LIVE, MAX_PAGES, PROJECT, WRANGLER } from '../../scripts/deploy-pages.mjs'
// @ts-expect-error plain .mjs script with no type declarations
import { buildForTest, changedFiles, cleanUp, deployTest, PREFIX, SECRET } from '../../scripts/deploy-test.mjs'
// @ts-expect-error plain .mjs script with no type declarations
import { SWEEP_AGE_MS, touchesDeploy, WATCHED } from '../../scripts/deploy-test.mjs'
import { cfError, fakeFetch, json, type Call, type Reply } from './support/cloudflare-fake.ts'

// scripts/deploy-test.mjs deploys a pull request's build to a throwaway Pages project in a separate test account, checks it
// and deletes it. Its build mode runs in a job without the secret; its deploy and clean-up modes hold it. Every account
// detail below is synthetic. The repository's Actions logs are public, so each case also checks that no line carries the
// token, the account ID, the account name or an email address (security.md; ASVS 5.0.0 13.3.1, 16.2.5).
const TOKEN = 'synthetic-test-token-Kp27vWq9'
const PROD_TOKEN = 'synthetic-prod-token-Hh55'
const ACCOUNT = { id: 'fedcba9876543210fedcba9876543210', name: 'tester@example.com’s Account' }
const RUN_ID = '12345678901'
const NAME = `${PREFIX}${RUN_ID}-1`
const SUBDOMAIN = `${NAME}.pages.dev`
const HEADERS = ['/*', "  Content-Security-Policy: default-src 'self'", '  X-Content-Type-Options: nosniff', ''].join(
  '\n',
)
const ENTRY = '/assets/index-Zz98Yy76.js'
const PAGE = `<!doctype html><script type="module" crossorigin src="${ENTRY}"></script>`
const liveHeaders = { 'content-security-policy': "default-src 'self'", 'x-content-type-options': 'nosniff' }
const CACHE_DEFAULT = 'public, max-age=0, must-revalidate'
const CACHE_POLICY = `${CACHE_DEFAULT}, no-transform`
const CACHE_HEADERS = `${HEADERS}/\n  Cache-Control: ${CACHE_POLICY}\n`
const cacheFiles = { 'public/_headers': CACHE_HEADERS, 'dist/_headers': CACHE_HEADERS }
const NOW = Date.parse('2026-12-30T12:00:00Z')
const ago = (ms: number) => new Date(NOW - ms).toISOString()

const dirs: string[] = []
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })))
const temp = () => {
  const dir = mkdtempSync(join(tmpdir(), 'deploy-test-'))
  dirs.push(dir)
  return dir
}
// The build is faked, so dist/ is written up front, as `npm run build` or the artifact download would leave it.
const repo = (files: Record<string, string | undefined> = {}) => {
  const root = temp()
  const all = { 'public/_headers': HEADERS, 'dist/_headers': HEADERS, 'dist/index.html': PAGE, ...files }
  for (const [name, text] of Object.entries(all)) {
    if (text === undefined) continue
    mkdirSync(join(root, name, '..'), { recursive: true })
    writeFileSync(join(root, name), text)
  }
  return root
}

const API = 'https://api.cloudflare.com/client/v4'
const PROJECTS = `${API}/accounts/${ACCOUNT.id}/pages/projects`
const routes = {
  accounts: `GET ${API}/accounts?per_page=50`,
  list: (page: number) => `GET ${PROJECTS}?per_page=10&page=${page}`,
  create: `POST ${PROJECTS}`,
  live: `GET https://${SUBDOMAIN}/`,
  liveEntry: `GET https://${SUBDOMAIN}${ENTRY}`,
  remove: (name: string) => `DELETE ${PROJECTS}/${name}`,
}
const listed = (projects: object[]) => json(projects)
const created = (fields: object = {}) =>
  json({ name: NAME, subdomain: SUBDOMAIN, production_branch: BRANCH, ...fields })
const notFound = cfError(404, 8000007, 'Project not found.')
// The first list is the guard's, the second the sweep's, read after this run's project is gone.
const okRoutes = (): Record<string, Reply | Reply[]> => ({
  [routes.accounts]: json([ACCOUNT]),
  [routes.list(1)]: [listed([{ name: 'unrelated-site', created_on: ago(86_400_000) }]), listed([])],
  [routes.create]: created(),
  [routes.live]: { body: PAGE, headers: liveHeaders },
  [routes.liveEntry]: { headers: { 'content-encoding': 'br' } },
  [routes.remove(NAME)]: json(null),
})

type Env = Record<string, string | undefined>
type Run = { command: string; args: string[]; env: Env; cwd: string }
type Changes = string[] | undefined | (() => never)
const ENV: Env = {
  [SECRET]: TOKEN,
  GITHUB_RUN_ID: RUN_ID,
  GITHUB_RUN_ATTEMPT: '1',
  BUILD_RESULT: 'success',
  PATH: '/usr/bin',
  HOME: '/home/runner',
}
const BUILD_ENV: Env = { GITHUB_RUN_ID: RUN_ID, GITHUB_RUN_ATTEMPT: '1', PATH: '/usr/bin', HOME: '/home/runner' }
const DEPLOY_FILES = ['deploy/package-lock.json']
const DOCS_FILES = ['src/main.ts', 'docs/deploy.md', 'tests/make/deploy-pages.test.ts']
// The change reader records the environment git would run with.
const reader = (files: Changes, envs: Env[]) => (env: Env) => {
  envs.push(env)
  return typeof files === 'function' ? files() : files
}

const go = async (
  opts: {
    mode?: 'deploy' | 'clean-up'
    root?: string
    table?: Record<string, Reply | Reply[]>
    status?: number[]
    env?: Env
    changes?: Changes
  } = {},
) => {
  const root = opts.root ?? repo()
  const { fetch, calls } = fakeFetch(opts.table ?? okRoutes())
  const runs: Run[] = []
  const lines: string[] = []
  const statuses = [...(opts.status ?? [])]
  const waits: number[] = []
  const gitEnvs: Env[] = []
  const main = opts.mode === 'clean-up' ? cleanUp : deployTest
  const code = await main({
    env: opts.env ?? ENV,
    root,
    fetch,
    // Each child prints a line naming every secret it could know, as wrangler's API errors do, through the redactor it is
    // given. Before the account is looked up it can know only the token.
    run: async (command: string, args: string[], o: { env: Env; cwd: string; redact: (t: string) => string }) => {
      runs.push({ command, args, env: o.env, cwd: o.cwd })
      const known = calls.some((c) => c.url === `${API}/accounts?per_page=50`)
      lines.push(
        o.redact(`${command}: ${TOKEN}${known ? ` GET /accounts/${ACCOUNT.id}/pages for ${ACCOUNT.name}` : ''}`),
      )
      return statuses.shift() ?? 0
    },
    log: (line: string) => lines.push(line),
    error: (line: string) => lines.push(line),
    wait: async (ms: number) => void waits.push(ms),
    changes: reader('changes' in opts ? opts.changes : DEPLOY_FILES, gitEnvs),
    now: () => NOW,
  })
  return { code, calls, runs, out: lines.join('\n'), waits, gitEnvs }
}

const build = async (opts: { root?: string; status?: number[]; env?: Env; changes?: Changes } = {}) => {
  const root = opts.root ?? repo()
  const runs: Run[] = []
  const lines: string[] = []
  const outputs: string[] = []
  const statuses = [...(opts.status ?? [])]
  const gitEnvs: Env[] = []
  const code = await buildForTest({
    env: opts.env ?? BUILD_ENV,
    root,
    run: async (command: string, args: string[], o: { env: Env; cwd: string; redact: (t: string) => string }) => {
      runs.push({ command, args, env: o.env, cwd: o.cwd })
      lines.push(o.redact(`${command}: built`))
      return statuses.shift() ?? 0
    },
    log: (line: string) => lines.push(line),
    error: (line: string) => lines.push(line),
    changes: reader('changes' in opts ? opts.changes : DEPLOY_FILES, gitEnvs),
    output: (line: string) => outputs.push(line),
  })
  return { code, runs, out: lines.join('\n'), outputs, gitEnvs }
}

const leaks = (out: string) =>
  [TOKEN, PROD_TOKEN, ACCOUNT.id, ACCOUNT.name, 'tester@example.com'].filter((secret) => out.includes(secret))
const requests = (calls: Call[]) => calls.map((c) => `${c.method} ${c.url}`)
const deletes = (calls: Call[]) => requests(calls).filter((r) => r.startsWith('DELETE '))
const BUILD = [
  ['npm', 'ci', '--no-audit', '--no-fund'],
  ['npm', 'run', 'build'],
  [process.execPath, 'scripts/check-release-bundle.mjs', 'dist'],
]
const INSTALL = ['npm', 'ci', '--prefix', 'deploy', '--ignore-scripts', '--no-audit', '--no-fund']
const commands = (runs: Run[]) => runs.map((r) => [r.command, ...r.args])
const fullPage = listed(Array.from({ length: 10 }, (_, i) => ({ name: `site-${i}`, created_on: ago(1) })))
const holdsSecret = (env: Env) => SECRET in env || 'DEPLOY_TOKEN' in env || Object.values(env).includes(TOKEN)

describe('scripts/deploy-test.mjs, build mode', () => {
  it('builds a deploy-relevant pull request for the deploy-test job', async () => {
    const root = repo()
    const r = await build({ root })
    expect(r.code).toBe(0)
    expect(r.outputs).toEqual(['relevant=true'])
    expect(commands(r.runs)).toEqual(BUILD)
    for (const run of r.runs) {
      expect(run.cwd).toBe(root)
      expect(holdsSecret(run.env)).toBe(false)
    }
    expect(r.out).toMatch(/built dist\/ for the deploy-test job/)
    expect(leaks(r.out)).toEqual([])
  })

  it.each([
    ['DEV_DEPLOY_SECRET', { [SECRET]: TOKEN }],
    ['DEV_DEPLOY_SECRET', { [SECRET]: '' }],
    ['DEPLOY_TOKEN', { DEPLOY_TOKEN: PROD_TOKEN }],
    ['DEPLOY_TOKEN', { DEPLOY_TOKEN: '' }],
  ])('refuses to build while %s is set', async (name, env) => {
    const r = await build({ env: { ...BUILD_ENV, ...env } })
    expect(r.code).toBe(1)
    expect(r.runs).toEqual([])
    expect(r.outputs).toEqual([])
    expect(r.gitEnvs).toEqual([])
    expect(r.out).toContain(`${name} is set`)
    expect(r.out).toMatch(/deploy-test-build job, which has no secret/)
    expect(leaks(r.out)).toEqual([])
  })

  it.each([0, 1, 2])('stops when the build fails (step %i)', async (step) => {
    const status = [0, 0, 0]
    status[step] = 2
    const r = await build({ status })
    expect(r.code).toBe(1)
    expect(commands(r.runs)).toEqual(BUILD.slice(0, step + 1))
    expect(r.outputs).toEqual(['relevant=true'])
    expect(r.out).toMatch(/exited with 2; nothing was built for the deploy test/)
    expect(leaks(r.out)).toEqual([])
  })

  it('stops when the build leaves no dist/index.html', async () => {
    const r = await build({ root: repo({ 'dist/index.html': undefined }) })
    expect(r.code).toBe(1)
    expect(r.out).toContain('dist/index.html is missing')
    expect(leaks(r.out)).toEqual([])
  })
})

describe('scripts/deploy-test.mjs, deploy and clean-up modes', () => {
  it('deploys to a throwaway project, checks it and deletes it', async () => {
    const r = await go()
    expect(r.code).toBe(0)
    // The build ran in the other job; this one only installs wrangler and runs it.
    expect(commands(r.runs)).toEqual([
      INSTALL,
      [process.execPath, WRANGLER, 'pages', 'deploy', 'dist', '--project-name', NAME, '--branch', BRANCH],
    ])
    // Only wrangler gets the token, under its own name; git and the install never see it.
    expect(r.gitEnvs).toHaveLength(1)
    expect(holdsSecret(r.gitEnvs[0]!)).toBe(false)
    expect(r.gitEnvs[0]!.PATH).toBe('/usr/bin')
    expect(holdsSecret(r.runs[0]!.env)).toBe(false)
    expect(r.runs[1]!.env).toMatchObject({ CLOUDFLARE_API_TOKEN: TOKEN, CLOUDFLARE_ACCOUNT_ID: ACCOUNT.id })
    expect(r.runs[1]!.env[SECRET]).toBeUndefined()
    expect(requests(r.calls)).toEqual([
      routes.accounts,
      routes.list(1),
      routes.create,
      routes.live,
      routes.liveEntry,
      routes.remove(NAME),
      routes.list(1),
    ])
    expect(r.calls.find((c) => c.method === 'POST')!.body).toEqual({ name: NAME, production_branch: BRANCH })
    for (const call of r.calls) expect(call.auth).toBe(call.url.startsWith(API) ? `Bearer ${TOKEN}` : null)
    expect(r.out).toContain(`live at https://${SUBDOMAIN} with this build`)
    expect(r.out).toMatch(/deleted the test project/)
    expect(leaks(r.out)).toEqual([])
  })

  it.each([
    ['one complete value', CACHE_POLICY],
    ['two complete identical values', `${CACHE_POLICY}, ${CACHE_POLICY}`],
  ])('accepts cache-control with %s and deletes the throwaway project', async (_name, value) => {
    const headers = { ...liveHeaders, 'cache-control': value }
    const r = await go({ root: repo(cacheFiles), table: { ...okRoutes(), [routes.live]: { body: PAGE, headers } } })
    expect(r.code).toBe(0)
    expect(r.out).toContain(`live at https://${SUBDOMAIN} with this build`)
    expect(deletes(r.calls)).toEqual([routes.remove(NAME)])
    expect(r.out).toMatch(/deleted the test project/)
    expect(leaks(r.out)).toEqual([])
  })

  it('rejects cache-control combined with the Pages default and deletes the throwaway project', async () => {
    const headers = { ...liveHeaders, 'cache-control': `${CACHE_DEFAULT}, ${CACHE_POLICY}` }
    const r = await go({ root: repo(cacheFiles), table: { ...okRoutes(), [routes.live]: { body: PAGE, headers } } })
    expect(r.code).toBe(1)
    expect(r.out).toMatch(/cache-control is not the value in public\/_headers/i)
    expect(deletes(r.calls)).toEqual([routes.remove(NAME)])
    expect(r.out).toMatch(/deleted the test project/)
    expect(leaks(r.out)).toEqual([])
  })

  it.each(['build', 'deploy', 'clean-up'] as const)('passes at once when no deploy file changed (%s)', async (mode) => {
    if (mode === 'build') {
      const r = await build({ changes: DOCS_FILES })
      expect(r.code).toBe(0)
      expect(r.runs).toEqual([])
      expect(r.outputs).toEqual(['relevant=false'])
      expect(r.out).toMatch(/no deploy-relevant file changed/)
      expect(leaks(r.out)).toEqual([])
      return
    }
    for (const env of [ENV, { PATH: '/usr/bin' }]) {
      const r = await go({ mode, env, changes: DOCS_FILES })
      expect(r.code).toBe(0)
      expect(r.runs).toEqual([])
      expect(r.calls).toEqual([])
      expect(r.out).toMatch(/no deploy-relevant file changed/)
      expect(leaks(r.out)).toEqual([])
    }
  })

  it.each([
    ['git cannot say', undefined],
    [
      'listing them throws',
      () => {
        throw new Error('git is missing')
      },
    ],
  ])('treats a change it cannot read as deploy-relevant (%s)', async (_, changes) => {
    const r = await go({ changes })
    expect(r.code).toBe(0)
    expect(deletes(r.calls)).toEqual([`DELETE ${PROJECTS}/${NAME}`])
    expect(r.out).toMatch(/could not list the pull request's files/)
    expect(leaks(r.out)).toEqual([])
    const b = await build({ changes })
    expect(b.code).toBe(0)
    expect(b.outputs).toEqual(['relevant=true'])
    expect(commands(b.runs)).toEqual(BUILD)
    expect(b.out).toMatch(/could not list the pull request's files/)
    expect(leaks(b.out)).toEqual([])
  })

  it.each([
    ['unset', undefined],
    ['empty', ''],
  ])('fails closed without DEV_DEPLOY_SECRET when it is %s', async (_, value) => {
    const r = await go({ env: { ...ENV, [SECRET]: value } })
    expect(r.code).toBe(1)
    expect(r.runs).toEqual([])
    expect(r.calls).toEqual([])
    expect(r.out).toContain(`${SECRET} is not set`)
    expect(leaks(r.out)).toEqual([])
  })

  it.each([
    ['failure', 'failure'],
    ['cancelled', 'cancelled'],
    ['skipped', 'skipped'],
    ['not set', undefined],
    ['not a job result', 'success; rm -rf /'],
  ])('stops before Cloudflare when the build job did not succeed (%s)', async (shown, result) => {
    const r = await go({ env: { ...ENV, BUILD_RESULT: result } })
    expect(r.code).toBe(1)
    expect(r.runs).toEqual([])
    expect(r.calls).toEqual([])
    expect(r.out).toContain(
      `the deploy-test-build job did not succeed (BUILD_RESULT is ${shown}); nothing was deployed.`,
    )
    expect(leaks(r.out)).toEqual([])
  })

  it.each([
    ['the production DEPLOY_TOKEN is set beside it', { DEPLOY_TOKEN: PROD_TOKEN }, /DEPLOY_TOKEN is set/],
    ['the production DEPLOY_TOKEN is set but empty', { DEPLOY_TOKEN: '' }, /DEPLOY_TOKEN is set/],
    ['GITHUB_RUN_ID is missing', { GITHUB_RUN_ID: undefined }, /GITHUB_RUN_ID/],
    ['GITHUB_RUN_ID is not a number', { GITHUB_RUN_ID: '12a' }, /GITHUB_RUN_ID/],
    ['GITHUB_RUN_ID is a path', { GITHUB_RUN_ID: '1/../../x' }, /GITHUB_RUN_ID/],
    ['GITHUB_RUN_ATTEMPT is not a number', { GITHUB_RUN_ATTEMPT: '-1' }, /GITHUB_RUN_ATTEMPT/],
  ])('refuses to start when %s', async (_, env, message) => {
    for (const mode of ['deploy', 'clean-up'] as const) {
      const r = await go({ mode, env: { ...ENV, ...env } })
      expect(r.code, mode).toBe(1)
      expect(r.runs).toEqual([])
      expect(r.calls).toEqual([])
      expect(r.out).toMatch(message)
      expect(leaks(r.out)).toEqual([])
    }
  })

  it.each([
    ['set', { DEPLOY_TOKEN: PROD_TOKEN }],
    ['set but empty', { DEPLOY_TOKEN: '' }],
  ])('refuses DEPLOY_TOKEN before it reads the changed files (%s)', async (_, env) => {
    // Checked first, so the mistake fails every pull request, not only those that touch a watched path.
    for (const mode of ['deploy', 'clean-up'] as const) {
      const r = await go({ mode, env: { ...ENV, ...env }, changes: DOCS_FILES })
      expect(r.code, mode).toBe(1)
      expect(r.gitEnvs, mode).toEqual([])
      expect(r.runs).toEqual([])
      expect(r.calls).toEqual([])
      expect(r.out).toMatch(/DEPLOY_TOKEN is set/)
      expect(leaks(r.out)).toEqual([])
    }
  })

  it('stops before Cloudflare when dist/ has no index.html', async () => {
    const r = await go({ root: repo({ 'dist/index.html': undefined }) })
    expect(r.code).toBe(1)
    expect(r.calls).toEqual([])
    expect(r.out).toContain('dist/index.html is missing')
    expect(leaks(r.out)).toEqual([])
  })

  it.each([
    ['on the first page', [listed([{ name: PROJECT, created_on: ago(1) }])]],
    ['on a later page', [fullPage, listed([{ name: PROJECT, created_on: ago(1) }])]],
  ])('refuses a token whose account holds the production project (%s)', async (_, pages) => {
    const table = { ...okRoutes(), [routes.list(1)]: pages[0]!, [routes.list(2)]: pages[1] ?? listed([]) }
    for (const mode of ['deploy', 'clean-up'] as const) {
      const r = await go({ mode, table })
      expect(r.code, mode).toBe(1)
      expect(requests(r.calls).filter((c) => !c.startsWith('GET '))).toEqual([])
      expect(r.runs).toEqual([])
      expect(r.out).toContain(PROJECT)
      expect(r.out).toMatch(/test account/)
      expect(leaks(r.out)).toEqual([])
    }
  })

  it.each<[string, Record<string, Reply | Reply[]>, RegExp, boolean]>([
    [
      'the token sees two accounts',
      { [routes.accounts]: json([ACCOUNT, { ...ACCOUNT, id: 'a'.repeat(32) }]) },
      /DEV_DEPLOY_SECRET must see exactly one account and it sees 2/,
      false,
    ],
    [
      'the project list is refused',
      { [routes.list(1)]: cfError(403, 10000, 'Authentication error') },
      /could not list the Pages projects/,
      true,
    ],
    [
      'the project list fails on the network',
      { [routes.list(1)]: new TypeError('fetch failed') },
      /could not list the Pages projects/,
      true,
    ],
    ['the project list is not a list', { [routes.list(1)]: json({ name: PROJECT }) }, /not a list/, true],
    [
      'the list never ends',
      Object.fromEntries(Array.from({ length: MAX_PAGES + 1 }, (_, i) => [routes.list(i + 1), fullPage])),
      new RegExp(`past ${MAX_PAGES} pages`),
      true,
    ],
  ])('creates and deletes nothing when %s', async (_, replies, message, listing) => {
    for (const mode of ['deploy', 'clean-up'] as const) {
      const r = await go({ mode, table: { ...okRoutes(), ...replies } })
      expect(r.code, mode).toBe(1)
      expect(requests(r.calls).filter((c) => !c.startsWith('GET '))).toEqual([])
      expect(r.runs).toEqual([])
      expect(r.out).toMatch(message)
      if (listing) expect(r.out).toContain(mode === 'deploy' ? '; nothing was created.' : '; nothing was deleted.')
      expect(leaks(r.out)).toEqual([])
    }
  })

  it.each<[string, { table?: Record<string, Reply | Reply[]>; status?: number[] }, RegExp]>([
    ['wrangler fails', { status: [0, 1] }, /wrangler pages deploy exited with 1/],
    ['installing wrangler fails', { status: [1] }, /installing wrangler/],
    [
      'the live check fails',
      { table: { [routes.live]: { body: '<html>old</html>', headers: liveHeaders } } },
      /is not live/,
    ],
    [
      'Cloudflare adds a script',
      { table: { [routes.live]: { body: `${PAGE}<script src="/cdn-cgi/x.js"></script>`, headers: liveHeaders } } },
      /Cloudflare added a script/,
    ],
    ['a header is missing', { table: { [routes.live]: { body: PAGE, headers: {} } } }, /is missing/],
    [
      'the project has no pages.dev address',
      { table: { [routes.create]: created({ subdomain: 'evil.example' }) } },
      /pages\.dev/,
    ],
    [
      'the project has another production branch',
      { table: { [routes.create]: created({ production_branch: 'x' }) } },
      /production branch/,
    ],
  ])('deletes the project when %s', async (_, opts, message) => {
    const r = await go({ table: { ...okRoutes(), ...opts.table }, status: opts.status })
    expect(r.code).toBe(1)
    expect(deletes(r.calls)).toEqual([`DELETE ${PROJECTS}/${NAME}`])
    expect(r.out).toMatch(message)
    expect(r.out).toMatch(/deleted the test project/)
    expect(leaks(r.out)).toEqual([])
  })

  it('tries the live check as often as the production deploy does', async () => {
    const table = { ...okRoutes(), [routes.live]: { body: '<html>old</html>', headers: liveHeaders } }
    const r = await go({ table })
    expect(requests(r.calls).filter((c) => c === routes.live)).toHaveLength(LIVE.tries)
    expect(r.waits).toEqual(Array(LIVE.tries - 1).fill(LIVE.gapMs))
    expect(leaks(r.out)).toEqual([])
  })

  it.each<[string, Reply]>([
    ['refused', cfError(409, 8000000, 'conflict')],
    ['lost on the network', new TypeError('fetch failed')],
  ])('deletes by name when creating the project was %s', async (_, reply) => {
    // The name is this run's alone, so a create that may have gone through is cleaned up by name; a 404 then means it never
    // existed and is not a failure of its own.
    const table = { ...okRoutes(), [routes.create]: reply, [routes.remove(NAME)]: notFound }
    const r = await go({ table })
    expect(r.code).toBe(1)
    expect(deletes(r.calls)).toEqual([`DELETE ${PROJECTS}/${NAME}`])
    expect(r.runs).toEqual([])
    expect(r.out).toMatch(/could not create/)
    expect(r.out).toMatch(
      /does not exist \(it was never created, or is already deleted\), so there is nothing to delete/,
    )
    expect(r.out).not.toMatch(/could not delete/)
    expect(leaks(r.out)).toEqual([])
  })

  it.each<[string, Reply]>([
    ['refused', cfError(500, 8000000, `boom for ${ACCOUNT.name}`)],
    ['lost on the network', new TypeError('fetch failed')],
    ['answered with a 404 for another reason', cfError(404, 7003, 'Could not route to /accounts')],
    [
      'answered with a 404 whose errors are not a list',
      { status: 404, body: { success: false, errors: { code: 8000007 } } },
    ],
  ])('reports a project it could not delete (%s)', async (_, reply) => {
    for (const mode of ['deploy', 'clean-up'] as const) {
      const r = await go({ mode, table: { ...okRoutes(), [routes.remove(NAME)]: reply } })
      expect(r.code, mode).toBe(1)
      expect(r.out).toMatch(
        new RegExp(
          `could not delete the test project ${NAME}.*a later run that deploys deletes it once it is an hour old`,
        ),
      )
      // The sweep still runs.
      expect(requests(r.calls).at(-1)).toBe(routes.list(1))
      expect(leaks(r.out)).toEqual([])
    }
  })

  it('sweeps leftover test projects older than an hour, and nothing else', async () => {
    const old = `${PREFIX}11111111111-1`
    const failing = `${PREFIX}11111111111-2`
    const sweep = [
      { name: old, created_on: ago(2 * 3_600_000) },
      { name: `${PREFIX}22222222222-1`, created_on: ago(10 * 60_000) },
      { name: `${PREFIX}33333333333-1`, created_on: ago(SWEEP_AGE_MS) },
      { name: NAME, created_on: ago(2 * 3_600_000) },
      { name: 'other-site', created_on: ago(2 * 3_600_000) },
      { name: `${PREFIX}x/../../y`, created_on: ago(2 * 3_600_000) },
      { name: `${PREFIX}44444444444-1`, created_on: 'not a date' },
      { name: `${PREFIX}66666666666-1`, created_on: '123' },
      { name: `${PREFIX}55555555555-1` },
      { created_on: ago(2 * 3_600_000) },
    ]
    const table = {
      ...okRoutes(),
      // Ten projects fill a page, so the sweep reads page 2 as well.
      [routes.list(1)]: [listed([]), listed(sweep)],
      [routes.list(2)]: listed([]),
      [routes.remove(old)]: json(null),
    }
    const r = await go({ table })
    expect(r.code).toBe(0)
    expect(deletes(r.calls)).toEqual([`DELETE ${PROJECTS}/${NAME}`, `DELETE ${PROJECTS}/${old}`])
    expect(r.out).toMatch(/deleted 1 leftover test project\b/)
    expect(leaks(r.out)).toEqual([])

    const withFailure = {
      ...table,
      [routes.list(1)]: [listed([]), listed([...sweep, { name: failing, created_on: ago(3 * 3_600_000) }])],
      [routes.remove(failing)]: cfError(500, 8000000, 'boom'),
    }
    const f = await go({ table: withFailure })
    expect(f.code).toBe(1)
    expect(deletes(f.calls)).toEqual([
      `DELETE ${PROJECTS}/${NAME}`,
      `DELETE ${PROJECTS}/${old}`,
      `DELETE ${PROJECTS}/${failing}`,
    ])
    expect(f.out).toMatch(/1 of 2 leftover test projects could not be deleted.*a later run that deploys tries again/)
    expect(leaks(f.out)).toEqual([])
  })

  it('counts only the leftovers it deleted, not those another run already deleted', async () => {
    const old = `${PREFIX}11111111111-1`
    const gone = `${PREFIX}11111111111-2`
    const stale = (names: string[]) => ({
      ...okRoutes(),
      [routes.list(1)]: [listed([]), listed(names.map((name) => ({ name, created_on: ago(2 * 3_600_000) })))],
      [routes.remove(old)]: json(null),
      [routes.remove(gone)]: notFound,
    })
    const both = await go({ table: stale([old, gone]) })
    expect(both.code).toBe(0)
    expect(deletes(both.calls)).toEqual([
      `DELETE ${PROJECTS}/${NAME}`,
      `DELETE ${PROJECTS}/${old}`,
      `DELETE ${PROJECTS}/${gone}`,
    ])
    expect(both.out).toMatch(/deleted 1 leftover test project from earlier runs/)
    expect(leaks(both.out)).toEqual([])

    const none = await go({ table: stale([gone]) })
    expect(none.code).toBe(0)
    expect(none.out).not.toMatch(/leftover/)
    expect(leaks(none.out)).toEqual([])
  })

  it('reports a sweep whose list fails, after deleting its own project', async () => {
    const table = { ...okRoutes(), [routes.list(1)]: [listed([]), cfError(500, 8000000, 'boom')] }
    const r = await go({ table })
    expect(r.code).toBe(1)
    expect(deletes(r.calls)).toEqual([`DELETE ${PROJECTS}/${NAME}`])
    expect(r.out).toMatch(/the sweep for leftover test projects stopped: could not list/)
    expect(leaks(r.out)).toEqual([])
  })

  it.each<[string, Reply, RegExp]>([
    ['it was created', json(null), /deleted the test project/],
    [
      'it does not exist',
      notFound,
      /does not exist \(it was never created, or is already deleted\), so there is nothing to delete/,
    ],
  ])("clean-up deletes this run's project and sweeps (%s)", async (_, reply, message) => {
    const old = `${PREFIX}11111111111-1`
    const table = {
      ...okRoutes(),
      [routes.list(1)]: [listed([]), listed([{ name: old, created_on: ago(2 * 3_600_000) }])],
      [routes.remove(NAME)]: reply,
      [routes.remove(old)]: json(null),
    }
    const r = await go({ mode: 'clean-up', table })
    expect(r.code).toBe(0)
    expect(r.runs).toEqual([])
    expect(holdsSecret(r.gitEnvs[0]!)).toBe(false)
    expect(requests(r.calls)).toEqual([
      routes.accounts,
      routes.list(1),
      routes.remove(NAME),
      routes.list(1),
      routes.remove(old),
    ])
    expect(r.out).toMatch(message)
    expect(r.out).toMatch(/deleted 1 leftover test project\b/)
    expect(leaks(r.out)).toEqual([])
  })

  it.each([
    ['DEV_DEPLOY_SECRET is unset', { [SECRET]: undefined }, /DEV_DEPLOY_SECRET is not set/],
    ['DEV_DEPLOY_SECRET is empty', { [SECRET]: '' }, /DEV_DEPLOY_SECRET is not set/],
    ['the build job failed', { BUILD_RESULT: 'failure' }, /did not succeed/],
    ['BUILD_RESULT is unset', { BUILD_RESULT: undefined }, /did not succeed/],
  ])('clean-up has nothing to delete when %s', async (_, env, message) => {
    const r = await go({ mode: 'clean-up', env: { ...ENV, ...env } })
    expect(r.code).toBe(0)
    expect(r.runs).toEqual([])
    expect(r.calls).toEqual([])
    expect(r.out).toMatch(message)
    expect(r.out).toMatch(/the deploy step created nothing, so there is nothing to delete/)
    expect(leaks(r.out)).toEqual([])
  })
})

describe('changedFiles', () => {
  const git = (cwd: string, ...args: string[]) => {
    const r = spawnSync(
      'git',
      ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', ...args],
      { cwd, encoding: 'utf8' },
    )
    if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`)
  }
  const write = (dir: string, name: string, text: string) => {
    mkdirSync(join(dir, name, '..'), { recursive: true })
    writeFileSync(join(dir, name), text)
  }
  // GitHub tests a pull request on a merge of its head into the base, whose first parent is the base.
  const merged = (pr: (dir: string) => void) => {
    const dir = temp()
    git(dir, 'init', '-q', '-b', 'main')
    write(dir, 'deploy/package.json', '{"a":1}\n')
    write(dir, 'src/a.ts', 'export const a = 1\n')
    git(dir, 'add', '-A')
    git(dir, 'commit', '-q', '-m', 'base')
    git(dir, 'checkout', '-q', '-b', 'pr')
    pr(dir)
    git(dir, 'add', '-A')
    git(dir, 'commit', '-q', '-m', 'pr')
    git(dir, 'checkout', '-q', 'main')
    write(dir, 'src/b.ts', 'export const b = 2\n')
    git(dir, 'add', '-A')
    git(dir, 'commit', '-q', '-m', 'main moves on')
    git(dir, 'merge', '-q', '--no-ff', '-m', 'merge', 'pr')
    return dir
  }

  it("lists a PR's files from its merge commit, with both sides of a rename", () => {
    const dir = merged((d) => {
      renameSync(join(d, 'deploy/package.json'), join(d, 'deploy/moved.json'))
      write(d, 'docs/a file.md', 'text\n')
      // Without -z, git prints this name quoted and escaped, so it would not match public/.
      write(d, 'public/naïve.txt', 'text\n')
    })
    const files = changedFiles(dir, process.env)
    expect(files?.sort()).toEqual(['deploy/moved.json', 'deploy/package.json', 'docs/a file.md', 'public/naïve.txt'])
  })

  it('cannot say when HEAD is not a merge, or there is no repository', () => {
    const dir = temp()
    git(dir, 'init', '-q', '-b', 'main')
    write(dir, 'a.txt', 'a\n')
    git(dir, 'add', '-A')
    git(dir, 'commit', '-q', '-m', 'base')
    expect(changedFiles(dir, process.env)).toBeUndefined()
    expect(changedFiles(temp(), process.env)).toBeUndefined()
  })

  it('runs git with the environment it is given', () => {
    const dir = merged((d) => write(d, 'public/x.txt', 'x\n'))
    expect(changedFiles(dir, process.env)).toEqual(['public/x.txt'])
    expect(changedFiles(dir, { ...process.env, GIT_DIR: join(dir, 'missing') })).toBeUndefined()
  })
})

describe('touchesDeploy', () => {
  // One file for each path in the spec's Code Map, written out here so that dropping a path from WATCHED fails.
  const WATCHED_FILES = [
    'deploy/package-lock.json',
    'public/_headers',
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
    'scripts/toolchain-check.sh',
    '.github/workflows/ci.yaml',
    '.github/workflows/deploy.yaml',
    'functions/api/hello.ts',
    'wrangler.toml',
    'wrangler.json',
    'wrangler.jsonc',
    '.wrangler/deploy/config.json',
    '.env',
    '.env.local',
    '.env.production',
    '.env.production.local',
    '.npmrc',
    'tsconfig.json',
  ]

  it('watches the deploy paths and only those', () => {
    for (const file of WATCHED_FILES) {
      expect(touchesDeploy([file]), file).toBe(true)
      expect(touchesDeploy(['src/main.ts', file]), file).toBe(true)
    }
    for (const path of WATCHED as string[]) {
      const file = path.endsWith('/') ? `${path}x/y.txt` : path
      expect(touchesDeploy([file]), file).toBe(true)
    }
    for (const file of [
      'src/main.ts',
      'docs/deploy.md',
      'deployment/x.txt',
      'deploy',
      'publications/a.md',
      'tests/make/deploy-test.test.ts',
      'scripts/deploy-pages.mjs.bak',
      'sub/package.json',
      '.github/workflows/nightly.yaml',
      'src/functions/a.ts',
      'wrangler.toml.md',
      'sub/wrangler.toml',
      '.env.example',
      'src/.env',
    ])
      expect(touchesDeploy([file]), file).toBe(false)
    expect(touchesDeploy([])).toBe(false)
  })

  it('docs/deploy.md lists exactly the watched paths', () => {
    const docs = readFileSync('docs/deploy.md', 'utf8').replaceAll('\r\n', '\n')
    const list = docs.split('The paths it watches:\n\n')[1]!.split('\n\n')[0]!
    const named = [...list.matchAll(/`([^`]+)`/g)].map((m) => m[1])
    expect(new Set(named)).toEqual(new Set(WATCHED as string[]))
  })
})

describe('the proposed workflow jobs in docs/deploy.md', () => {
  const docs = readFileSync('docs/deploy.md', 'utf8').replaceAll('\r\n', '\n')
  const fence = docs.split('## Deploy test\n')[1]!.match(/\n( *)```yaml\n([\s\S]*?)\n\1```\n/)!
  const yaml = fence[2]!
    .split('\n')
    .map((line) => line.slice(fence[1]!.length))
    .join('\n')
  const jobs = Object.fromEntries(
    yaml
      .split(/^(?= {2}[a-z-]+:$)/m)
      .filter((job) => job.trim() !== '')
      .map((job) => [job.trim().split(':')[0], job]),
  )
  const buildJob = jobs['deploy-test-build'] ?? ''
  const deployJob = jobs['deploy-test'] ?? ''

  it('docs/deploy.md proposes a build job without the secret and a deploy job with it', () => {
    expect(Object.keys(jobs)).toEqual(['deploy-test-build', 'deploy-test'])
    // npm ci and the build run third-party code, so the job that runs them reads no secret and no environment.
    expect(buildJob).not.toMatch(/secrets\.|environment:/)
    expect(buildJob).toMatch(/^ {6}- id: build\n {8}run: node scripts\/deploy-test\.mjs build$/m)
    expect(buildJob).toContain("if: steps.build.outputs.relevant == 'true'")
    expect(buildJob).toContain('relevant: ${{ steps.build.outputs.relevant }}')
    expect(buildJob).toContain('include-hidden-files: true')
    expect(deployJob).toContain('needs: deploy-test-build')
    // A skipped job counts as a passed check, so the deploy job runs when the build fails, and fails on BUILD_RESULT.
    expect(deployJob).toContain("if: ${{ !cancelled() && github.event_name == 'pull_request' }}")
    expect(deployJob).toContain('environment: development')
    expect(deployJob).not.toMatch(/\bnpm\b|cache:/)
    const steps = deployJob.split(/^ {6}- /m).slice(1)
    const withSecret = steps.filter((step) => step.includes('secrets.'))
    expect(withSecret).toHaveLength(2)
    for (const step of withSecret) {
      expect(step).toContain('DEV_DEPLOY_SECRET: ${{ secrets.DEV_DEPLOY_SECRET }}')
      expect(step).toContain('BUILD_RESULT: ${{ needs.deploy-test-build.result }}')
    }
    expect(withSecret[0]).toMatch(/^run: node scripts\/deploy-test\.mjs\n/)
    expect(withSecret[1]).toMatch(/^if: cancelled\(\)\n {8}run: node scripts\/deploy-test\.mjs clean-up\n/)
    expect(steps.at(-1)).toBe(withSecret[1])
  })

  it('hands dist/ from the build job to the deploy job under one name', () => {
    const upload = buildJob.split(/^ {6}- /m).find((step) => step.includes('actions/upload-artifact@'))!
    const download = deployJob.split(/^ {6}- /m).find((step) => step.includes('actions/download-artifact@'))!
    for (const step of [upload, download]) expect(step).toMatch(/^ {10}name: deploy-test-dist$/m)
    expect(upload).toMatch(/^ {10}path: dist\/$/m)
    expect(upload).toMatch(/^ {10}if-no-files-found: error$/m)
    // The failure table's advice for an expired artifact depends on the day it is kept.
    expect(upload).toMatch(/^ {10}retention-days: 1$/m)
    expect(download).toMatch(/^ {10}path: dist$/m)
    expect(download).toMatch(
      /^if: needs\.deploy-test-build\.result == 'success' && needs\.deploy-test-build\.outputs\.relevant == 'true'\n/,
    )
    // dist/ must be in place before the step that deploys it.
    const steps = deployJob.split(/^ {6}- /m)
    expect(steps.indexOf(download)).toBeLessThan(
      steps.findIndex((step) => step.startsWith('run: node scripts/deploy-test.mjs\n')),
    )
  })

  it("limits each job's time to less than the sweep's hour", () => {
    for (const job of [buildJob, deployJob]) {
      const minutes = Number(job.match(/^ {4}timeout-minutes: (\d+)$/m)?.[1])
      expect(minutes).toBeGreaterThan(0)
      expect((minutes + 5) * 60_000).toBeLessThan(SWEEP_AGE_MS)
    }
  })

  it('checks out the merge and its parent in both jobs, and pins every action', () => {
    for (const job of [buildJob, deployJob]) {
      expect(job).toContain("github.event_name == 'pull_request'")
      expect(job).toContain('persist-credentials: false')
      expect(job).toContain('fetch-depth: 2')
    }
    const uses = [...yaml.matchAll(/uses: (\S+)(.*)$/gm)]
    expect(uses).toHaveLength(6)
    for (const [, action, comment] of uses) {
      expect(action).toMatch(/^actions\/[a-z-]+@[0-9a-f]{40}$/)
      expect(comment).toMatch(/^ # v\d+\.\d+\.\d+$/)
    }
  })
})

// The jobs run the real entry point, so it runs here from a copy of scripts/ with nothing but the PATH. None of these
// cases reaches the network: each stops before its first request.
describe('the command line', () => {
  const copy = (git: boolean) => {
    const root = temp()
    mkdirSync(join(root, 'scripts'))
    for (const name of ['deploy-test.mjs', 'deploy-pages.mjs', 'pages-headers.mjs'])
      writeFileSync(join(root, 'scripts', name), readFileSync(join('scripts', name)))
    if (git) {
      const run = (...args: string[]) => {
        const r = spawnSync(
          'git',
          ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', ...args],
          { cwd: root, encoding: 'utf8' },
        )
        if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`)
      }
      run('init', '-q', '-b', 'main')
      run('add', '-A')
      run('commit', '-q', '-m', 'base')
      run('checkout', '-q', '-b', 'pr')
      writeFileSync(join(root, 'notes.md'), 'docs only\n')
      run('add', '-A')
      run('commit', '-q', '-m', 'pr')
      run('checkout', '-q', 'main')
      run('merge', '-q', '--no-ff', '-m', 'merge', 'pr')
    }
    return root
  }
  const cli = (root: string, args: string[], env: Env) =>
    spawnSync(process.execPath, [join(root, 'scripts', 'deploy-test.mjs'), ...args], {
      cwd: root,
      env: { PATH: process.env.PATH, ...env },
      encoding: 'utf8',
    })

  it.each<[string, boolean, string[], Env, number, RegExp]>([
    ['deploy, no git, no secret', false, [], {}, 1, /could not list[\s\S]*DEV_DEPLOY_SECRET is not set/],
    ['deploy with DEPLOY_TOKEN', false, [], { DEPLOY_TOKEN: PROD_TOKEN, [SECRET]: TOKEN }, 1, /DEPLOY_TOKEN is set/],
    ['build with the secret', false, ['build'], { [SECRET]: TOKEN }, 1, /DEV_DEPLOY_SECRET is set/],
    ['clean-up, no secret', false, ['clean-up'], {}, 0, /nothing to delete/],
    ['an unknown mode', false, ['deploy-everything'], { [SECRET]: TOKEN }, 1, /unknown mode/],
    ['deploy, docs only', true, [], { [SECRET]: TOKEN }, 0, /nothing to test/],
    ['clean-up, docs only', true, ['clean-up'], { [SECRET]: TOKEN }, 0, /nothing to clean up/],
  ])('runs from the command line and fails closed (%s)', (_, git, args, env, code, message) => {
    const result = cli(copy(git), args, env)
    expect(result.status).toBe(code)
    expect(result.stdout + result.stderr).toMatch(message)
    expect(leaks(result.stdout + result.stderr)).toEqual([])
  })

  it("writes the build job's output to GITHUB_OUTPUT", () => {
    const root = copy(true)
    const output = join(root, 'output.txt')
    const result = cli(root, ['build'], { GITHUB_OUTPUT: output })
    expect(result.status).toBe(0)
    expect(readFileSync(output, 'utf8')).toBe('relevant=false\n')
    const refused = cli(root, ['build'], { GITHUB_OUTPUT: join(root, 'refused.txt'), DEPLOY_TOKEN: PROD_TOKEN })
    expect(refused.status).toBe(1)
    expect(existsSync(join(root, 'refused.txt'))).toBe(false)
    expect(leaks(result.stdout + result.stderr + refused.stdout + refused.stderr)).toEqual([])
  })
})
