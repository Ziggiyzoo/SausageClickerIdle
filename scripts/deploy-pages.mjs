// Deploys dist/ to Cloudflare Pages. scripts/deploy.sh runs it from deploy.yaml, inside the production environment after the
// owner approves, and deploy.yaml passes only DEPLOY_TOKEN: the account is the one the token is scoped to, and the project is
// created on the first deploy. Once both live addresses serve the build, every other deployment is deleted, because each
// keeps a public <hash>.pages.dev address that the log printed. docs/deploy.md has the owner's setup and the rollback.
//
// The repository is public, so its Actions logs are too. Wrangler's API errors print /accounts/<id>/... paths, and a default
// account name holds the owner's email address, so every line this script or wrangler writes goes through a redactor that
// removes the token, the account ID, the account name and anything shaped like an email (security.md; ASVS 5.0.0 13.3.1).
import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { previewHeaders } from './pages-headers.mjs'

export const PROJECT = 'sausage-clicker-idle'
export const BRANCH = 'main'
export const WRANGLER = 'deploy/node_modules/wrangler/bin/wrangler.js'
// The address friends are given. It is a constant, not read from the project's domain list, so a change of address is
// reviewed. Its zone's settings apply to the game; docs/deploy.md lists the ones that must stay off.
export const DOMAIN = 'sausage-clicker.ziggiyzoo.uk'
// Pages usually serves a new deployment within seconds; 25 tries 5 s apart (about 2 minutes when the site answers) cover a
// slow edge without hiding a failed one. Each address gets 10 s per try for both requests, so the check ends in about
// 10.5 minutes at worst (two addresses and a gap per try), inside deploy.yaml's 20-minute job limit.
export const LIVE = { tries: 25, gapMs: 5_000, timeoutMs: 10_000 }
// The deployment list's page size and order are undocumented, so every page is read before anything is deleted. A list
// longer than this is not what this project should hold, and deleting from a part of it is not worth the risk.
export const MAX_PAGES = 50
const API = 'https://api.cloudflare.com/client/v4'
const TIMEOUT_MS = 30_000
const ACCOUNT_ID = /^[0-9a-f]{32}$/
const DEPLOYMENT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
export const SUBDOMAIN = /^[a-z0-9-]+\.pages\.dev$/
// What Cloudflare adds to a page: the zone's JavaScript Detections, Rocket Loader and Email Obfuscation use /cdn-cgi/.
// The Web Analytics beacon can also come from the project's own setting on pages.dev.
const ZONE_SCRIPT = /\/cdn-cgi\/|cloudflareinsights\.com/
// Unicode letters and digits too, so an internationalized domain (player@münchen.de) is caught as well as its punycode form.
// The top-level label must start with a letter, so a version such as wrangler@4.177.0 is left alone.
const EMAIL = /[^\s@<>"'()]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.\p{L}[\p{L}\p{N}-]+/gu
export const PROJECT_NOT_FOUND = 8000007

/** Replaces each secret, longest first so one inside another goes whole, then anything shaped like an email address. */
export function redactor(secrets) {
  // A one- or two-character secret would blank out ordinary words; no real token, ID or account name is that short.
  const list = [...new Set(secrets.filter((s) => typeof s === 'string' && s.length >= 3))].sort(
    (a, b) => b.length - a.length,
  )
  return (text) => {
    let out = String(text)
    for (const secret of list) out = out.split(secret).join('[redacted]')
    return out.replace(EMAIL, '[redacted email]')
  }
}

/**
 * Runs a command with its output redacted. Output is held until a line ends, because a secret can straddle two chunks.
 * Resolves to the exit status, or 1 when the command cannot start or is killed by a signal.
 */
export function runRedacted(command, args, { env, cwd, redact, stdout, stderr }) {
  return new Promise((resolve) => {
    let settled = false
    const settle = (code) => {
      if (settled) return
      settled = true
      flushOut()
      flushErr()
      resolve(code)
    }
    const child = spawn(command, args, { env, cwd, stdio: ['ignore', 'pipe', 'pipe'] })
    const pipe = (stream, write) => {
      let pending = ''
      stream.setEncoding('utf8')
      stream.on('data', (chunk) => {
        pending += chunk
        const end = pending.lastIndexOf('\n')
        if (end === -1) return
        write(redact(pending.slice(0, end + 1)))
        pending = pending.slice(end + 1)
      })
      return () => {
        if (pending !== '') write(redact(pending))
        pending = ''
      }
    }
    const flushOut = pipe(child.stdout, stdout)
    const flushErr = pipe(child.stderr, stderr)
    // A command that cannot start emits 'error' and then 'close' with a negative code.
    child.on('error', (e) => stderr(redact(`${command} could not start: ${e.message}\n`)))
    child.on('close', (code) => settle(typeof code === 'number' && code >= 0 ? code : 1))
  })
}

/** The run adapter deploy() gets in production: the child's output, redacted, goes to this process's stdout and stderr. */
export const runChild = (command, args, { env, cwd, redact }) =>
  runRedacted(command, args, {
    env,
    cwd,
    redact,
    stdout: (text) => process.stdout.write(text),
    stderr: (text) => process.stderr.write(text),
  })

// Redacted before it is cut short, so a secret that straddles the cut cannot leave a fragment behind.
export const describeFailure = (response, redact) => {
  const errors = Array.isArray(response.body?.errors) ? response.body.errors : []
  const detail = redact(errors.map((e) => `${e?.code}: ${e?.message}`).join('; '))
  return `HTTP ${response.status}${detail === '' ? '' : ` (${detail.slice(0, 300)})`}`
}
// Node's fetch reports every network failure as "fetch failed" and keeps the reason (ENOTFOUND, ECONNRESET) in its cause.
export const reason = (e) => {
  if (!(e instanceof Error)) return String(e)
  const cause = e.cause instanceof Error ? [e.cause.code, e.cause.message].filter(Boolean).join(' ') : ''
  return cause === '' ? e.message : `${e.message}: ${cause}`
}
export const succeeded = (response) => response.status < 400 && response.body?.success === true

// The steps below are shared with scripts/deploy-test.mjs. Each returns a problem for its caller to print, so both scripts
// print through their own redactor and prefix.

/** Everything about dist/ is checked before the first request, so a bad build never reaches the API. */
export function readDist(root) {
  const indexPath = join(root, 'dist', 'index.html')
  if (!existsSync(indexPath)) return { problem: 'dist/index.html is missing; run npm run build first.' }
  const page = readFileSync(indexPath, 'utf8')
  const shippedPath = join(root, 'public', '_headers')
  const builtPath = join(root, 'dist', '_headers')
  if (!existsSync(builtPath) || !existsSync(shippedPath) || !readFileSync(builtPath).equals(readFileSync(shippedPath)))
    return { problem: 'dist/_headers is missing or differs from public/_headers; rebuild before deploying.' }
  const { wildcard, page: pageHeaders } = previewHeaders(readFileSync(shippedPath, 'utf8'))
  if (!Object.keys(wildcard).some((name) => name.toLowerCase() === 'content-security-policy'))
    return { problem: 'public/_headers has no Content-Security-Policy.' }
  return { page, headers: pageHeaders }
}

/** Returns call(label, path, init), which resolves to { response } or { problem } and never throws. */
export function cloudflare({ fetch, token }) {
  const api = async (path, init = {}) => {
    const response = await fetch(`${API}${path}`, {
      ...init,
      headers: {
        authorization: `Bearer ${token}`,
        ...(init.body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    let body
    try {
      body = await response.json()
    } catch {
      body = undefined
    }
    return { status: response.status, body }
  }
  // Labels, not paths: a path would carry the account ID.
  return async (label, path, init) => {
    try {
      return { response: await api(path, init) }
    } catch (e) {
      return { problem: `could not ${label}: ${reason(e)}` }
    }
  }
}

/**
 * The one account the token is scoped to. Its name and ID are added to secrets before anything else can print them.
 * secret names the variable that holds the token, for the messages.
 */
export async function findAccount({ call, secret, secrets, redact }) {
  const listed = await call('list accounts', '/accounts?per_page=50')
  if (listed.problem !== undefined) return { problem: listed.problem }
  if (!succeeded(listed.response))
    return { problem: `could not list accounts: ${describeFailure(listed.response, redact)}` }
  const accounts = listed.response.body.result
  const count = Array.isArray(accounts) ? accounts.length : 0
  const total = listed.response.body.result_info?.total_count ?? count
  if (count !== 1 || total !== 1)
    return {
      problem: `${secret} must see exactly one account and it sees ${Math.max(count, total)}; scope it as docs/deploy.md says.`,
    }
  const { id, name } = accounts[0] ?? {}
  if (typeof name === 'string') secrets.push(name)
  if (typeof id !== 'string' || !ACCOUNT_ID.test(id))
    return { problem: 'the account ID Cloudflare returned is not 32 hex digits.' }
  secrets.push(id)
  return { id }
}

/**
 * Installs the pinned wrangler and deploys dist/ to the project's production branch. Resolves to { code } and, when the
 * code is not 0, a problem.
 */
export async function upload({ run, env, root, redact, secret, id, project }) {
  // Install scripts are off and the token is out of the environment, so no package's code runs while the secret is
  // reachable until wrangler itself starts.
  const token = env[secret]
  const base = { ...env }
  delete base[secret]
  const installed = await run('npm', ['ci', '--prefix', 'deploy', '--ignore-scripts', '--no-audit', '--no-fund'], {
    env: base,
    cwd: root,
    redact,
  })
  if (installed !== 0) return { code: 1, problem: 'installing wrangler from deploy/package-lock.json failed.' }
  const deployed = await run(
    process.execPath,
    [WRANGLER, 'pages', 'deploy', 'dist', '--project-name', project, '--branch', BRANCH],
    {
      env: { ...base, CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: id, WRANGLER_SEND_METRICS: 'false' },
      cwd: root,
      redact,
    },
  )
  if (deployed !== 0) return { code: deployed, problem: `wrangler pages deploy exited with ${deployed}.` }
  return { code: 0 }
}

/**
 * Each address must serve this build's index.html at / with the merged /* and / headers, and a compressed entry script.
 * Resolves to the addresses still failing, each with its last problem.
 */
export async function liveCheck({ fetch, addresses, page, headers, wait }) {
  const tag = /<script\b[^>]*\stype="module"[^>]*>/.exec(page)?.[0]
  const entry = tag && /\ssrc="(\/assets\/[\w-]+\.js)"/.exec(tag)?.[1]
  if (!entry) return new Map(addresses.map((address) => [address, 'dist/index.html has no local module entry script']))

  const check = async (address) => {
    const signal = AbortSignal.timeout(LIVE.timeoutMs)
    let response
    let body
    try {
      response = await fetch(`${address}/`, {
        headers: { 'cache-control': 'no-cache' },
        signal,
      })
      body = await response.text()
    } catch (e) {
      return `the request failed (${reason(e)})`
    }
    if (response.status !== 200) return `it answered HTTP ${response.status}`
    if (body !== page)
      return ZONE_SCRIPT.test(body)
        ? 'Cloudflare added a script to the page, which the CSP blocks; turn off the setting that adds it, Web Analytics on the project or a zone setting on the custom domain (docs/deploy.md)'
        : "it does not serve this build's index.html"
    for (const [header, value] of Object.entries(headers)) {
      const got = response.headers.get(header)
      if (got === null) return `${header} is missing`
      // The host may send another identical copy. Fetch joins copies with ", ", also used within Cache-Control.
      // Match whole copies so a merged Pages default fails, and the first HSTS and last Referrer-Policy both match.
      const joinedCopy = `${value}, `
      let offset = 0
      while (got.startsWith(joinedCopy, offset)) offset += joinedCopy.length
      if (got.slice(offset) !== value) return `${header} is not the value in public/_headers`
    }
    let asset
    try {
      asset = await fetch(`${address}${entry}`, {
        headers: { 'accept-encoding': 'br, gzip' },
        redirect: 'manual',
        signal,
      })
      await asset.body?.cancel()
    } catch (e) {
      return `the entry script request failed (${reason(e)}) (docs/deploy.md)`
    }
    if (asset.status !== 200) return `the entry script answered HTTP ${asset.status} (docs/deploy.md)`
    const encoding = asset.headers.get('content-encoding')
    if (encoding !== 'br' && encoding !== 'gzip')
      return 'the entry script is not compressed; check no-transform and the zone compression settings (docs/deploy.md)'
    return undefined
  }
  // An address that has passed stays passed: the deployment it serves does not go back.
  const pending = new Map(addresses.map((address) => [address, '']))
  for (let attempt = 1; attempt <= LIVE.tries && pending.size > 0; attempt++) {
    for (const address of pending.keys()) {
      const problem = await check(address)
      if (problem === undefined) pending.delete(address)
      else pending.set(address, problem)
    }
    if (pending.size > 0 && attempt < LIVE.tries) await wait(LIVE.gapMs)
  }
  return pending
}

/**
 * Deletes every deployment of the project except the live one. It runs only after both addresses serve this build, so
 * a failed deploy keeps the earlier builds. Nothing is deleted until the live deployment is known, is not the one that was
 * live before this run, and appears in the whole list.
 */
async function prune({ call, id, previous, redact, say, fail }) {
  const keep = (why) => fail(`the site is live, but ${why}; no deployment was deleted.`)
  const base = `/accounts/${id}/pages/projects/${PROJECT}`

  const read = await call('read the Pages project', base)
  if (read.problem !== undefined) return keep(read.problem)
  if (!succeeded(read.response))
    return keep(`could not read the Pages project: ${describeFailure(read.response, redact)}`)
  // canonical_deployment is the production deployment the project serves.
  const live = read.response.body.result?.canonical_deployment?.id
  if (typeof live !== 'string' || !DEPLOYMENT_ID.test(live))
    return keep('Cloudflare did not say which deployment is live')
  // Wrangler exits 0 when it cannot confirm its deployment went live, and a build whose index.html matches the last one
  // (a docs-only merge) passes the live check on the old deployment. Pruning then would delete the one this run made.
  if (live === previous) return keep('Cloudflare still names the deployment from before this run as live')

  const seen = new Set()
  for (let page = 1; ; page++) {
    if (page > MAX_PAGES) return keep(`the deployment list runs past ${MAX_PAGES} pages`)
    const listed = await call('list the deployments', `${base}/deployments?page=${page}`)
    if (listed.problem !== undefined) return keep(listed.problem)
    if (!succeeded(listed.response))
      return keep(`could not list the deployments: ${describeFailure(listed.response, redact)}`)
    const result = listed.response.body.result
    if (!Array.isArray(result)) return keep('the deployment list Cloudflare returned is not a list')
    let fresh = 0
    for (const deployment of result) {
      // Each ID goes into a DELETE path, so anything but a UUID is refused before any request.
      if (typeof deployment?.id !== 'string' || !DEPLOYMENT_ID.test(deployment.id))
        return keep('a deployment ID Cloudflare returned is not a UUID')
      if (!seen.has(deployment.id)) fresh++
      seen.add(deployment.id)
    }
    // Without a page count, a page that adds nothing is the end, which also stops a list that ignores the page number.
    const pages = listed.response.body.result_info?.total_pages
    if (Number.isInteger(pages) && pages > 0 ? page >= pages : fresh === 0) break
  }
  if (!seen.has(live)) return keep('the deployment list does not include the live deployment')

  const doomed = [...seen].filter((deployment) => deployment !== live)
  const failures = []
  // force: a preview deployment that still holds a branch alias is deleted too; its alias is one of the old addresses.
  for (const deployment of doomed) {
    const gone = await call('delete a deployment', `${base}/deployments/${deployment}?force=true`, { method: 'DELETE' })
    if (gone.problem !== undefined) failures.push(gone.problem)
    else if (!succeeded(gone.response))
      failures.push(`could not delete a deployment: ${describeFailure(gone.response, redact)}`)
  }
  if (failures.length > 0)
    return fail(
      `the site is live, but ${failures.length} of ${doomed.length} earlier deployments could not be deleted (${failures[0]}); re-run the job while it is the latest deploy run.`,
    )
  say(
    doomed.length === 0
      ? 'no earlier deployments to delete.'
      : `deleted ${doomed.length} earlier deployment${doomed.length === 1 ? '' : 's'}, so only the live one keeps an address.`,
  )
  return 0
}

/**
 * @param {{ env: Record<string, string | undefined>, root: string, fetch: typeof fetch,
 *   run: (command: string, args: string[], options: { env: Record<string, string | undefined>, cwd: string,
 *   redact: (text: string) => string }) => Promise<number>, log: (line: string) => void, error: (line: string) => void,
 *   wait: (ms: number) => Promise<void> }} io
 * @returns {Promise<number>} the exit status
 */
export async function deploy({ env, root, fetch, run, log, error, wait }) {
  const token = env.DEPLOY_TOKEN
  const secrets = [token]
  const redact = (text) => redactor(secrets)(text)
  const say = (line) => log(redact(`deploy-pages: ${line}`))
  const fail = (line) => {
    error(redact(`deploy-pages: ${line}`))
    return 1
  }
  try {
    if (token === undefined || token === '')
      return fail('DEPLOY_TOKEN is not set; it is set only in the production environment.')

    const dist = readDist(root)
    if (dist.problem !== undefined) return fail(dist.problem)
    const { page, headers } = dist

    const call = cloudflare({ fetch, token })
    const account = await findAccount({ call, secret: 'DEPLOY_TOKEN', secrets, redact })
    if (account.problem !== undefined) return fail(account.problem)
    const { id } = account

    const read = await call('read the Pages project', `/accounts/${id}/pages/projects/${PROJECT}`)
    if (read.problem !== undefined) return fail(read.problem)
    let project = read.response
    const errors = project.body?.errors
    const missing = project.status === 404 && Array.isArray(errors) && errors.some((e) => e?.code === PROJECT_NOT_FOUND)
    if (missing) {
      const created = await call('create the Pages project', `/accounts/${id}/pages/projects`, {
        method: 'POST',
        body: JSON.stringify({ name: PROJECT, production_branch: BRANCH }),
      })
      if (created.problem !== undefined) return fail(created.problem)
      project = created.response
      if (!succeeded(project)) return fail(`could not create the Pages project: ${describeFailure(project, redact)}`)
    } else if (!succeeded(project)) return fail(`could not read the Pages project: ${describeFailure(project, redact)}`)
    const { subdomain, production_branch: productionBranch, source, canonical_deployment } = project.body.result ?? {}
    const previous = canonical_deployment?.id
    // A Git-connected project is built by Cloudflare on every push, without the owner's approval or the release-bundle
    // check, and publishes a preview of every other branch. The API gives such a project a source with a type (github,
    // gitlab); a Direct Upload project has none.
    if (typeof source?.type === 'string')
      return fail(
        `the Pages project ${PROJECT} is connected to Git, so Cloudflare builds it without the approval; recreate it as a Direct Upload project (docs/deploy.md).`,
      )
    // Wrangler deploys --branch main; on a project whose production branch is something else that is only a preview.
    if (productionBranch !== BRANCH)
      return fail(
        `the Pages project ${PROJECT} has a production branch other than ${BRANCH}; change it in the dashboard.`,
      )
    if (typeof subdomain !== 'string' || !SUBDOMAIN.test(subdomain))
      return fail(`the Pages project ${PROJECT} has no pages.dev address this script recognizes.`)
    if (missing) say(`created the Pages project ${PROJECT} at https://${subdomain}.`)

    const uploaded = await upload({ run, env, root, redact, secret: 'DEPLOY_TOKEN', id, project: PROJECT })
    if (uploaded.problem !== undefined) {
      fail(uploaded.problem)
      return uploaded.code
    }

    // The custom domain is checked too because its zone can add script that pages.dev never shows.
    const addresses = [`https://${subdomain}`, `https://${DOMAIN}`]
    const pending = await liveCheck({ fetch, addresses, page, headers, wait })
    if (pending.size > 0) {
      for (const [address, problem] of pending)
        fail(`${address} is not live with this build after ${LIVE.tries} tries: ${problem}.`)
      return 1
    }
    say(`live at ${addresses.join(' and ')} with this build and the headers in public/_headers.`)
    return await prune({ call, id, previous, redact, say, fail })
  } catch (e) {
    return fail(`stopped: ${reason(e)}`)
  }
}

if (import.meta.main) {
  process.exitCode = await deploy({
    env: process.env,
    root: fileURLToPath(new URL('..', import.meta.url)),
    fetch: globalThis.fetch,
    run: runChild,
    log: (line) => console.log(line),
    error: (line) => console.error(line),
    wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  })
}
