/// <reference types="vite/client" />
import { h, render } from 'preact'
import { GRILL_MASTER_ID, createCore } from '../core/index.ts'
import { toNumber } from '../core/big/index.ts'
import { config } from '../data/index.ts'
import { createWebPlatform } from '../platform/index.ts'
import { App } from '../ui/App.tsx'
import type { AppProps } from '../ui/App.tsx'
import { bootGame } from './boot.ts'
import type { BootReady } from './boot.ts'
import { GAME_VERSION } from './version.ts'

const root = document.getElementById('app')
if (!root) throw new Error('index.html has no #app element')
const mountPoint = root

const show = (props: AppProps) => render(h(App, props), mountPoint)

function mount({ runtime, autosave, restoredFrom }: BootReady) {
  // Without this a hot reload leaves the old runtime's frame loop, timer and lifecycle listeners running.
  import.meta.hot?.dispose(() => {
    autosave.stop()
    runtime.stop()
  })

  // Test-only: Vite replaces MODE at build time, so the production bundle drops this branch
  // (scripts/smoke.mjs checks that). Read-only, and exposes numbers, not the runtime.
  if (import.meta.env.MODE === 'e2e') {
    Object.defineProperty(window, '__sausageProbe', {
      configurable: true,
      value: () => {
        const { state } = runtime.getSnapshot()
        return {
          time: state.time,
          revision: state.revision,
          attention: state.attention,
          debugUsed: state.debugUsed,
          grillMaster: state.grillMaster,
          cash: toNumber(state.cash),
        }
      },
    })
  }

  // The runtime is not wired to the rest of the UI yet (Epic 10); only the restore notice shows.
  const draw = (notice: BootReady['restoredFrom']) =>
    show({
      ...(notice === null ? {} : { notice: { ...notice, onDismiss: () => draw(null) } }),
    })
  draw(restoredFrom)

  // A release build has __DEBUG__ false, so this branch and the whole of src/debug are dropped.
  if (__DEBUG__ && runtime.debugHooks) {
    const hooks = runtime.debugHooks
    const items = [{ id: GRILL_MASTER_ID, name: 'Grill Master' }, ...config.items.map(({ id, name }) => ({ id, name }))]
    const bands = config.minigames[0]!.bands.map((b) => b.id)
    import('../debug/index.ts')
      .then(({ mountDebugPanel }) => mountDebugPanel({ hooks, store: runtime, items, bands }))
      .catch((error: unknown) => {
        console.error(error)
        // A dev who sees no panel would otherwise not know why.
        const banner = document.createElement('div')
        banner.setAttribute('role', 'alert')
        banner.textContent = 'DEBUG PANEL FAILED: see the console'
        banner.style.cssText = 'background:#000;color:#fff;padding:8px;font-weight:bold;text-align:center'
        document.body.prepend(banner)
      })
  }
}

// An invalid config is a boot failure, never a silent default (architecture 6.5). Boot failures are shown by Story 10.1;
// until then a failed boot is logged.
bootGame({
  core: createCore(config),
  platform: createWebPlatform(),
  gameVersion: GAME_VERSION,
  seed: Date.now() >>> 0,
  reportError: (error) => console.error(error),
})
  .then((result) => {
    if (result.status === 'ready') mount(result)
    else {
      const draw = (confirming: boolean): void =>
        show({
          failure: {
            failures: result.failures,
            confirming,
            onAskNewGame: () => draw(true),
            onCancel: () => draw(false),
            onNewGame: () => mount(result.startNewGame()),
          },
        })
      draw(false)
    }
  })
  .catch((error: unknown) => console.error(error))
