import { createReadStream, statSync } from 'node:fs'
import { createServer } from 'node:http'
import type { Server } from 'node:http'
import { extname, join, normalize, sep } from 'node:path'
import { gzipSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'

// A static server for the production build, for `npm run perf` only. `vite preview` sends nothing compressed, and the host
// does, so a throttled run against it would count the bytes of an uncompressed bundle. This sends gzip, which is what the
// gzip bundle limit measures (a host that sends brotli sends less). Reachable: the folder it is given and nothing else.
const TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
}
const COMPRESSIBLE = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg', '.txt'])

export const createStaticServer = (root: string): Server => {
  const base = normalize(root.endsWith(sep) ? root : root + sep)
  const zipped = new Map<string, Buffer>()
  return createServer((request, response) => {
    const fail = (status: number) => {
      response.writeHead(status, { 'content-type': 'text/plain' })
      response.end(String(status))
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') return fail(405)
    let path: string
    try {
      path = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname)
    } catch {
      return fail(400)
    }
    if (path.includes('\0')) return fail(400)
    const file = normalize(join(base, path === '/' ? 'index.html' : path))
    // After normalising, a path that climbed out of the folder no longer starts with it.
    if (!file.startsWith(base)) return fail(403)
    let info
    try {
      info = statSync(file)
    } catch {
      return fail(404)
    }
    if (!info.isFile()) return fail(404)
    const ext = extname(file)
    const headers: Record<string, string | number> = {
      'content-type': TYPES[ext] ?? 'application/octet-stream',
      // The run must see a cold cache every time; the browser context is new, and this keeps a proxy out of it.
      'cache-control': 'no-store',
    }
    const wantsGzip = COMPRESSIBLE.has(ext) && /\bgzip\b/.test(String(request.headers['accept-encoding'] ?? ''))
    if (wantsGzip) {
      let body = zipped.get(file)
      if (body === undefined) {
        body = gzipSync(readFileSync(file), { level: 9 })
        zipped.set(file, body)
      }
      response.writeHead(200, {
        ...headers,
        'content-encoding': 'gzip',
        vary: 'accept-encoding',
        'content-length': body.length,
      })
      response.end(request.method === 'HEAD' ? undefined : body)
      return
    }
    response.writeHead(200, { ...headers, 'content-length': info.size })
    if (request.method === 'HEAD') response.end()
    else createReadStream(file).pipe(response)
  })
}

// `node tests/perf/serve.ts <folder> <port>`: what playwright.perf.config.ts starts.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [folder, port] = process.argv.slice(2)
  if (folder === undefined || port === undefined) throw new Error('usage: node tests/perf/serve.ts <folder> <port>')
  createStaticServer(folder).listen(Number(port), '127.0.0.1')
}
