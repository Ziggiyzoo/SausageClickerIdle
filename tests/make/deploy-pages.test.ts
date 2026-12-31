import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it, vi } from 'vitest'
// @ts-expect-error plain .mjs script with no type declarations
import { BRANCH, deploy, DOMAIN, LIVE, MAX_PAGES, PROJECT, WRANGLER } from '../../scripts/deploy-pages.mjs'
// @ts-expect-error plain .mjs script with no type declarations
import { redactor, runChild, runRedacted } from '../../scripts/deploy-pages.mjs'
import { cfError, fakeFetch, json, type Call, type Reply } from './support/cloudflare-fake.ts'

// scripts/deploy.sh hands over to scripts/deploy-pages.mjs, which deploy.yaml runs with DEPLOY_TOKEN and nothing else. Every
// account detail below is synthetic. The logs of this public repository are public, so each case also checks that no line
// carries the token, the account ID, the account name or an email address (security.md; ASVS 5.0.0 13.3.1, 16.2.5).
const TOKEN = 'synthetic-token-Zq81xTn4'
const ACCOUNT = { id: '0123456789abcdef0123456789abcdef', name: 'player@example.com’s Account' }
const SUBDOMAIN = `${PROJECT}.pages.dev`
const HEADERS = [
  '# comment',
  '/*',
  "  Content-Security-Policy: default-src 'self'; object-src 'none'",
  '  X-Content-Type-Options: nosniff',
  '',
].join('\n')
const ENTRY = '/assets/index-Ab12Cd34.js'
const PAGE = `<!doctype html><script type="module" crossorigin src="${ENTRY}"></script>`

const dirs: string[] = []
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })))

type Files = Record<string, string | undefined>
const repo = (files: Files = {}) => {
  const root = mkdtempSync(join(tmpdir(), 'deploy-pages-'))
  dirs.push(root)
  const all: Files = { 'public/_headers': HEADERS, 'dist/_headers': HEADERS, 'dist/index.html': PAGE, ...files }
  for (const [name, text] of Object.entries(all)) {
    if (text === undefined) continue
    mkdirSync(join(root, name, '..'), { recursive: true })
    writeFileSync(join(root, name), text)
  }
  return root
}

const liveHeaders = {
  'content-security-policy': "default-src 'self'; object-src 'none'",
  'x-content-type-options': 'nosniff',
}
const CACHE_DEFAULT = 'public, max-age=0, must-revalidate'
const CACHE_POLICY = `${CACHE_DEFAULT}, no-transform`
const CACHE_HEADERS = `${HEADERS}/\n  Cache-Control: ${CACHE_POLICY}\n`
const cacheFiles = { 'public/_headers': CACHE_HEADERS, 'dist/_headers': CACHE_HEADERS }
const cacheHeaders = { ...liveHeaders, 'cache-control': CACHE_POLICY }
const INLINE_LOADER = "<script>var u='/cdn-cgi/challenge-platform/scripts/jsd/main.js'</script>"
const API = 'https://api.cloudflare.com/client/v4'
const PAGES = `${API}/accounts/${ACCOUNT.id}/pages/projects/${PROJECT}`
const routes = {
  accounts: `GET ${API}/accounts?per_page=50`,
  project: `GET ${PAGES}`,
  create: `POST ${API}/accounts/${ACCOUNT.id}/pages/projects`,
  live: `GET https://${SUBDOMAIN}/`,
  custom: `GET https://${DOMAIN}/`,
  liveEntry: `GET https://${SUBDOMAIN}${ENTRY}`,
  customEntry: `GET https://${DOMAIN}${ENTRY}`,
  list: (page: number) => `GET ${PAGES}/deployments?page=${page}`,
  remove: (deployment: string) => `DELETE ${PAGES}/deployments/${deployment}?force=true`,
}
// Synthetic deployment IDs. The live one is the project's canonical_deployment, which the script re-reads after the live
// check and never deletes.
const LIVE_ID = '0b1e5a7c-1d2e-4f30-8a41-5b6c7d8e9f00'
const OLD = ['1a2b3c4d-0000-4000-8000-000000000001', '1a2b3c4d-0000-4000-8000-000000000002']
const project = (fields: object = {}) =>
  json({
    name: PROJECT,
    subdomain: SUBDOMAIN,
    production_branch: BRANCH,
    canonical_deployment: { id: LIVE_ID },
    ...fields,
  })
// info null: Cloudflare gives no page count.
const deployments = (ids: string[], info: object | null = { total_pages: 1 }) => ({
  status: 200,
  body: { success: true, errors: [], result: ids.map((id) => ({ id })), ...(info && { result_info: info }) },
})
// The first project read names the deployment that was live before this run; the re-read names this run's.
const okRoutes = (): Record<string, Reply | Reply[]> => ({
  [routes.accounts]: json([ACCOUNT]),
  [routes.project]: [project({ canonical_deployment: { id: OLD[0] } }), project()],
  [routes.live]: { body: PAGE, headers: liveHeaders },
  [routes.custom]: { body: PAGE, headers: liveHeaders },
  [routes.liveEntry]: { headers: { 'content-encoding': 'br' } },
  [routes.customEntry]: { headers: { 'content-encoding': 'br' } },
  [routes.list(1)]: deployments([OLD[0]!, LIVE_ID]),
  [routes.remove(OLD[0]!)]: json(null),
})
const deletes = (calls: Call[]) => calls.filter((c) => c.method === 'DELETE').map((c) => `${c.method} ${c.url}`)

