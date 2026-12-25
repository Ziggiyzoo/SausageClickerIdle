import { ZERO, div, fromNumber, lte, min, mul, pow, toNumber } from '../big/index.ts'
import type { Big } from '../big/index.ts'
import type { GameConfig } from '../config/index.ts'
import { StateError } from '../state/error.ts'
import type { Derived, DeriveContext, GameState } from '../state/types.ts'

// Trap: break_infinity turns NaN into 0 in `add`, and `lte(NaN, 0)` is true, so a NaN income would read as
// share 0; it is passed on as NaN for the harness fault to see.
export const shareOf = (yours: Big, rival: Big): number => {
  if (Number.isNaN(toNumber(yours)) || Number.isNaN(toNumber(rival))) return Number.NaN
  // The library's division by zero returns zero, so a zero `yours` must not reach `div`.
  if (lte(yours, ZERO)) return 0
  // A negative rival is out of contract (config keeps it positive); read it as no rival so share stays in [0, 1].
  if (lte(rival, ZERO)) return 1
  // Trap (A-1): `yours / (yours + rival)` is not monotone in the rival. The library divides by multiplying with a
  // rounded reciprocal, so yours / yours can read 1 - 1 ulp while yours / (yours + a little) reads 1, and an absence
  // could raise share by an ulp. Each step of 1 / (1 + rival / yours) rounds monotonically.
  return 1 / (1 + toNumber(div(rival, yours)))
}

// Indexes are 0-based into config.regions and their locations; the GDD formula counts from 1,
// so its `region - 1` and `location - 1` are the indexes themselves.
export const createRival = (config: GameConfig, derive: (state: GameState, ctx: DeriveContext) => Derived) => {
  const { RIVAL_REGION_BASE, RIVAL_REGION_STEP, RIVAL_LOCATION_STEP, RIVAL_LIMIT_RATIO, RIVAL_GROWTH } = config.balance
  const regionBase = fromNumber(RIVAL_REGION_BASE)
  const regionStep = fromNumber(RIVAL_REGION_STEP)
  const locationStep = fromNumber(RIVAL_LOCATION_STEP)

  const locationAt = (region: number, location: number) => {
    // Untrusted until the load path validates saves (ASVS 2.2.1); Array.prototype keys cannot match an integer test.
    const found =
      Number.isInteger(region) && Number.isInteger(location) && region >= 0 && location >= 0
        ? config.regions[region]?.locations[location]
        : undefined
    if (found === undefined) throw new StateError(`no location at region ${String(region)}, index ${String(location)}`)
    return found
  }

  // Region steps reach 14^1000 for generated regions, past a double, so the base is a Big.
  const base = (region: number, location: number): Big => {
    locationAt(region, location)
    return mul(mul(regionBase, pow(regionStep, region)), pow(locationStep, location))
  }

  // One ceiling per location, from the shared ratio.
  const limit = (region: number, location: number): Big => mul(base(region, location), fromNumber(RIVAL_LIMIT_RATIO))

  const growth = (region: number, location: number): number =>
    RIVAL_GROWTH * locationAt(region, location).rivalGrowthScale

  // BASE + (LIMIT - BASE) * (1 - exp(-GROWTH * t)), written as BASE * (1 + (RATIO - 1) * f) so the
  // fraction f stays a double while the income stays a Big. Trap: Math.expm1 is not guaranteed
  // bit-identical across engines (architecture 4.3); the harness golden is pinned to one Node build.
  const incomeAt = (region: number, location: number, t: number): Big => {
    if (typeof t !== 'number' || !Number.isFinite(t)) throw new StateError('rival seconds must be a finite number')
    const fraction = -Math.expm1(-growth(region, location) * Math.max(0, t))
    const raw = mul(base(region, location), fromNumber(1 + (RIVAL_LIMIT_RATIO - 1) * fraction))
    // Rounding in the factor can overshoot the ceiling by an ulp; the bound is a promise, so enforce it.
    return min(raw, limit(region, location))
  }

  // Rival seconds since arriving. Derived from state.time so step needs no accumulator and any dt is
  // exact; `core.settleOffline` moves `arrivedAt` back to credit the rival's offline time.
  const income = (state: GameState): Big => {
    if (!Number.isFinite(state.time) || !Number.isFinite(state.arrivedAt))
      throw new StateError('rival time needs a finite time and arrival time')
    const curve = incomeAt(state.region, state.location, Math.max(0, state.time - state.arrivedAt))
    // A rival event multiplies the curve; the curve's ceiling bounds the curve itself, not the event.
    const event = state.activeEvent
    return event !== null && event.target === 'rival' ? mul(curve, fromNumber(event.multiplier)) : curve
  }

  const share = (state: GameState, ctx: DeriveContext): number =>
    shareOf(derive(state, ctx).incomeBeforeBoost, income(state))

  return { base, limit, growth, incomeAt, income, share }
}
