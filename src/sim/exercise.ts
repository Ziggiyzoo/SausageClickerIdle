import { applyOverrides, createCore } from '../core/index.ts'
import type { Core, GameState } from '../core/index.ts'
import type { FormulaCount } from './types.ts'

const CTX = { entitlements: new Set<string>() }
const count = (hits: number, of: number): FormulaCount => ({ count: hits, of })

// Level 1000 is out of reach in a one-hour run (R-02), so the signature effects cannot be played.
// Instead each one is switched off in turn on a copy of the core, and the real derive is asked
// whether the state where every signature level is reached gives a different answer. A broken
// or neutralised effect shows up as a missing count (R-14, a vacuous harness).
// A multiplier of 1 changes nothing, which is what "effect off" means for every signature key.
const NEUTRAL = 1
const SIGNATURE_PROBES = [
  { key: 'SIG_BUN_GLOBAL', field: 'incomePerSecond' },
  { key: 'SIG_GRIDDLE_SHARE', field: 'clickValue' },
  { key: 'SIG_CONDIMENT_INTERVAL', field: 'customerIntervalMultiplier' },
  { key: 'SIG_URN_EVENT', field: 'eventDurationMultiplier' },
  { key: 'SIG_GM_COUNTER', field: 'counterStrength' },
] as const

const signatureEffects = (core: Core): FormulaCount => {
  const huge = core.config.milestoneTiers.find((t) => t.id === 'huge')!.every
  const base = core.initialState(1)
  const owned = Object.fromEntries(
    ['bun-tray', 'condiment-station', 'second-griddle', 'tea-urn'].map((id) => [id, huge]),
  )
  const state: GameState = { ...base, owned, grillMaster: huge }
  const real = core.derive(state, CTX)
  let hits = 0
  for (const probe of SIGNATURE_PROBES) {
    const off = createCore(applyOverrides(core.config, { [probe.key]: NEUTRAL }))
    const without = off.derive(state, CTX)
    if (JSON.stringify(real[probe.field]) !== JSON.stringify(without[probe.field])) hits++
  }
  return count(hits, SIGNATURE_PROBES.length)
}

// A burst of three times what the bucket can pass in the window; the real bucket must refuse some.
const clickCap = (core: Core): FormulaCount => {
  const window = 10
  const asked = Math.ceil(core.config.balance.CLICK_CAP * window * 3)
  const state = core.initialState(1)
  const next = core.apply({ ...state, time: window, clickTokenAt: 0 }, { type: 'clickBatch', count: asked, window })
  const counted = next.clicks - state.clicks
  return count(counted > 0 && counted < asked ? 1 : 0, 1)
}

// The result depends only on the core, so a multi-seed run probes once.
const cache = new WeakMap<Core, { clickCap: FormulaCount; signatureEffects: FormulaCount }>()
export const probeFormulas = (core: Core): { clickCap: FormulaCount; signatureEffects: FormulaCount } => {
  let hit = cache.get(core)
  if (hit === undefined) {
    hit = { clickCap: clickCap(core), signatureEffects: signatureEffects(core) }
    cache.set(core, hit)
  }
  return hit
}
