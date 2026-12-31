import { readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type {
  AdProvider,
  Clock,
  Entitlements,
  FrameScheduler,
  Lifecycle,
  Platform,
  RngFactory,
  SaveClaim,
  StorageAdapter,
  Timers,
} from './index.ts'

// Compile-time check: all nine ports and the bundle are nameable.
export type PortNames = [
  AdProvider,
  Clock,
  Entitlements,
  FrameScheduler,
  Lifecycle,
  Platform,
  RngFactory,
  SaveClaim,
  StorageAdapter,
  Timers,
]

describe('core/ports', () => {
  it('exports no runtime values from any module', async () => {
    const files = readdirSync(new URL('.', import.meta.url)).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
    expect(files).toContain('index.ts')
    for (const file of files) {
      const mod = (await import(/* @vite-ignore */ new URL(file, import.meta.url).href)) as Record<string, unknown>
      expect(Object.keys(mod), file).toEqual([])
    }
  })
})
