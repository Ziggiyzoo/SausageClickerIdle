// Story 6.6 (deferred from 6.5): the harness reads the entitlement context live, so a set that changes during a run is
// the one every derive call sees. Nothing in Phase 1 reads the set, so the proof is in what the harness passes derive.
import { describe, expect, it, vi } from 'vitest'
import { createCore } from '../core/index.ts'
import type { GameState } from '../core/index.ts'
import { config } from '../data/index.ts'
import { PROFILES } from './profiles.ts'
import { runOne } from './run.ts'

vi.setConfig({ testTimeout: 60_000 })

describe('the harness reads the live entitlement context', () => {
  it('passes every derive call the set the supplier returns at that moment, across a change mid-run', () => {
    const real = createCore(config)
    let current: ReadonlySet<string> = new Set(['early'])
    const calls: { got: ReadonlySet<string>; want: ReadonlySet<string> }[] = []
    const spied = {
      ...real,
      context: () => ({ entitlements: current }),
      derive: (state: GameState, ctx: Parameters<typeof real.derive>[1]) => {
        calls.push({ got: ctx.entitlements, want: current })
        return real.derive(state, ctx)
      },
      rival: {
        ...real.rival,
        share: (state: GameState, ctx: Parameters<typeof real.derive>[1]) => {
          calls.push({ got: ctx.entitlements, want: current })
          return real.rival.share(state, ctx)
        },
      },
      step: (state: GameState, dt: number, rng: Parameters<typeof real.step>[2]) => {
        if (state.time > 40) current = new Set(['late'])
        return real.step(state, dt, rng)
      },
    } as typeof real
    const run = runOne(spied, PROFILES.active!, 1, { endTime: 120 })
    expect(run.fault).toBeNull()
    expect(calls.filter((c) => c.got.has('early')).length).toBeGreaterThan(0)
    expect(calls.filter((c) => c.got.has('late')).length).toBeGreaterThan(0)
    expect(calls.filter((c) => c.got !== c.want)).toEqual([])
  })

  it('runs to the same result with a non-empty supplier, since Phase 1 reads no entitlement', () => {
    const owned = new Set(['sku-a', 'sku-b'])
    const withSet = createCore(config, {}, {}, () => owned)
    const a = runOne(withSet, PROFILES.baseline!, 1, { endTime: 600 })
    const b = runOne(createCore(config), PROFILES.baseline!, 1, { endTime: 600 })
    expect(a.fault).toBeNull()
    expect(a.finished).toBe(true)
    expect(JSON.stringify(a.stats)).toBe(JSON.stringify(b.stats))
  })
})
