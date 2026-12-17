import preact from '@preact/preset-vite'
import { defineConfig } from 'vite'

// __DEBUG__ is false only in a production build, so the debug panel and the runtime hooks are
// dead code there and are dropped (architecture 10). scripts/check-release-bundle.mjs proves it.
export default defineConfig(({ mode }) => ({
  plugins: [preact()],
  define: { __DEBUG__: JSON.stringify(mode !== 'production') },
}))