type Run = { command: string; args: string[]; env: Record<string, string | undefined>; cwd: string }
const ENV = { DEPLOY_TOKEN: TOKEN, PATH: '/usr/bin', HOME: '/home/runner' }
const go = async (
  opts: { root?: string; table?: Record<string, Reply | Reply[]>; status?: number[]; env?: object } = {},
) => {
  const root = opts.root ?? repo()
  const { fetch, calls } = fakeFetch(opts.table ?? okRoutes())
  const runs: Run[] = []
  const lines: string[] = []
  const statuses = [...(opts.status ?? [0, 0])]
  const waits: number[] = []
  const code = await deploy({
    env: opts.env ?? ENV,
    root,
    fetch,
    // Each child prints a line naming every secret, as wrangler's API errors do, through the redactor deploy() gives it.
    run: async (
      command: string,
      args: string[],
      o: { env: Run['env']; cwd: string; redact: (t: string) => string },
    ) => {
      runs.push({ command, args, env: o.env, cwd: o.cwd })
      lines.push(o.redact(`${command}: ${TOKEN} GET /accounts/${ACCOUNT.id}/pages for ${ACCOUNT.name}`))
      return statuses.shift() ?? 0
    },
    log: (line: string) => lines.push(line),
    error: (line: string) => lines.push(line),
    wait: async (ms: number) => void waits.push(ms),
  })
  const out = lines.join('\n')
  return { code, calls, runs, out, waits }
}
const leaks = (out: string) =>
  [TOKEN, ACCOUNT.id, ACCOUNT.name, 'player@example.com'].filter((secret) => out.includes(secret))
// Log lines give counts, never deployment IDs.
const ids = (out: string) => [...OLD, LIVE_ID].filter((id) => out.includes(id))

