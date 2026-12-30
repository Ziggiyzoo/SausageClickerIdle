import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it, vi } from 'vitest'
// @ts-expect-error plain .mjs script with no type declarations
import { BRANCH, deploy, LIVE, PROJECT, WRANGLER } from '../../scripts/deploy-pages.mjs'
// @ts-expect-error plain .mjs script with no type declarations
import { redactor, runChild, runRedacted } from '../../scripts/deploy-pages.mjs'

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

type Reply = { status?: number; body?: unknown; headers?: Record<string, string> } | Error
type Call = { method: string; url: string; auth: string | null; body: unknown; signal: boolean }
const json = (result: unknown, status = 200) => ({ status, body: { success: status < 400, errors: [], result } })
const cfError = (status: number, code: number, message: string) => ({
  status,
  body: { success: false, errors: [{ code, message }], result: null },
})
const liveHeaders = {
  'content-security-policy': "default-src 'self'; object-src 'none'",
  'x-content-type-options': 'nosniff',
}
const API = 'https://api.cloudflare.com/client/v4'
const routes = {
  accounts: `GET ${API}/accounts?per_page=50`,
  project: `GET ${API}/accounts/${ACCOUNT.id}/pages/projects/${PROJECT}`,
  create: `POST ${API}/accounts/${ACCOUNT.id}/pages/projects`,
  live: `GET https://${SUBDOMAIN}/`,
}
const okRoutes = (): Record<string, Reply | Reply[]> => ({
  [routes.accounts]: json([ACCOUNT]),
  [routes.project]: json({ name: PROJECT, subdomain: SUBDOMAIN, production_branch: BRANCH }),
  [routes.live]: { body: PAGE, headers: liveHeaders },
})

// One reply per route, or a list used in turn (the last one repeats).
const fakeFetch = (table: Record<string, Reply | Reply[]>) => {
  const calls: Call[] = []
  const seen: Record<string, number> = {}
  const fetch = async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET'
    const key = `${method} ${url}`
    const auth = new Headers(init.headers).get('authorization')
    calls.push({
      method,
      url,
      auth,
      body: init.body === undefined ? undefined : JSON.parse(String(init.body)),
      signal: init.signal instanceof AbortSignal,
    })
    const entry = table[key]
    if (entry === undefined) throw new Error(`unexpected request ${key}`)
    const list = Array.isArray(entry) ? entry : [entry]
    const reply = list[Math.min(seen[key] ?? 0, list.length - 1)]!
    seen[key] = (seen[key] ?? 0) + 1
    if (reply instanceof Error) throw reply
    if (reply.body instanceof Error) {
      const failure = reply.body
      const stream = new ReadableStream({ pull: (controller) => controller.error(failure) })
      return new Response(stream, { status: reply.status ?? 200, headers: reply.headers })
    }
    const body = typeof reply.body === 'string' ? reply.body : JSON.stringify(reply.body ?? {})
    return new Response(body, { status: reply.status ?? 200, headers: reply.headers })
  }
  return { fetch, calls }
}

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

describe('scripts/deploy-pages.mjs', () => {
  it('creates the project on the first deploy, then deploys dist/ and checks the live site', async () => {
    const table = {
      ...okRoutes(),
      [routes.project]: cfError(404, 8000007, 'Project not found.'),
      [routes.create]: json({ name: PROJECT, subdomain: SUBDOMAIN, production_branch: BRANCH }),
    }
    const r = await go({ table })
    expect(r.code).toBe(0)
    expect(r.calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      routes.accounts,
      routes.project,
      routes.create,
      routes.live,
    ])
    expect(r.calls.slice(0, 3).every((c) => c.auth === `Bearer ${TOKEN}`)).toBe(true)
    // The live site is fetched without the token.
    expect(r.calls[3]!.auth).toBeNull()
    expect(r.calls[2]!.body).toEqual({ name: PROJECT, production_branch: 'main' })
    expect(r.runs.map((x) => [x.command, ...x.args])).toEqual([
      ['npm', 'ci', '--prefix', 'deploy', '--ignore-scripts', '--no-audit', '--no-fund'],
      [process.execPath, WRANGLER, 'pages', 'deploy', 'dist', '--project-name', PROJECT, '--branch', 'main'],
    ])
    expect(r.calls.every((c) => c.signal)).toBe(true)
    expect(r.out).toContain(`https://${SUBDOMAIN}`)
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
  })

  it('accepts a header the host sends twice when both copies are ours', async () => {
    const headers = { ...liveHeaders, 'x-content-type-options': 'nosniff, nosniff' }
    const r = await go({ table: { ...okRoutes(), [routes.live]: { body: PAGE, headers } } })
    expect(r.code).toBe(0)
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
