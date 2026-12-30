import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
// @ts-expect-error plain .mjs script with no type declarations
import { BRANCH, LIVE, MAX_PAGES, PROJECT, WRANGLER } from '../../scripts/deploy-pages.mjs'
// @ts-expect-error plain .mjs script with no type declarations
import { changedFiles, deployTest, PREFIX, SECRET } from '../../scripts/deploy-test.mjs'
// @ts-expect-error plain .mjs script with no type declarations
import { SWEEP_AGE_MS, touchesDeploy, WATCHED } from '../../scripts/deploy-test.mjs'
import { cfError, fakeFetch, json, type Call, type Reply } from './support/cloudflare-fake.ts'

// scripts/deploy-test.mjs deploys a pull request's build to a throwaway Pages project in a separate test account, checks it
// and deletes it. Every account detail below is synthetic. The repository's Actions logs are public, so each case also checks
// that no line carries the token, the account ID, the account name or an email address (security.md; ASVS 5.0.0 13.3.1,
// 16.2.5).
const TOKEN = 'synthetic-test-token-Kp27vWq9'
const ACCOUNT = { id: 'fedcba9876543210fedcba9876543210', name: 'tester@example.com’s Account' }
const RUN_ID = '12345678901'
const NAME = `${PREFIX}${RUN_ID}-1`
const SUBDOMAIN = `${NAME}.pages.dev`
const HEADERS = ['/*', "  Content-Security-Policy: default-src 'self'", '  X-Content-Type-Options: nosniff', ''].join(
  '\n',
)
const PAGE = '<!doctype html><script type="module" crossorigin src="/assets/index-Zz98Yy76.js"></script>'
const liveHeaders = { 'content-security-policy': "default-src 'self'", 'x-content-type-options': 'nosniff' }
const NOW = Date.parse('2026-12-30T12:00:00Z')
const ago = (ms: number) => new Date(NOW - ms).toISOString()

const dirs: string[] = []
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })))
const temp = () => {
  const dir = mkdtempSync(join(tmpdir(), 'deploy-test-'))
  dirs.push(dir)
  return dir
}
// The build is faked, so dist/ is written up front as `npm run build` would leave it.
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
  remove: (name: string) => `DELETE ${PROJECTS}/${name}`,
}
const listed = (projects: object[]) => json(projects)
const created = (fields: object = {}) =>
  json({ name: NAME, subdomain: SUBDOMAIN, production_branch: BRANCH, ...fields })
// The first list is the guard's, the second the sweep's, read after this run's project is gone.
const okRoutes = (): Record<string, Reply | Reply[]> => ({
  [routes.accounts]: json([ACCOUNT]),
  [routes.list(1)]: [listed([{ name: 'unrelated-site', created_on: ago(86_400_000) }]), listed([])],
  [routes.create]: created(),
  [routes.live]: { body: PAGE, headers: liveHeaders },
  [routes.remove(NAME)]: json(null),
})