describe('scripts/deploy-pages.mjs', () => {
  it('creates the project on the first deploy, then deploys dist/ and checks the live site', async () => {
    const table = {
      ...okRoutes(),
      [routes.project]: [cfError(404, 8000007, 'Project not found.'), project()],
      [routes.create]: json({ name: PROJECT, subdomain: SUBDOMAIN, production_branch: BRANCH }),
    }
    const r = await go({ table })
    expect(r.code).toBe(0)
    expect(r.calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      routes.accounts,
      routes.project,
      routes.create,
      routes.live,
      routes.liveEntry,
      routes.custom,
      routes.customEntry,
      routes.project,
      routes.list(1),
      routes.remove(OLD[0]!),
    ])
    // Both live addresses are fetched without the token; every API call carries it.
    expect(r.calls.filter((c) => c.url.startsWith(API)).every((c) => c.auth === `Bearer ${TOKEN}`)).toBe(true)
    expect(r.calls.filter((c) => !c.url.startsWith(API)).map((c) => c.auth)).toEqual([null, null, null, null])
    expect(r.calls[2]!.body).toEqual({ name: PROJECT, production_branch: 'main' })
    expect(r.runs.map((x) => [x.command, ...x.args])).toEqual([
      ['npm', 'ci', '--prefix', 'deploy', '--ignore-scripts', '--no-audit', '--no-fund'],
      [process.execPath, WRANGLER, 'pages', 'deploy', 'dist', '--project-name', PROJECT, '--branch', 'main'],
    ])
    expect(r.calls.every((c) => c.signal)).toBe(true)
    expect(r.out).toContain(`https://${SUBDOMAIN}`)
    expect(r.out).toContain(`https://${DOMAIN}`)
    expect(r.out).toContain('GET /accounts/[redacted]/pages for [redacted]')
    expect(leaks(r.out)).toEqual([])
  })

  it('reuses the project when it exists', async () => {
    const r = await go()
    expect(r.code).toBe(0)
    expect(r.calls.map((c) => c.method)).not.toContain('POST')
    expect(r.runs).toHaveLength(2)
  })

  it('installs wrangler without install scripts or the token in its environment', async () => {
    const r = await go()
    const [install, wrangler] = r.runs
    expect(install!.args).toContain('--ignore-scripts')
    expect(Object.values(install!.env)).not.toContain(TOKEN)
    expect(install!.env.PATH).toBe(ENV.PATH)
    // Wrangler gets the token under its own name, the account, and no metrics.
    expect(wrangler!.env).toMatchObject({
      CLOUDFLARE_API_TOKEN: TOKEN,
      CLOUDFLARE_ACCOUNT_ID: ACCOUNT.id,
      WRANGLER_SEND_METRICS: 'false',
      PATH: ENV.PATH,
    })
    expect(wrangler!.env.DEPLOY_TOKEN).toBeUndefined()
  })

  it.each([
    ['no account', []],
    ['two accounts', [ACCOUNT, { id: 'fedcba9876543210fedcba9876543210', name: 'other@example.com’s Account' }]],
  ])('refuses a token that sees %s, before wrangler and without naming one', async (_name, accounts) => {
    const r = await go({ table: { ...okRoutes(), [routes.accounts]: json(accounts) } })
    expect(r.code).toBe(1)
    expect(r.runs).toEqual([])
    expect(r.out).toMatch(/exactly one account/)
    expect(leaks(r.out)).toEqual([])
    expect(r.out).not.toContain('fedcba9876543210fedcba9876543210')
  })

  it('names DEPLOY_TOKEN in the account-count message', async () => {
    // The message comes from findAccount, which the deploy test shares; production must still name its own secret.
    const other = { id: '0123456789abcdef0123456789abcdef', name: 'other@example.com’s Account' }
    const r = await go({ table: { ...okRoutes(), [routes.accounts]: json([ACCOUNT, other]) } })
    expect(r.code).toBe(1)
    expect(r.out).toMatch(/DEPLOY_TOKEN must see exactly one account and it sees 2/)
    expect(leaks(r.out)).toEqual([])
  })

  it('refuses an account list that says there are more accounts than it returned', async () => {
    const table = {
      ...okRoutes(),
      [routes.accounts]: { body: { success: true, result: [ACCOUNT], result_info: { total_count: 2 } } },
    }
    const r = await go({ table })
    expect(r.code).toBe(1)
    expect(r.runs).toEqual([])
  })

  it('refuses an account ID that is not 32 hex digits, so it never reaches a URL', async () => {
    const table = { ...okRoutes(), [routes.accounts]: json([{ id: '../../user', name: 'x' }]) }
    const r = await go({ table })
    expect(r.code).toBe(1)
    expect(r.calls).toHaveLength(1)
  })

  it.each<[string, Reply]>([
    ['a refusal', cfError(403, 10000, 'Authentication error')],
    ['a server error that is not JSON', { status: 502, body: 'Bad gateway' }],
    ['a network failure', new Error('The operation was aborted due to timeout')],
    ['an HTTP 200 that says it failed', { status: 200, body: { success: false, errors: [], result: [] } }],
  ])('fails on %s from the API, before wrangler, naming nothing secret', async (_name, reply) => {
    const r = await go({ table: { ...okRoutes(), [routes.accounts]: reply } })
    expect(r.code).toBe(1)
    expect(r.runs).toEqual([])
    expect(r.out).toMatch(/list accounts/)
    expect(leaks(r.out)).toEqual([])
  })

  it.each([
    ['a refusal', cfError(403, 10000, 'Authentication error')],
    ['a 404 that is not "project not found"', cfError(404, 7003, 'Could not route to /client/v4/accounts')],
    ['a 404 whose errors are not a list', { status: 404, body: { success: false, errors: { code: 8000007 } } }],
  ])('fails when the project read gets %s, and does not create one', async (_name, reply) => {
    const r = await go({ table: { ...okRoutes(), [routes.project]: reply } })
    expect(r.code).toBe(1)
    expect(r.out).toContain('could not read the Pages project: HTTP')
    expect(r.calls.map((c) => c.method)).not.toContain('POST')
    expect(r.runs).toEqual([])
  })

  it('names the network error behind a failed request', async () => {
    const cause = Object.assign(new Error('getaddrinfo ENOTFOUND api.cloudflare.com'), { code: 'ENOTFOUND' })
    const r = await go({ table: { ...okRoutes(), [routes.accounts]: new TypeError('fetch failed', { cause }) } })
    expect(r.code).toBe(1)
    expect(r.out).toContain('could not list accounts: fetch failed: ENOTFOUND getaddrinfo ENOTFOUND api.cloudflare.com')
  })

  it('redacts the account in a project error, even where the message is cut short', async () => {
    // The ID straddles character 300 of the error detail, where the message is cut.
    const message = `${'x'.repeat(280)}${ACCOUNT.id} for ${ACCOUNT.name}`
    const r = await go({ table: { ...okRoutes(), [routes.project]: cfError(403, 10000, message) } })
    expect(r.code).toBe(1)
    expect(r.out).toContain('could not read the Pages project: HTTP 403')
    expect(leaks(r.out)).toEqual([])
    expect(r.out).not.toContain(ACCOUNT.id.slice(0, 8))
  })

  it('refuses a Git-connected project, which Cloudflare would build without the approval', async () => {
    const source = { type: 'github', config: { owner: 'someone', repo_name: 'game', production_branch: BRANCH } }
    const table = {
      ...okRoutes(),
      [routes.project]: json({ name: PROJECT, subdomain: SUBDOMAIN, production_branch: BRANCH, source }),
    }
    const r = await go({ table })
    expect(r.code).toBe(1)
    expect(r.out).toMatch(/connected to Git/)
    expect(r.runs).toEqual([])
  })

  it('fails when creating the project fails', async () => {
    const table = {
      ...okRoutes(),
      [routes.project]: cfError(404, 8000007, 'Project not found.'),
      [routes.create]: cfError(400, 8000000, 'Invalid request'),
    }
    const r = await go({ table })
    expect(r.code).toBe(1)
    expect(r.out).toMatch(/create the Pages project/)
    expect(r.runs).toEqual([])
  })

  it('refuses a project whose production branch is not main, where the deploy would be a preview', async () => {
    const table = {
      ...okRoutes(),
      [routes.project]: json({ name: PROJECT, subdomain: SUBDOMAIN, production_branch: 'prod' }),
    }
    const r = await go({ table })
    expect(r.code).toBe(1)
    expect(r.out).toMatch(/production branch/)
    expect(r.runs).toEqual([])
  })

  it('refuses a project subdomain that is not a pages.dev name', async () => {
    const table = {
      ...okRoutes(),
      [routes.project]: json({ name: PROJECT, subdomain: 'evil.example/x', production_branch: BRANCH }),
    }
    const r = await go({ table })
    expect(r.code).toBe(1)
    expect(r.runs).toEqual([])
  })

  // Inline script and style blocks are refused by scripts/check-release-bundle.mjs, which deploy.yaml runs on dist/ first.
  it.each<[string, Files, RegExp]>([
    ['with no index.html', { 'dist/index.html': undefined }, /index\.html/],
    ['with no _headers', { 'dist/_headers': undefined }, /_headers/],
    ['whose _headers differs from public/_headers', { 'dist/_headers': `${HEADERS}  X-Extra: 1\n` }, /_headers/],
    [
      'when public/_headers has no CSP',
      {
        'public/_headers': '/*\n  X-Content-Type-Options: nosniff\n',
        'dist/_headers': '/*\n  X-Content-Type-Options: nosniff\n',
      },
      /Content-Security-Policy/,
    ],
    [
      'when public/_headers has CSP only in the root rule',
      {
        'public/_headers': "/*\n  X-Content-Type-Options: nosniff\n/\n  Content-Security-Policy: default-src 'self'\n",
        'dist/_headers': "/*\n  X-Content-Type-Options: nosniff\n/\n  Content-Security-Policy: default-src 'self'\n",
      },
      /public\/_headers has no Content-Security-Policy/,
    ],
    [
      'when public/_headers has a rule the check cannot read',
      {
        'public/_headers': `${HEADERS}/assets/*\n  Cache-Control: no-store\n`,
        'dist/_headers': `${HEADERS}/assets/*\n  Cache-Control: no-store\n`,
      },
      /stopped: /,
    ],
  ])('refuses a dist %s, before any request', async (_name, files, message) => {
    const r = await go({ root: repo(files) })
    expect(r.code).toBe(1)
    expect(r.out).toMatch(message)
    expect(r.calls).toEqual([])
    expect(r.runs).toEqual([])
  })

  it('refuses to start without DEPLOY_TOKEN', async () => {
    const r = await go({ env: { PATH: '/usr/bin' } })
    expect(r.code).toBe(1)
    expect(r.out).toMatch(/DEPLOY_TOKEN/)
    expect(r.calls).toEqual([])
  })

  it('stops when the install fails, before wrangler', async () => {
    const r = await go({ status: [1] })
    expect(r.code).toBe(1)
    expect(r.runs).toHaveLength(1)
  })

  it("passes on wrangler's exit status and skips the live check", async () => {
    const r = await go({ status: [0, 7] })
    expect(r.code).toBe(7)
    expect(r.calls.map((c) => c.url)).not.toContain(`https://${SUBDOMAIN}/`)
    expect(r.calls.map((c) => c.url)).not.toContain(`https://${DOMAIN}/`)
    expect(r.calls.filter((c) => `${c.method} ${c.url}` === routes.project)).toHaveLength(1)
    expect(r.calls.filter((c) => c.url.includes('/deployments'))).toEqual([])
    expect(deletes(r.calls)).toEqual([])
  })

  it('waits for the new build to go live', async () => {
    const stale = { body: PAGE.replace(ENTRY, '/assets/index-Old00000.js'), headers: liveHeaders }
    const cut = { body: new Error('terminated'), headers: liveHeaders }
    const r = await go({
      table: { ...okRoutes(), [routes.live]: [stale, new Error('reset'), cut, { body: PAGE, headers: liveHeaders }] },
    })
    expect(r.code).toBe(0)
    expect(r.waits).toEqual([LIVE.gapMs, LIVE.gapMs, LIVE.gapMs])
  })

  it.each<[string, Reply]>([
    ['the old build', { body: PAGE.replace(ENTRY, '/assets/index-Old00000.js'), headers: liveHeaders }],
    // An injected beacon (Web Analytics turned on for the project) would be blocked by the CSP for every player.
    [
      'a page the host altered',
      { body: `${PAGE}<script defer src="https://beacon.example/b.js"></script>`, headers: liveHeaders },
    ],
    ['no CSP', { body: PAGE, headers: { 'x-content-type-options': 'nosniff' } }],
    ['a different CSP', { body: PAGE, headers: { ...liveHeaders, 'content-security-policy': 'default-src *' } }],
    [
      'a second copy of a header that differs from ours',
      { body: PAGE, headers: { ...liveHeaders, 'x-content-type-options': 'sniff, nosniff' } },
    ],
    ['an error page', { status: 404, body: PAGE, headers: liveHeaders }],
  ])('fails the live check when the site keeps serving %s', async (_name, reply) => {
    const r = await go({ table: { ...okRoutes(), [routes.live]: reply } })
    expect(r.code).toBe(1)
    expect(r.waits).toHaveLength(LIVE.tries - 1)
    expect(r.out).toMatch(/live/)
    // A failed live check keeps every earlier deployment, so the last good build is still there to go back to.
    expect(r.calls.filter((c) => `${c.method} ${c.url}` === routes.project)).toHaveLength(1)
    expect(r.calls.filter((c) => c.url.includes('/deployments'))).toEqual([])
    expect(deletes(r.calls)).toEqual([])
  })

  it('accepts a header the host sends twice when both copies are ours', async () => {
    const headers = { ...liveHeaders, 'x-content-type-options': 'nosniff, nosniff' }
    const r = await go({ table: { ...okRoutes(), [routes.live]: { body: PAGE, headers } } })
    expect(r.code).toBe(0)
  })

  it('accepts repeated copies of the declared referrer-policy', async () => {
    const policy = 'strict-origin-when-cross-origin'
    const source = `${HEADERS}  Referrer-Policy: ${policy}\n`
    const r = await go({
      root: repo({ 'public/_headers': source, 'dist/_headers': source }),
      table: {
        ...okRoutes(),
        [routes.live]: { body: PAGE, headers: { ...liveHeaders, 'referrer-policy': `${policy}, ${policy}` } },
        [routes.custom]: { body: PAGE, headers: { ...liveHeaders, 'referrer-policy': policy } },
      },
    })
    expect(r.code).toBe(0)
    expect(deletes(r.calls)).toEqual([routes.remove(OLD[0]!)])
  })

  it.each([
    ['one complete value', CACHE_POLICY],
    ['two complete identical values', `${CACHE_POLICY}, ${CACHE_POLICY}`],
    ['three complete identical values', `${CACHE_POLICY}, ${CACHE_POLICY}, ${CACHE_POLICY}`],
  ])('accepts cache-control with %s', async (_name, value) => {
    const r = await go({
      root: repo(cacheFiles),
      table: {
        ...okRoutes(),
        [routes.live]: { body: PAGE, headers: { ...cacheHeaders, 'cache-control': value } },
        [routes.custom]: { body: PAGE, headers: cacheHeaders },
      },
    })
    expect(r.code).toBe(0)
    expect(deletes(r.calls)).toEqual([routes.remove(OLD[0]!)])
    expect(leaks(r.out)).toEqual([])
  })

  it.each([
    ['missing', undefined, /cache-control is missing/i],
    ['the Pages default', CACHE_DEFAULT, /cache-control is not the value in public\/_headers/i],
    ['the default before the policy', `${CACHE_DEFAULT}, ${CACHE_POLICY}`, /cache-control is not the value/i],
    ['the default after the policy', `${CACHE_POLICY}, ${CACHE_DEFAULT}`, /cache-control is not the value/i],
    [
      'the default after two copies',
      `${CACHE_POLICY}, ${CACHE_POLICY}, ${CACHE_DEFAULT}`,
      /cache-control is not the value/i,
    ],
    ['a trailing separator', `${CACHE_POLICY}, `, /cache-control is not the value/i],
    ['two copies without a separator', `${CACHE_POLICY}${CACHE_POLICY}`, /cache-control is not the value/i],
    ['extra space before the last copy', `${CACHE_POLICY},  ${CACHE_POLICY}`, /cache-control is not the value/i],
    ['a case-changed copy', `${CACHE_POLICY}, ${CACHE_POLICY.toUpperCase()}`, /cache-control is not the value/i],
    ['empty', '', /cache-control is not the value/i],
  ])('rejects cache-control when it is %s', async (_name, value, message) => {
    const headers = value === undefined ? liveHeaders : { ...liveHeaders, 'cache-control': value }
    const r = await go({
      root: repo(cacheFiles),
      table: {
        ...okRoutes(),
        [routes.live]: { body: PAGE, headers },
        [routes.custom]: { body: PAGE, headers: cacheHeaders },
      },
    })
    expect(r.code).toBe(1)
    expect(r.out).toMatch(message)
    expect(r.out).not.toContain(`https://${DOMAIN} is not live`)
    expect(deletes(r.calls)).toEqual([])
    expect(leaks(r.out)).toEqual([])
  })

  // JavaScript Detections, Rocket Loader and Email Obfuscation load from /cdn-cgi/ on the custom domain's
  // zone, Web Analytics from cloudflareinsights.com. The CSP blocks each one, and pages.dev never shows them.
  it.each([
    ['a /cdn-cgi/ script', INLINE_LOADER],
    ['the Web Analytics beacon', '<script defer src="https://static.cloudflareinsights.com/beacon.min.js"></script>'],
  ])('names the custom domain when Cloudflare adds %s to its page', async (_name, script) => {
    const injected = `${PAGE}${script}`
    const r = await go({ table: { ...okRoutes(), [routes.custom]: { body: injected, headers: liveHeaders } } })
    expect(r.code).toBe(1)
    expect(r.waits).toHaveLength(LIVE.tries - 1)
    expect(r.out).toContain(`https://${DOMAIN} is not live with this build after ${LIVE.tries} tries`)
    expect(r.out).toMatch(/Cloudflare added a script/)
    expect(r.out).not.toContain(`https://${SUBDOMAIN} is not live`)
    // pages.dev passed on the first try and is not fetched again.
    expect(r.calls.filter((c) => c.url === `https://${SUBDOMAIN}/`)).toHaveLength(1)
    expect(r.calls.filter((c) => `${c.method} ${c.url}` === routes.project)).toHaveLength(1)
    expect(deletes(r.calls)).toEqual([])
    expect(leaks(r.out)).toEqual([])
  })

  it.each(['br', 'gzip'])('accepts an entry script compressed with %s on both hosts', async (encoding) => {
    const entry = { headers: { 'content-encoding': encoding } }
    const r = await go({
      table: {
        ...okRoutes(),
        [routes.liveEntry]: entry,
        [routes.customEntry]: {
          headers: { ...entry.headers, 'cache-control': 'public, max-age=14400, must-revalidate' },
        },
      },
    })
    expect(r.code).toBe(0)
    expect(r.calls.filter((c) => c.url.endsWith(ENTRY)).map((c) => c.acceptEncoding)).toEqual(['br, gzip', 'br, gzip'])
    expect(deletes(r.calls)).toEqual([routes.remove(OLD[0]!)])
  })

  it.each<[string, Reply, string]>([
    ['uncompressed', {}, 'the entry script is not compressed'],
    [
      'a non-200 response',
      { status: 206, headers: { 'content-encoding': 'br' } },
      'the entry script answered HTTP 206',
    ],
  ])('blocks pruning when the custom-domain entry script serves %s', async (_name, entry, problem) => {
    const r = await go({ table: { ...okRoutes(), [routes.customEntry]: entry } })
    expect(r.code).toBe(1)
    expect(r.out).toContain(`https://${DOMAIN} is not live with this build after ${LIVE.tries} tries: ${problem}`)
    expect(r.out).toContain('docs/deploy.md')
    expect(r.out).not.toContain(`https://${SUBDOMAIN} is not live`)
    expect(r.calls.filter((c) => `${c.method} ${c.url}` === routes.liveEntry)).toHaveLength(1)
    expect(r.calls.filter((c) => `${c.method} ${c.url}` === routes.customEntry)).toHaveLength(LIVE.tries)
    expect(r.calls.filter((c) => `${c.method} ${c.url}` === routes.project)).toHaveLength(1)
    expect(deletes(r.calls)).toEqual([])
    expect(leaks(r.out)).toEqual([])
  })

  it('fails before fetching the site when the build has no local module entry script', async () => {
    const page = '<!doctype html><script type="module" src="//example.com/index-Ab12Cd34.js"></script>'
    const r = await go({ root: repo({ 'dist/index.html': page }) })
    expect(r.code).toBe(1)
    expect(r.out).toContain('dist/index.html has no local module entry script')
    expect(r.calls.filter((c) => !c.url.startsWith(API))).toEqual([])
    expect(deletes(r.calls)).toEqual([])
  })

  // pages.dev has no zone: there the beacon comes from the project's own Web Analytics setting.
  it('points to the project setting when the pages.dev page carries the Web Analytics beacon', async () => {
    const beacon = '<script defer src="https://static.cloudflareinsights.com/beacon.min.js"></script>'
    const r = await go({ table: { ...okRoutes(), [routes.live]: { body: `${PAGE}${beacon}`, headers: liveHeaders } } })
    expect(r.code).toBe(1)
    expect(r.out).toContain(`https://${SUBDOMAIN} is not live with this build after ${LIVE.tries} tries`)
    expect(r.out).toMatch(/Cloudflare added a script/)
    expect(r.out).toMatch(/Web Analytics on the project/)
    expect(r.out).not.toContain(`https://${DOMAIN} is not live`)
    expect(deletes(r.calls)).toEqual([])
    expect(leaks(r.out)).toEqual([])
  })

  it.each<[string, Reply]>([
    ['the old build', { body: PAGE.replace(ENTRY, '/assets/index-Old00000.js'), headers: liveHeaders }],
    ['nothing (a network error)', new Error('getaddrinfo ENOTFOUND')],
    ['no CSP', { body: PAGE, headers: { 'x-content-type-options': 'nosniff' } }],
  ])('fails the live check when the custom domain keeps serving %s', async (_name, reply) => {
    const r = await go({ table: { ...okRoutes(), [routes.custom]: reply } })
    expect(r.code).toBe(1)
    expect(r.out).toContain(`https://${DOMAIN} is not live`)
    expect(deletes(r.calls)).toEqual([])
    expect(leaks(r.out)).toEqual([])
  })

  it('fails the live check at both addresses, naming each', async () => {
    const stale = { body: PAGE.replace(ENTRY, '/assets/index-Old00000.js'), headers: liveHeaders }
    const r = await go({ table: { ...okRoutes(), [routes.live]: stale, [routes.custom]: stale } })
    expect(r.code).toBe(1)
    expect(r.waits).toHaveLength(LIVE.tries - 1)
    expect(r.out).toContain(`https://${SUBDOMAIN} is not live with this build after ${LIVE.tries} tries`)
    expect(r.out).toContain(`https://${DOMAIN} is not live with this build after ${LIVE.tries} tries`)
    expect(r.calls.filter((c) => `${c.method} ${c.url}` === routes.project)).toHaveLength(1)
    expect(deletes(r.calls)).toEqual([])
    expect(leaks(r.out)).toEqual([])
  })

  it('waits for both addresses, checking each until it passes', async () => {
    const stale = { body: PAGE.replace(ENTRY, '/assets/index-Old00000.js'), headers: liveHeaders }
    const fresh = { body: PAGE, headers: liveHeaders }
    const r = await go({
      table: { ...okRoutes(), [routes.live]: [stale, fresh], [routes.custom]: [stale, stale, fresh] },
    })
    expect(r.code).toBe(0)
    expect(r.waits).toEqual([LIVE.gapMs, LIVE.gapMs])
    expect(r.calls.map((c) => c.url).filter((u) => !u.startsWith(API))).toEqual([
      `https://${SUBDOMAIN}/`,
      `https://${DOMAIN}/`,
      `https://${SUBDOMAIN}/`,
      `https://${SUBDOMAIN}${ENTRY}`,
      `https://${DOMAIN}/`,
      `https://${DOMAIN}/`,
      `https://${DOMAIN}${ENTRY}`,
    ])
    expect(leaks(r.out)).toEqual([])
  })
})

