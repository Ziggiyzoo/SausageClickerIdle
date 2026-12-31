import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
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
    expect(previewHeaders(text)).toEqual({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin' })
  })

  // Cloudflare measures a line after it trims it and skips comments, and reads a header at the start of a line too.
  it('reads lines as Cloudflare does: a long comment, an indented rule, a header not indented', () => {
    expect(previewHeaders(`# ${'x'.repeat(2100)}\n/*\n  A: 1\n${' '.repeat(10)}  B: ${'y'.repeat(1990)}\n`)).toEqual({
      A: '1',
      B: 'y'.repeat(1990),
    })
    expect(previewHeaders('  /*\nA: 1\n')).toEqual({ A: '1' })
  })

  it.each([
    ['a rule for another path', '/*\n  A: 1\n/assets/*\n  B: 2\n', /\/assets\/\*/],
    ['an absolute URL rule', 'https://example.com/*\n  A: 1\n', /example\.com/],
    ['an indented absolute URL rule', '/*\n  A: 1\n  https://example.com/*\n  B: 2\n', /example\.com/],
    ['a header before any path', '  A: 1\n/*\n  B: 2\n', /line 1/],
    ['a line that is not Name: value', '/*\n  A 1\n', /line 2/],
    ['a detached header', '/*\n  ! X-Robots-Tag\n', /line 2/],
    ['a header with no value', '/*\n  A:\n', /line 2/],
    ['the same header twice, in any case', '/*\n  A: 1\n  a: 2\n', /twice/],
    ['a line over the 2,000 characters Cloudflare reads', `/*\n  A: ${'x'.repeat(2000)}\n`, /2,000/],
    ['no rule', '# nothing\n', /one \/\* rule/],
    ['a /* rule with no headers', '/*\n', /one \/\* rule/],
  ])('refuses %s, which the preview could not mirror', (_name, text, message) => {
    expect(() => previewHeaders(text)).toThrow(message)
  })
})

describe('public/_headers in the preview server', () => {
  it('holds the CSP, so the mirror carries one', () => {
    expect(previewHeaders(SHIPPED)['Content-Security-Policy']).toMatch(/default-src 'self'/)
  })

  it('declares the full Cache-Control policy for the preview', () => {
    expect(previewHeaders(SHIPPED)['Cache-Control']).toBe('public, max-age=0, must-revalidate, no-transform')
  })

  // playwright.config.ts runs `vite preview` on the e2e build; `npm run preview` serves a release build in mode production.
  it.each(['e2e', 'production'])('is what vite preview sends in mode %s', (mode) => {
    const config =
      typeof viteConfig === 'function' ? viteConfig({ mode, command: 'serve', isPreview: true }) : viteConfig
    expect(config).toMatchObject({ preview: { headers: previewHeaders(SHIPPED) } })
  })

  // A CSP in the dev server would block Vite's injected client; the dev server is not what players get.
  it('leaves the dev server without the headers', () => {
    const config = typeof viteConfig === 'function' ? viteConfig({ mode: 'development', command: 'serve' }) : viteConfig
    expect((config as { server?: { headers?: unknown } }).server?.headers).toBeUndefined()
  })
})
