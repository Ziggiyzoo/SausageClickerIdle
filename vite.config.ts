import preact from '@preact/preset-vite'
import { defineConfig } from 'vite'

// __DEBUG__ is true only for the modes listed here, so the debug panel and the runtime hooks are
// dead code in every other build and are dropped (architecture 10). Release builds use
// `production`. An allow-list, so a new or misspelt mode fails safe. scripts/check-release-bundle.mjs
// proves it.
const DEBUG_MODES = ['development', 'e2e', 'test']
export default defineConfig(({ mode }) => ({
  plugins: [preact()],
  define: { __DEBUG__: JSON.stringify(DEBUG_MODES.includes(mode)) },
}))