describe('deleting earlier deployments', () => {
  const at = (r: { calls: Call[] }, key: string) => r.calls.findIndex((c) => `${c.method} ${c.url}` === key)

  it('deletes every deployment but the live one, after both addresses pass', async () => {
    const table = {
      ...okRoutes(),
      [routes.list(1)]: deployments([OLD[0]!, LIVE_ID, OLD[1]!]),
      [routes.remove(OLD[1]!)]: json(null),
    }
    const r = await go({ table })
    expect(r.code).toBe(0)
    expect(deletes(r.calls)).toEqual([routes.remove(OLD[0]!), routes.remove(OLD[1]!)])
    expect(deletes(r.calls).join()).not.toContain(LIVE_ID)
    expect(r.calls.filter((c) => c.method === 'DELETE').every((c) => c.auth === `Bearer ${TOKEN}`)).toBe(true)
    // The project is read again only once both live addresses serve this build.
    const reread = r.calls.findLastIndex((c) => `${c.method} ${c.url}` === routes.project)
    for (const route of [routes.custom, routes.live, routes.customEntry, routes.liveEntry])
      expect(reread).toBeGreaterThan(at(r, route))
    expect(r.out).toContain(`live at https://${SUBDOMAIN} and https://${DOMAIN} with this build`)
    expect(r.out).toMatch(/deleted 2 earlier deployments/)
    expect(ids(r.out)).toEqual([])
    expect(leaks(r.out)).toEqual([])
  })

  it('deletes nothing when only the live deployment exists', async () => {
    const r = await go({ table: { ...okRoutes(), [routes.list(1)]: deployments([LIVE_ID]) } })
    expect(r.code).toBe(0)
    expect(deletes(r.calls)).toEqual([])
    expect(r.out).toMatch(/no earlier deployments/)
    expect(leaks(r.out)).toEqual([])
  })

  it('reads every page before deleting', async () => {
    const table = {
      ...okRoutes(),
      [routes.list(1)]: deployments([OLD[0]!, LIVE_ID], { total_pages: 2 }),
      [routes.list(2)]: deployments([OLD[1]!], { total_pages: 2 }),
      [routes.remove(OLD[1]!)]: json(null),
    }
    const r = await go({ table })
    expect(r.code).toBe(0)
    expect(at(r, routes.list(2))).toBeLessThan(at(r, routes.remove(OLD[0]!)))
    expect(deletes(r.calls)).toHaveLength(2)
    expect(leaks(r.out)).toEqual([])
  })

  it('without a page count, reads until a page brings nothing new', async () => {
    const table = {
      ...okRoutes(),
      [routes.list(1)]: deployments([OLD[0]!, LIVE_ID], null),
      // A list that ignored the page number would repeat page 1.
      [routes.list(2)]: deployments([OLD[0]!, LIVE_ID], null),
    }
    const r = await go({ table })
    expect(r.code).toBe(0)
    expect(r.calls.filter((c) => c.url.includes('/deployments?page='))).toHaveLength(2)
    expect(deletes(r.calls)).toEqual([routes.remove(OLD[0]!)])
    expect(leaks(r.out)).toEqual([])
  })

  it(`deletes nothing when the list runs past ${MAX_PAGES} pages`, async () => {
    const table: Record<string, Reply | Reply[]> = { ...okRoutes() }
    for (let page = 1; page <= MAX_PAGES; page++)
      table[routes.list(page)] = deployments(
        [page === 1 ? LIVE_ID : `1a2b3c4d-0000-4000-8000-${String(page).padStart(12, '0')}`],
        null,
      )
    const r = await go({ table })
    expect(r.code).toBe(1)
    expect(r.out).toContain(`the deployment list runs past ${MAX_PAGES} pages; no deployment was deleted`)
    expect(r.calls.filter((c) => c.url.includes('/deployments?page='))).toHaveLength(MAX_PAGES)
    expect(deletes(r.calls)).toEqual([])
    expect(leaks(r.out)).toEqual([])
  })

  it.each<[string, Record<string, Reply | Reply[]>]>([
    ['Cloudflare names no live deployment', { [routes.project]: project({ canonical_deployment: null }) }],
    // Wrangler can exit 0 before its deployment goes live, and an unchanged index.html passes on the old one.
    ['Cloudflare still names the deployment from before this run', { [routes.project]: project() }],
    ['the live deployment is not in the list', { [routes.list(1)]: deployments([OLD[0]!, OLD[1]!]) }],
    ['a deployment ID is not a UUID', { [routes.list(1)]: deployments([LIVE_ID, '../../projects/other']) }],
    ['the list is not a list', { [routes.list(1)]: json({ id: OLD[0] }) }],
    ['the list is refused', { [routes.list(1)]: cfError(500, 8000000, `internal error for ${ACCOUNT.id}`) }],
    ['the list request fails', { [routes.list(1)]: new Error('read ECONNRESET') }],
    ['the second project read fails', { [routes.project]: [project(), cfError(503, 10013, 'Service unavailable')] }],
    [
      'the second project read fails on the network',
      { [routes.project]: [project({ canonical_deployment: { id: OLD[0] } }), new Error('read ECONNRESET')] },
    ],
    // A failure after page 1 must not be taken for the end of the list.
    [
      'a later page of the list is refused',
      {
        [routes.list(1)]: deployments([OLD[0]!, LIVE_ID], { total_pages: 2 }),
        [routes.list(2)]: cfError(500, 8000000, 'internal error'),
      },
    ],
    [
      'a later page of the list fails on the network',
      {
        [routes.list(1)]: deployments([OLD[0]!, LIVE_ID], { total_pages: 2 }),
        [routes.list(2)]: new Error('read ECONNRESET'),
      },
    ],
  ])('deletes nothing when %s', async (_name, replies) => {
    const r = await go({ table: { ...okRoutes(), ...replies } })
    expect(r.code).toBe(1)
    expect(r.out).toMatch(/the site is live, but .*; no deployment was deleted\./)
    expect(deletes(r.calls)).toEqual([])
    expect(leaks(r.out)).toEqual([])
  })

  it.each<[string, Reply, string]>([
    [
      'is refused',
      cfError(500, 8000000, `could not delete for ${ACCOUNT.name}`),
      'could not delete a deployment: HTTP 500',
    ],
    ['fails on the network', new Error('read ECONNRESET'), 'could not delete a deployment: read ECONNRESET'],
  ])('reports a delete that %s, after trying the rest', async (_name, reply, reason) => {
    const table = {
      ...okRoutes(),
      [routes.list(1)]: deployments([OLD[0]!, LIVE_ID, OLD[1]!]),
      [routes.remove(OLD[0]!)]: reply,
      [routes.remove(OLD[1]!)]: json(null),
    }
    const r = await go({ table })
    expect(r.code).toBe(1)
    expect(deletes(r.calls)).toHaveLength(2)
    expect(r.out).toMatch(/the site is live, but 1 of 2 earlier deployments could not be deleted/)
    expect(r.out).toContain(reason)
    expect(r.out).toMatch(/re-run/)
    expect(ids(r.out)).toEqual([])
    expect(leaks(r.out)).toEqual([])
  })
})

