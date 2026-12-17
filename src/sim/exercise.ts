import { eq } from '../core/big/index.ts'
import type { Big } from '../core/big/index.ts'
import { MAX_BATCH, applyOverrides, createCore } from '../core/index.ts'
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
const SIGNATURE_ITEM_IDS = ['bun-tray', 'condiment-station', 'second-griddle', 'tea-urn']
const SIGNATURE_PROBES = [
  { key: 'SIG_BUN_GLOBAL', field: 'incomePerSecond' },
  { key: 'SIG_GRIDDLE_SHARE', field: 'clickValue' },
  { key: 'SIG_CONDIMENT_INTERVAL', field: 'customerIntervalMultiplier' },
  { key: 'SIG_URN_EVENT', field: 'eventDurationMultiplier' },
  { key: 'SIG_GM_COUNTER', field: 'counterStrength' },
] as const

// Two fields are Big (income, click value); the rest are plain numbers.
const differs = (a: number | Big, b: number | Big): boolean =>
  typeof a === 'number' || typeof b === 'number' ? a !== b : !eq(a, b)

const signatureEffects = (core: Core): FormulaCount => {
  const huge = core.config.milestoneTiers.find((t) => t.id === 'huge')?.every
  // The schema requires the tier; a core without one counts nothing, so the target fails cleanly.
  if (huge === undefined) return count(0, SIGNATURE_PROBES.length)
  // The schema requires these ids; a trimmed core counts nothing rather than throwing.
  if (SIGNATURE_ITEM_IDS.some((id) => !core.config.items.some((i) => i.id === id)))
    return count(0, SIGNATURE_PROBES.length)
  const base = core.initialState(1)
  const owned = Object.fromEntries(SIGNATURE_ITEM_IDS.map((id) => [id, huge]))
  const state: GameState = { ...base, owned, grillMaster: huge }
  const real = core.derive(state, CTX)
  let hits = 0
  for (const probe of SIGNATURE_PROBES) {
    // A key whose range excludes NEUTRAL, or a config the override makes invalid, is not exercised.
    let without
    try {
      without = createCore(applyOverrides(core.config, { [probe.key]: NEUTRAL })).derive(state, CTX)
    } catch {
      continue
    }
    if (differs(real[probe.field], without[probe.field])) hits++
  }
  return count(hits, SIGNATURE_PROBES.length)
}

// A burst of three times what the bucket can pass in the window (its burst plus the refill); the
// real bucket must refuse some.
const clickCap = (core: Core): FormulaCount => {
  const window = 10
  const { CLICK_CAP, CLICK_BURST } = core.config.balance
  const wanted = Math.ceil((CLICK_BURST + CLICK_CAP * window) * 3)
  // One batch is at most MAX_BATCH. A burst that cannot exceed the cap within it cannot test the
  // cap, so the target fails cleanly instead of the core refusing the action.
  const asked = Math.min(wanted, MAX_BATCH)
  if (!Number.isFinite(asked) || asked <= CLICK_BURST + CLICK_CAP * window) return count(0, 1)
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
