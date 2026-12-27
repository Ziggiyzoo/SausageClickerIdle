import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import type { IncomingHttpHeaders, Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createStaticServer } from './serve.ts'

// The perf run serves the production build the way the host does: compressed. Only that folder may be reachable.
let root: string
let secretDir: string
let server: Server
let base: string

beforeAll(async () => {
  secretDir = mkdtempSync(join(tmpdir(), 'perf-serve-'))
  root = join(secretDir, 'site')
  mkdirSync(join(root, 'assets'), { recursive: true })
  writeFileSync(join(root, 'index.html'), '<html>home</html>')
  writeFileSync(join(root, 'assets', 'app.js'), `console.log("${'x'.repeat(2000)}")`)
  writeFileSync(join(root, 'assets', 'app.css'), 'body{margin:0}')
  writeFileSync(join(secretDir, 'secret.txt'), 'outside the folder')
  // A link inside the folder to a file outside it: the path is inside, the file is not.
  symlinkSync(join(secretDir, 'secret.txt'), join(root, 'linked.txt'))
  server = createStaticServer(root)
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
afterAll(async () => {
  await new Promise<void>((done) => server.close(() => done()))
  rmSync(secretDir, { recursive: true, force: true })
})

const get = async (path: string, headers: Record<string, string> = {}) => {
  const response = await fetch(base + path, { headers: { 'accept-encoding': 'identity', ...headers } })
  return { response, body: Buffer.from(await response.arrayBuffer()) }
}

// Node's `fetch` tidies `..` out of a path before it is sent, so a request that must reach the server as written goes through
// `http.request`, which sends the path as given.
const raw = (path: string, headers: Record<string, string> = {}) =>
  new Promise<{ status: number; headers: IncomingHttpHeaders; body: Buffer }>((resolve, reject) => {
    const { port } = new URL(base)
    request({ host: '127.0.0.1', port: Number(port), path, headers }, (res) => {
      const chunks: Buffer[] = []
      res.on('data', (c: Buffer) => chunks.push(c))
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks) }))
    })
      .on('error', reject)
      .end()
  })

describe('createStaticServer', () => {
  it('serves the index at the root', async () => {
    const { response, body } = await get('/')
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toMatch(/text\/html/)
    expect(body.toString()).toBe('<html>home</html>')
  })

  it('compresses scripts with gzip when the client accepts it (the bytes on the wire)', async () => {
    const { headers, body } = await raw('/assets/app.js', { 'accept-encoding': 'gzip' })
    expect(headers['content-encoding']).toBe('gzip')
    expect(gunzipSync(body).toString()).toContain('console.log')
    expect(body.length).toBeLessThan(200)
  })

  it('sends no-store, so the run sees a cold cache every time', async () => {
    expect((await get('/')).response.headers.get('cache-control')).toBe('no-store')
    expect((await raw('/assets/app.js', { 'accept-encoding': 'gzip' })).headers['cache-control']).toBe('no-store')
  })

  it('refuses a symlink that leads out of the folder', async () => {
    const { response, body } = await get('/linked.txt')
    expect(response.status).toBe(403)
    expect(body.toString()).not.toContain('outside the folder')
  })

  it('serves css with its type', async () => {
    expect((await get('/assets/app.css')).response.headers.get('content-type')).toMatch(/text\/css/)
  })

  it('answers 404 for a file that is not there', async () => {
    expect((await get('/assets/missing.js')).response.status).toBe(404)
  })

  it.each([
    '/../secret.txt',
    '/%2e%2e/secret.txt',
    '/assets/../../secret.txt',
    '/assets/%2e%2e/%2e%2e/secret.txt',
    '/..%2fsecret.txt',
    '/assets%2f..%2f..%2fsecret.txt',
    '/..%5csecret.txt',
  ])('refuses %s, which would leave the folder', async (path) => {
    const { status, body } = await raw(path)
    expect(status).not.toBe(200)
    expect(body.toString()).not.toContain('outside the folder')
  })

  it('refuses a path with a NUL byte', async () => {
    expect((await get('/index.html%00.js')).response.status).not.toBe(200)
  })

  it('answers 405 for anything but GET and HEAD', async () => {
    const response = await fetch(base + '/', { method: 'POST' })
    expect(response.status).toBe(405)
  })

  it('does not list a directory', async () => {
    expect((await get('/assets/')).response.status).toBe(404)
  })
})