describe('redaction', () => {
  it('replaces every secret and any email address, longest first', () => {
    const redact = redactor([TOKEN, ACCOUNT.id, ACCOUNT.name])
    const text = `GET /accounts/${ACCOUNT.id}/x for ${ACCOUNT.name} by player@example.com with ${TOKEN}`
    const out = redact(text)
    expect(leaks(out)).toEqual([])
    expect(out).toContain('/accounts/[redacted]/x')
  })

  it('redacts an email address with an internationalized domain, and leaves a package version alone', () => {
    expect(redactor([])('by spieler@münchen.de and wrangler@4.177.0')).toBe('by [redacted email] and wrangler@4.177.0')
  })

  it('ignores empty and very short secrets, which would shred the log', () => {
    expect(redactor(['', 'ab'])('a tab')).toBe('a tab')
  })

  it("redacts a child's output line by line, even when a secret is split across writes", async () => {
    let stdout = ''
    let stderr = ''
    const script = [
      `process.stdout.write('/accounts/${ACCOUNT.id.slice(0, 10)}')`,
      `setTimeout(() => { process.stdout.write('${ACCOUNT.id.slice(10)}/pages\\nlast line without end'); process.stderr.write('mail player@example.com\\n'); process.exit(3) }, 50)`,
    ].join(';')
    const code = await runRedacted(process.execPath, ['-e', script], {
      env: process.env,
      cwd: process.cwd(),
      redact: redactor([ACCOUNT.id]),
      stdout: (s: string) => void (stdout += s),
      stderr: (s: string) => void (stderr += s),
    })
    expect(code).toBe(3)
    expect(stdout).toBe('/accounts/[redacted]/pages\nlast line without end')
    expect(stderr).toBe('mail [redacted email]\n')
  })

  it('the production adapter writes only redacted output to this process', async () => {
    const written: string[] = []
    const capture = (chunk: unknown) => {
      written.push(String(chunk))
      return true
    }
    const out = vi.spyOn(process.stdout, 'write').mockImplementation(capture)
    const err = vi.spyOn(process.stderr, 'write').mockImplementation(capture)
    const script = `console.log('/accounts/${ACCOUNT.id} ${TOKEN}'); console.error('mail player@example.com')`
    let code: number
    try {
      code = await runChild(process.execPath, ['-e', script], {
        env: process.env,
        cwd: process.cwd(),
        redact: redactor([TOKEN, ACCOUNT.id, ACCOUNT.name]),
      })
    } finally {
      out.mockRestore()
      err.mockRestore()
    }
    expect(code).toBe(0)
    expect(written).toContain('/accounts/[redacted] [redacted]\n')
    expect(written).toContain('mail [redacted email]\n')
    expect(leaks(written.join(''))).toEqual([])
  })

  it('reports a command that cannot start as a failure', async () => {
    let stderr = ''
    const code = await runRedacted('no-such-command-sc', [], {
      env: process.env,
      cwd: process.cwd(),
      redact: (s: string) => s,
      stdout: () => undefined,
      stderr: (s: string) => void (stderr += s),
    })
    expect(code).toBe(1)
    expect(stderr).toMatch(/no-such-command-sc/)
  })
})

