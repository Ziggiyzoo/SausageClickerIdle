/// <reference types="vite/client" />
import { h, render } from 'preact'
import { createCore } from '../core/index.ts'
import { config } from '../data/index.ts'
import { createWebPlatform } from '../platform/index.ts'
import { createRuntime } from '../runtime/index.ts'
import { App } from '../ui/App.tsx'

const root = document.getElementById('app')
if (!root) throw new Error('index.html has no #app element')

// An invalid config is a boot failure, never a silent default (architecture 6.5). The runtime is
// not wired to the UI yet (Epic 10) and there is no save to load (Epic 7), so each load is a new game.
const runtime = createRuntime({
  core: createCore(config),
  platform: createWebPlatform(),
  seed: Date.now() >>> 0,
  reportError: (error) => console.error(error),
})
runtime.start()
// Without this a hot reload leaves the old runtime's frame loop and lifecycle listeners running.
import.meta.hot?.dispose(() => runtime.stop())

render(h(App, null), root)