type Run = { command: string; args: string[]; env: Record<string, string | undefined>; cwd: string }
const ENV = { [SECRET]: TOKEN, GITHUB_RUN_ID: RUN_ID, GITHUB_RUN_ATTEMPT: '1', PATH: '/usr/bin', HOME: '/home/runner' }
const go = async (
  opts: {
    root?: string
    table?: Record<string, Reply | Reply[]>
    status?: number[]
    env?: Record<string, string | undefined>
    changes?: string[] | undefined | (() => never)
  } = {},
) => {
  const root = opts.root ?? repo()
  const { fetch, calls } = fakeFetch(opts.table ?? okRoutes())
  const runs: Run[] = []
  const lines: string[] = []
  const statuses = [...(opts.status ?? [])]
  const waits: number[] = []
  const files = 'changes' in opts ? opts.changes : ['deploy/package-lock.json']
  const code = await deployTest({
    env: opts.env ?? ENV,
    root,
    fetch,
    // Each child prints a line naming every secret it could know, as wrangler's API errors do, through the redactor it is
    // given. The build runs before the account is looked up, so it can know only the token.
    run: async (
      command: string,
      args: string[],
      o: { env: Run['env']; cwd: string; redact: (t: string) => string },
    ) => {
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
    changes: typeof files === 'function' ? files : () => files,
    now: () => NOW,
  })
  return { code, calls, runs, out: lines.join('\n'), waits }
}
const leaks = (out: string) =>
  [TOKEN, ACCOUNT.id, ACCOUNT.name, 'tester@example.com'].filter((secret) => out.includes(secret))
const requests = (calls: Call[]) => calls.map((c) => `${c.method} ${c.url}`)
const deletes = (calls: Call[]) => requests(calls).filter((r) => r.startsWith('DELETE '))
const BUILD = [
  ['npm', 'ci', '--no-audit', '--no-fund'],
  ['npm', 'run', 'build'],
  [process.execPath, 'scripts/check-release-bundle.mjs', 'dist'],
]
const commands = (runs: Run[]) => runs.map((r) => [r.command, ...r.args])
const fullPage = listed(Array.from({ length: 10 }, (_, i) => ({ name: `site-${i}`, created_on: ago(1) })))

describe('scripts/deploy-test.mjs', () => {
  it('deploys to a throwaway project, checks it and deletes it', async () => {
    const r = await go()
    expect(r.code).toBe(0)
    expect(commands(r.runs)).toEqual([
      ...BUILD,
      ['npm', 'ci', '--prefix', 'deploy', '--ignore-scripts', '--no-audit', '--no-fund'],
      [process.execPath, WRANGLER, 'pages', 'deploy', 'dist', '--project-name', NAME, '--branch', BRANCH],
    ])
    // Only wrangler gets the token, under its own name; the build and the install never see it.
    for (const run of r.runs.slice(0, -1)) expect(Object.values(run.env)).not.toContain(TOKEN)
    expect(r.runs.at(-1)!.env).toMatchObject({ CLOUDFLARE_API_TOKEN: TOKEN, CLOUDFLARE_ACCOUNT_ID: ACCOUNT.id })
    expect(r.runs.at(-1)!.env[SECRET]).toBeUndefined()
    expect(requests(r.calls)).toEqual([
      routes.accounts,
      routes.list(1),
      routes.create,
      routes.live,
      routes.remove(NAME),
      routes.list(1),
    ])
    expect(r.calls.find((c) => c.method === 'POST')!.body).toEqual({ name: NAME, production_branch: BRANCH })
    for (const call of r.calls) expect(call.auth).toBe(call.url.startsWith(API) ? `Bearer ${TOKEN}` : null)
    expect(r.out).toContain(`live at https://${SUBDOMAIN} with this build`)
    expect(r.out).toMatch(/deleted the test project/)
    expect(leaks(r.out)).toEqual([])
  })

  it('passes at once when no deploy file changed, with or without the secret', async () => {
    for (const env of [ENV, { PATH: '/usr/bin' }]) {
      const r = await go({ env, changes: ['src/main.ts', 'docs/deploy.md', 'tests/make/deploy-pages.test.ts'] })
      expect(r.code).toBe(0)
      expect(r.runs).toEqual([])
      expect(r.calls).toEqual([])
      expect(r.out).toMatch(/no deploy-relevant file changed/)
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
  })

  it.each([
    ['the production DEPLOY_TOKEN is set beside it', { DEPLOY_TOKEN: 'synthetic-prod-token-Hh55' }, /DEPLOY_TOKEN/],
    ['the production DEPLOY_TOKEN is set but empty', { DEPLOY_TOKEN: '' }, /DEPLOY_TOKEN/],
    ['GITHUB_RUN_ID is missing', { GITHUB_RUN_ID: undefined }, /GITHUB_RUN_ID/],
    ['GITHUB_RUN_ID is not a number', { GITHUB_RUN_ID: '12a' }, /GITHUB_RUN_ID/],
    ['GITHUB_RUN_ID is a path', { GITHUB_RUN_ID: '1/../../x' }, /GITHUB_RUN_ID/],
    ['GITHUB_RUN_ATTEMPT is not a number', { GITHUB_RUN_ATTEMPT: '-1' }, /GITHUB_RUN_ATTEMPT/],
  ])('refuses to start when %s', async (_, env, message) => {
    const r = await go({ env: { ...ENV, ...env } })
    expect(r.code).toBe(1)
    expect(r.runs).toEqual([])
    expect(r.calls).toEqual([])
    expect(r.out).toMatch(message)
    expect(r.out).not.toContain('synthetic-prod-token-Hh55')
  })

  it.each([0, 1, 2])('stops before Cloudflare when the build fails (step %i)', async (step) => {
    const status = [0, 0, 0]
    status[step] = 2
    const r = await go({ status })
    expect(r.code).toBe(1)
    expect(commands(r.runs)).toEqual(BUILD.slice(0, step + 1))
    expect(r.calls).toEqual([])
    expect(r.out).toMatch(/nothing was deployed/)
  })

  it('stops before Cloudflare when the build leaves no dist/index.html', async () => {
    const r = await go({ root: repo({ 'dist/index.html': undefined }) })
    expect(r.code).toBe(1)
    expect(r.calls).toEqual([])
    expect(r.out).toContain('dist/index.html is missing')
  })

  it.each([
    ['on the first page', [listed([{ name: PROJECT, created_on: ago(1) }])]],
    ['on a later page', [fullPage, listed([{ name: PROJECT, created_on: ago(1) }])]],
  ])('refuses a token whose account holds the production project (%s)', async (_, pages) => {
    const table = { ...okRoutes(), [routes.list(1)]: pages[0]!, [routes.list(2)]: pages[1] ?? listed([]) }
    const r = await go({ table })
    expect(r.code).toBe(1)
    expect(requests(r.calls).filter((c) => !c.startsWith('GET '))).toEqual([])
    expect(commands(r.runs)).toEqual(BUILD)
    expect(r.out).toContain(PROJECT)
    expect(r.out).toMatch(/test account/)
    expect(leaks(r.out)).toEqual([])
  })

  it.each<[string, Record<string, Reply | Reply[]>, RegExp]>([
    [
      'the token sees two accounts',
      { [routes.accounts]: json([ACCOUNT, { ...ACCOUNT, id: 'a'.repeat(32) }]) },
      /exactly one account/,
    ],
    [
      'the project list is refused',
      { [routes.list(1)]: cfError(403, 10000, 'Authentication error') },
      /could not list/,
    ],
    ['the project list fails on the network', { [routes.list(1)]: new TypeError('fetch failed') }, /could not list/],
    ['the project list is not a list', { [routes.list(1)]: json({ name: PROJECT }) }, /not a list/],
    [
      'the list never ends',
      Object.fromEntries(Array.from({ length: MAX_PAGES + 1 }, (_, i) => [routes.list(i + 1), fullPage])),
      new RegExp(`past ${MAX_PAGES} pages`),
    ],
  ])('creates nothing when %s', async (_, replies, message) => {
    const r = await go({ table: { ...okRoutes(), ...replies } })
    expect(r.code).toBe(1)
    expect(requests(r.calls).filter((c) => !c.startsWith('GET '))).toEqual([])
    expect(r.out).toMatch(message)
    expect(leaks(r.out)).toEqual([])
  })

  it.each<[string, { table?: Record<string, Reply | Reply[]>; status?: number[] }, RegExp]>([
    ['wrangler fails', { status: [0, 0, 0, 0, 1] }, /wrangler pages deploy exited with 1/],
    ['installing wrangler fails', { status: [0, 0, 0, 1] }, /installing wrangler/],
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
  })

  it.each<[string, Reply, number]>([
    ['refused', cfError(409, 8000000, 'conflict'), 1],
    ['lost on the network', new TypeError('fetch failed'), 1],
  ])('deletes by name when creating the project was %s', async (_, reply, code) => {
    // The name is this run's alone, so a create that may have gone through is cleaned up by name; a 404 then means it never
    // existed and is not a failure of its own.
    const table = {
      ...okRoutes(),
      [routes.create]: reply,
      [routes.remove(NAME)]: cfError(404, 8000007, 'Project not found.'),
    }
    const r = await go({ table })
    expect(r.code).toBe(code)
    expect(deletes(r.calls)).toEqual([`DELETE ${PROJECTS}/${NAME}`])
    expect(commands(r.runs)).toEqual(BUILD)
    expect(r.out).toMatch(/could not create/)
    expect(r.out).not.toMatch(/could not delete/)
  })

  it.each<[string, Reply]>([
    ['refused', cfError(500, 8000000, `boom for ${ACCOUNT.name}`)],
    ['lost on the network', new TypeError('fetch failed')],
  ])('reports a project it could not delete (%s)', async (_, reply) => {
    const r = await go({ table: { ...okRoutes(), [routes.remove(NAME)]: reply } })
    expect(r.code).toBe(1)
    expect(r.out).toMatch(new RegExp(`could not delete the test project ${NAME}.*sweep.*hour`))
    // The sweep still runs.
    expect(requests(r.calls).at(-1)).toBe(routes.list(1))
    expect(leaks(r.out)).toEqual([])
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
    expect(f.out).toMatch(/1 of 2 leftover test projects could not be deleted/)
  })

  it('reports a sweep whose list fails, after deleting its own project', async () => {
    const table = { ...okRoutes(), [routes.list(1)]: [listed([]), cfError(500, 8000000, 'boom')] }
    const r = await go({ table })
    expect(r.code).toBe(1)
    expect(deletes(r.calls)).toEqual([`DELETE ${PROJECTS}/${NAME}`])
    expect(r.out).toMatch(/could not list/)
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

  it("lists a PR's files from its merge commit, with both sides of a rename", () => {
    const dir = temp()
    git(dir, 'init', '-q', '-b', 'main')
    write(dir, 'deploy/package.json', '{"a":1}\n')
    write(dir, 'src/a.ts', 'export const a = 1\n')
    git(dir, 'add', '-A')
    git(dir, 'commit', '-q', '-m', 'base')
    git(dir, 'checkout', '-q', '-b', 'pr')
    renameSync(join(dir, 'deploy/package.json'), join(dir, 'deploy/moved.json'))
    write(dir, 'docs/a file.md', 'text\n')
    git(dir, 'add', '-A')
    git(dir, 'commit', '-q', '-m', 'pr')
    git(dir, 'checkout', '-q', 'main')
    write(dir, 'src/b.ts', 'export const b = 2\n')
    git(dir, 'add', '-A')
    git(dir, 'commit', '-q', '-m', 'main moves on')
    // GitHub tests a pull request on a merge of its head into the base, whose first parent is the base.
    git(dir, 'merge', '-q', '--no-ff', '-m', 'merge', 'pr')
    expect(changedFiles(dir)?.sort()).toEqual(['deploy/moved.json', 'deploy/package.json', 'docs/a file.md'])
  })

  it('cannot say when HEAD is not a merge, or there is no repository', () => {
    const dir = temp()
    git(dir, 'init', '-q', '-b', 'main')
    write(dir, 'a.txt', 'a\n')
    git(dir, 'add', '-A')
    git(dir, 'commit', '-q', '-m', 'base')
    expect(changedFiles(dir)).toBeUndefined()
    expect(changedFiles(temp())).toBeUndefined()
  })
})

describe('touchesDeploy', () => {
  it('watches the deploy paths and only those', () => {
    for (const path of WATCHED as string[]) {
      const file = path.endsWith('/') ? `${path}x/y.txt` : path
      expect(touchesDeploy([file]), file).toBe(true)
      expect(touchesDeploy(['src/main.ts', file]), file).toBe(true)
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
    ])
      expect(touchesDeploy([file]), file).toBe(false)
    expect(touchesDeploy([])).toBe(false)
  })

  it('docs/deploy.md lists every watched path', () => {
    const docs = readFileSync('docs/deploy.md', 'utf8')
    for (const path of WATCHED as string[]) expect(docs, path).toContain(`\`${path}\``)
  })
})