describe('the deploy package', () => {
  const pkg = JSON.parse(readFileSync('deploy/package.json', 'utf8'))
  const lock = JSON.parse(readFileSync('deploy/package-lock.json', 'utf8'))
  const root = JSON.parse(readFileSync('package.json', 'utf8'))

  it('pins wrangler to one exact version, with a lockfile that matches', () => {
    expect(pkg.private).toBe(true)
    expect(Object.keys(pkg.dependencies ?? {})).toEqual(['wrangler'])
    expect(pkg.devDependencies).toBeUndefined()
    expect(pkg.dependencies.wrangler).toMatch(/^\d+\.\d+\.\d+$/)
    expect(lock.lockfileVersion).toBe(3)
    expect(lock.packages[''].dependencies).toEqual(pkg.dependencies)
    expect(lock.packages['node_modules/wrangler'].version).toBe(pkg.dependencies.wrangler)
    expect(lock.packages['node_modules/wrangler'].integrity).toMatch(/^sha512-/)
  })

  it('names the Node line the rest of the repository uses', () => {
    expect(pkg.engines).toEqual(root.engines)
  })

  it('keeps wrangler out of the root package, which every CI job installs', () => {
    for (const field of ['dependencies', 'devDependencies', 'optionalDependencies'])
      expect(Object.keys(root[field] ?? {})).not.toContain('wrangler')
  })

  it('is where the helper runs wrangler from', () => {
    expect(WRANGLER).toBe('deploy/node_modules/wrangler/bin/wrangler.js')
    expect(lock.packages['node_modules/wrangler'].bin).toMatchObject({ wrangler: 'bin/wrangler.js' })
  })
})

