// Serves dist/ and checks the built page and its entry script load. Playwright covers
// behaviour; this catches a build that emitted nothing usable.
import { createServer } from 'node:http'
import { readFile, readdir, stat } from 'node:fs/promises'
import { extname, join, normalize, sep } from 'node:path'

const dist = join(process.cwd(), 'dist')
const PROBE = '__sausageProbe'
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }

const server = createServer(async (req, res) => {
  const path = normalize(new URL(req.url ?? '/', 'http://x').pathname)
  const file = join(dist, path === '/' ? 'index.html' : path)
  if (file !== dist && !file.startsWith(dist + sep)) return void res.writeHead(403).end()
  try {
    const body = await readFile(file)
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(body)
  } catch {
    res.writeHead(404).end()
  }
})

async function get(base, path) {
  const res = await fetch(new URL(path, base), { signal: AbortSignal.timeout(5000) })
  return { status: res.status, text: await res.text() }
}

async function main() {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${server.address().port}/`
  try {
    const page = await get(base, '/')
    if (page.status !== 200) throw new Error(`index.html returned ${page.status}`)
    const tag = /<script\b[^>]*\btype="module"[^>]*>/.exec(page.text)?.[0]
    const entry = tag && /\bsrc="([^"]+)"/.exec(tag)?.[1]
    if (!entry) throw new Error('index.html has no module entry script')
    const script = await get(base, entry)
    if (script.status !== 200) throw new Error(`entry script ${entry} returned ${script.status}`)
    if (!script.text.trim()) throw new Error(`entry script ${entry} is empty`)
    // The e2e build adds a state probe to window (src/app/main.ts); it must never ship.
    for (const name of await readdir(dist, { recursive: true })) {
      if (!/\.(js|mjs|html)$/.test(name)) continue
      if ((await stat(join(dist, name))).isDirectory()) continue
      if ((await readFile(join(dist, name), 'utf8')).includes(PROBE))
        throw new Error(`${name} contains ${PROBE}; the e2e probe leaked into the production build`)
    }
    console.log(`smoke: ok (${entry})`)
  } finally {
    server.close()
  }
}

main().catch((err) => {
  console.error(`smoke: ${err.message}`)
  process.exit(1)
})
