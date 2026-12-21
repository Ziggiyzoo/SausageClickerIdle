import { describe, expect, it } from 'vitest'
import { ZERO, toNumber } from '../core/big/index.ts'
import { createCore } from '../core/index.ts'
import type { GameState } from '../core/index.ts'
import { config } from '../data/index.ts'
import { createRecorder } from './recorder.ts'

const core = createCore(config)
const ctx = { entitlements: new Set<string>() }

const conqueredFirst = {
  region: 0,
  location: 0,
  peakShare: 0.96,
  secondsHeld: 0,
  dominance: 0,
  startDividendPct: 0.05,
  dominanceBonus: 0,
}

const playing = (patch: Partial<GameState>): GameState => ({
  ...core.initialState(1),
  location: 1,
  owned: { 'bun-tray': 20 },
  conquered: [conqueredFirst],
  revision: 1,
  ...patch,
})

const yours = {
  id: 'rain-shower',
  target: 'yours',
  multiplier: 0.5,
  counterFactor: 0.15,
  counter: ZERO,
  startedAt: 0,
  endsAt: 20,
} as const

describe('recorder dividend share', () => {
  it('divides by income before events, so a yours event does not move it', () => {
    const quiet = playing({})
    const busy = playing({ activeEvent: yours, revision: 2 })
    const take = (state: GameState) => {
      const rec = createRecorder(core, { state }, ctx, 0)
      rec.sample()
      return rec.samples[0]!
    }
    const d = core.derive(busy, ctx)
    const expected = toNumber(d.dividendIncome) / toNumber(d.incomeBeforeEvents)
    expect(expected).toBeGreaterThan(0)
    expect(take(busy).dividendShare).toBeCloseTo(expected, 12)
    expect(take(busy).dividendShare).toBeCloseTo(take(quiet).dividendShare, 12)
  })
})
