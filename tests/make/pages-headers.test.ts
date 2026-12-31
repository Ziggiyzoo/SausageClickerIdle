import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
// @ts-expect-error plain .mjs script with no type declarations
import { parseHeaders, previewHeaders } from '../../scripts/pages-headers.mjs'
import viteConfig from '../../vite.config.ts'

// The hosted build's headers live in one file, public/_headers, which Cloudflare Pages applies and `vite preview` mirrors, so
// the browser tests run under the CSP players get (architecture 15, V3).
const SHIPPED = readFileSync('public/_headers', 'utf8')

describe('scripts/pages-headers.mjs', () => {
  it('reads the one /* rule, skipping comments and blank lines, with CRLF line ends', () => {
    const text =
      '# a comment\r\n\r\n/*\r\n  X-Content-Type-Options: nosniff\r\n  # inside\r\n  Referrer-Policy: same-origin  \r\n'
    expect(parseHeaders(text)).toEqual([
      {
        path: '/*',
        headers: [
          ['X-Content-Type-Options', 'nosniff'],
          ['Referrer-Policy', 'same-origin'],
        ],
      },
    ])
    const wildcard = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin' }
    expect(previewHeaders(text)).toEqual({ wildcard, root: {}, page: wildcard })
  })

  // Cloudflare measures a line after it trims it and skips comments, and reads a header at the start of a line too.
  it('reads lines as Cloudflare does: a long comment, an indented rule, a header not indented', () => {
    expect(
      previewHeaders(`# ${'x'.repeat(2100)}\n/*\n  A: 1\n${' '.repeat(10)}  B: ${'y'.repeat(1990)}\n`).wildcard,
    ).toEqual({
      A: '1',
      B: 'y'.repeat(1990),
    })
    expect(previewHeaders('  /*\nA: 1\n').wildcard).toEqual({ A: '1' })
  })

  it('provides the wildcard, root and merged header sets regardless of rule order', () => {
    const rules = previewHeaders('/\n  Cache-Control: no-transform\n/*\n  X-Content-Type-Options: nosniff\n')
    expect(rules.wildcard).toEqual({ 'X-Content-Type-Options': 'nosniff' })
    expect(rules.root).toEqual({ 'Cache-Control': 'no-transform' })
    expect(rules.page).toEqual({ 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-transform' })
  })

  it.each([
    ['a rule for another path', '/*\n  A: 1\n/index.html\n  B: 2\n', /\/index\.html/],
    ['a splat', '/*\n  A: 1\n/assets/*\n  B: 2\n', /\/assets\/\*/],
    ['a placeholder', '/*\n  A: 1\n/:name\n  B: 2\n', /\/:name/],
    ['an absolute URL rule', 'https://example.com/*\n  A: 1\n', /example\.com/],
    ['an indented absolute URL rule', '/*\n  A: 1\n  https://example.com/*\n  B: 2\n', /example\.com/],
    ['a header before any path', '  A: 1\n/*\n  B: 2\n', /line 1/],
    ['a line that is not Name: value', '/*\n  A 1\n', /line 2/],
    ['a detached wildcard header', '/*\n  ! X-Robots-Tag\n', /line 2/],
    ['a detached root header', '/*\n  A: 1\n/\n  ! X-Robots-Tag\n', /line 4/],
    ['a header with no value', '/*\n  A:\n', /line 2/],
    ['the same wildcard header twice, in any case', '/*\n  A: 1\n  a: 2\n', /twice/],
    ['the same root header twice, in any case', '/*\n  B: 1\n/\n  A: 1\n  a: 2\n', /twice/],
    [
      'the same header in both rules, in any case',
      '/*\n  Cache-Control: no-cache\n/\n  CACHE-CONTROL: no-transform\n',
      /both rules.*Cloudflare.*join/i,
    ],
    ['two wildcard rules', '/*\n  A: 1\n/*\n  B: 2\n', /exactly one \/\* rule/],
    ['two root rules', '/*\n  A: 1\n/\n  B: 2\n/\n  C: 3\n', /at most one \/ rule/],
    ['an empty root rule', '/*\n  A: 1\n/\n', /\/ rule.*at least one header/],
    ['a root rule without a wildcard rule', '/\n  A: 1\n', /exactly one \/\* rule/],
    ['a line over the 2,000 characters Cloudflare reads', `/*\n  A: ${'x'.repeat(2000)}\n`, /2,000/],
    ['no rule', '# nothing\n', /one \/\* rule/],
    ['a /* rule with no headers', '/*\n', /one \/\* rule/],
  ])('refuses %s, which the preview could not mirror', (_name, text, message) => {
    expect(() => previewHeaders(text)).toThrow(message)
  })
})

describe('public/_headers in the preview server', () => {
  it('holds the CSP, so the mirror carries one', () => {
    expect(previewHeaders(SHIPPED).wildcard['Content-Security-Policy']).toMatch(/default-src 'self'/)
  })

  it('declares the full Cache-Control policy for the preview page', () => {
    const { wildcard, root, page } = previewHeaders(SHIPPED)
    const cache = { 'Cache-Control': 'public, max-age=0, must-revalidate, no-transform' }
    expect(Object.keys(wildcard).map((name) => name.toLowerCase())).not.toContain('cache-control')
    expect(root).toEqual(cache)
    expect(page).toEqual({ ...wildcard, ...cache })
  })

  // playwright.config.ts runs `vite preview` on the e2e build; `npm run preview` serves a release build in mode production.
  it.each(['e2e', 'production'])('installs the preview header middleware in mode %s', (mode) => {
    const config =
      typeof viteConfig === 'function' ? viteConfig({ mode, command: 'serve', isPreview: true }) : viteConfig
    expect(config.plugins).toContainEqual(
      expect.objectContaining({ name: 'pages-preview-headers', configurePreviewServer: expect.any(Function) }),
    )
  })

  // Vite's HTML sender sets `Cache-Control: no-cache` on `/` after the preview middleware has run, so the middleware must win
  // against that later write; the wildcard headers go to every path and the root rule's headers to `/` alone.
  describe('the preview middleware', () => {
    const wildcard = previewHeaders(SHIPPED).wildcard as Record<string, string>
    const rootCache = previewHeaders(SHIPPED).root['Cache-Control'] as string

    const serve = (url: string, laterCacheControl: string) => {
      const config =
        typeof viteConfig === 'function' ? viteConfig({ mode: 'e2e', command: 'serve', isPreview: true }) : viteConfig
      const plugin = (config.plugins as { name?: string; configurePreviewServer?: (server: unknown) => void }[]).find(
        (candidate) => candidate.name === 'pages-preview-headers',
      )
      const stack: ((req: unknown, res: unknown, next: () => void) => void)[] = []
      plugin!.configurePreviewServer!({ middlewares: { use: (fn: (typeof stack)[number]) => stack.push(fn) } })
      const sent: Record<string, string> = {}
      const res = {
        setHeader(name: string, value: string) {
          sent[name.toLowerCase()] = value
        },
      }
      let nexted = false
      stack[0]!({ url }, res, () => {
        nexted = true
      })
      res.setHeader('Cache-Control', laterCacheControl)
      return { sent, nexted }
    }
    const lowered = Object.fromEntries(Object.entries(wildcard).map(([name, value]) => [name.toLowerCase(), value]))

    it.each(['/', '/?q=1'])(
      "sends the merged headers for %s and keeps the root Cache-Control over Vite's later one",
      (url) => {
        const { sent, nexted } = serve(url, 'no-cache')
        expect(nexted).toBe(true)
        expect(sent).toEqual({ ...lowered, 'cache-control': rootCache })
      },
    )

    it('sends only the wildcard headers for an asset and leaves its own Cache-Control alone', () => {
      const { sent, nexted } = serve('/assets/x.js', 'public,max-age=31536000,immutable')
      expect(nexted).toBe(true)
      expect(sent).toEqual({ ...lowered, 'cache-control': 'public,max-age=31536000,immutable' })
    })
  })

  describe('a malformed _headers file', () => {
    afterEach(() => {
      vi.doUnmock('node:fs')
      vi.resetModules()
    })

    // The mirror's validation must run when the config loads, so `vite build` fails on a bad file instead of only the preview.
    it('fails when vite.config.ts loads, not only when the preview starts', async () => {
      vi.resetModules()
      vi.doMock('node:fs', async (importOriginal) => {
        const actual = await importOriginal<typeof import('node:fs')>()
        const readFileSync = ((path: unknown, ...rest: unknown[]) =>
          String(path).endsWith('public/_headers')
            ? '/*\n  A: 1\n/assets/*\n  B: 2\n'
            : (actual.readFileSync as (...args: unknown[]) => unknown)(path, ...rest)) as typeof actual.readFileSync
        return { ...actual, default: { ...actual, readFileSync }, readFileSync }
      })
      await expect(import('../../vite.config.ts')).rejects.toThrow(/\/assets\/\*/)
    })
  })

  // A CSP in the dev server would block Vite's injected client; the dev server is not what players get.
  it('leaves the dev server without the headers', () => {
    const config = typeof viteConfig === 'function' ? viteConfig({ mode: 'development', command: 'serve' }) : viteConfig
    expect((config as { server?: { headers?: unknown } }).server?.headers).toBeUndefined()
  })
})