describe('scripts/deploy.sh', () => {
  const sh = readFileSync('scripts/deploy.sh', 'utf8')

  it('keeps the token guard and hands over to the helper', () => {
    expect(sh).toContain(': "${DEPLOY_TOKEN:?DEPLOY_TOKEN is set only in the production environment}"')
    expect(sh).toMatch(/^exec node scripts\/deploy-pages\.mjs$/m)
    expect(sh).toMatch(/^set -euo pipefail$/m)
  })

  // Tracing would print the token's expansion into the public log.
  it('never turns on shell tracing', () => {
    const code = sh.split('\n').filter((line) => !line.trimStart().startsWith('#'))
    expect(code.join('\n')).not.toMatch(/set -[a-z]*x|set -o xtrace|bash -x/)
  })

  // The job's exit status is all deploy.yaml has, so this runs the real entry point. With no dist/ the helper stops
  // before its first request, so nothing reaches the network.
  it('exits non-zero when the helper fails, from any working directory', () => {
    const root = repo({ 'dist/index.html': undefined, 'dist/_headers': undefined })
    mkdirSync(join(root, 'scripts'))
    for (const name of ['deploy.sh', 'deploy-pages.mjs', 'pages-headers.mjs'])
      writeFileSync(join(root, 'scripts', name), readFileSync(join('scripts', name)))
    const result = spawnSync('bash', [join(root, 'scripts', 'deploy.sh')], {
      cwd: tmpdir(),
      env: { DEPLOY_TOKEN: TOKEN, PATH: process.env.PATH },
      encoding: 'utf8',
    })
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('deploy-pages: dist/index.html is missing')
    expect(result.stderr + result.stdout).not.toContain(TOKEN)
  })

  it('exits non-zero without DEPLOY_TOKEN, before the helper starts', () => {
    const result = spawnSync('bash', ['scripts/deploy.sh'], { env: { PATH: process.env.PATH }, encoding: 'utf8' })
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('DEPLOY_TOKEN is set only in the production environment')
    expect(result.stderr).not.toContain('deploy-pages:')
  })
})
