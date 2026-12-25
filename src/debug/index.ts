import { h, render } from 'preact'
import type { DebugHooks, Store } from '../runtime/index.ts'
import { DebugPanel, DebugStrip } from './DebugPanel.tsx'
import type { DebugItem } from './DebugPanel.tsx'
import { MiniGameCheck } from './MiniGameCheck.tsx'
import type { MiniGameCheckDeps } from './MiniGameCheck.tsx'

// Dev builds only: app/main.ts imports this module behind __DEBUG__ (architecture 10). The strip
// goes above the app and the panel below it, both in normal flow so neither covers the game or a
// focused control (WCAG 2.4.12).
export function mountDebugPanel(deps: {
  hooks: DebugHooks
  store: Store
  items: readonly DebugItem[]
  bands: readonly string[]
  miniGame?: MiniGameCheckDeps
}): void {
  // A second mount (a hot reload re-running main) would stack a second panel with the same ids.
  if (document.querySelector('[data-sc-debug-mount]')) return
  const strip = document.createElement('div')
  const panel = document.createElement('div')
  panel.dataset.scDebugMount = ''
  document.body.prepend(strip)
  document.body.append(panel)
  render(h(DebugStrip, null), strip)
  render(h(DebugPanel, deps), panel)
  if (deps.miniGame !== undefined) {
    const check = document.createElement('div')
    document.body.append(check)
    render(h(MiniGameCheck, deps.miniGame), check)
  }
}
