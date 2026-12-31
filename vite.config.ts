import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import preact from '@preact/preset-vite'
import { defineConfig } from 'vite'
import type { Plugin } from 'vite'
// @ts-expect-error plain .mjs script with no type declarations
import { previewHeaders } from './scripts/pages-headers.mjs'

// __DEBUG__ is true only for the modes listed here, so the debug panel and the runtime hooks are
// dead code in every other build and are dropped (architecture 10). Release builds use
// `production`. An allow-list, so a new or misspelt mode fails safe. scripts/check-release-bundle.mjs
// proves it.
const DEBUG_MODES = ['development', 'e2e', 'test']
// The hosted build's headers, so the Playwright runs (which use `vite preview`) meet the production CSP. The dev server is
// left without them: Vite's injected client would break under it, and players never see the dev server. Validated when the
// config loads, so a malformed file fails `vite build` as well as the preview.
const { wildcard, root } = previewHeaders(
  readFileSync(fileURLToPath(new URL('public/_headers', import.meta.url)), 'utf8'),
) as { wildcard: Record<string, string>; root: Record<string, string> }

const pagesPreviewHeaders = (): Plugin => ({
  name: 'pages-preview-headers',
  configurePreviewServer({ middlewares }) {
    const sharedHeaders = Object.entries(wildcard)
    const rootHeaders = new Map(Object.entries(root).map(([name, value]) => [name.toLowerCase(), value]))
    middlewares.use((req, res, next) => {
      if (req.url?.split('?', 1)[0] === '/') {
        // `preview.headers` is not used because Vite's HTML sender sets its own Cache-Control after middleware runs, so
        // the wrapper must override that later write for the root rule's headers.
        const setHeader = res.setHeader.bind(res)
        res.setHeader = (name, value) => setHeader(name, rootHeaders.get(name.toLowerCase()) ?? value)
        for (const [name, value] of rootHeaders) setHeader(name, value)
      }
      for (const [name, value] of sharedHeaders) res.setHeader(name, value)
      next()
    })
  },
})

export default defineConfig(({ mode }) => ({
  plugins: [preact(), pagesPreviewHeaders()],
  define: { __DEBUG__: JSON.stringify(DEBUG_MODES.includes(mode)) },
}))
