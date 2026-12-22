import { ZERO, add, div, fromNumber, gt, gte, isFinite, lt, mul, pow, sub } from '../core/big/index.ts'
import type { Big } from '../core/big/index.ts'
import {
  FRANCHISE_IDS,
  GRILL_MASTER_ID,
  NIGHT_SHIFT_PURCHASE_KEY,
  SECONDS_PER_HOUR,
  SECONDS_PER_MINUTE,
  dividendKey,
} from '../core/index.ts'
import type { Core, GameState } from '../core/index.ts'
import { nightShiftPattern } from './profiles.ts'
import type { Profile } from './profiles.ts'

export type Choice = {
  readonly item: string
  readonly cost: Big
  readonly dividend?: { readonly region: number; readonly location: number }
  // A Franchise upgrade id: `cost` is then in Shares, which are spent apart from Cash.
  readonly franchise?: string
  readonly nightShift?: true
}

// What the next Night Shift level adds to an absence of the profile's pattern, as Cash per second of the whole cycle
// (play, then away), so it competes with purchases that add income directly. Income before events and no clicks: nothing
// is earned by clicking while away. Priced from derive's line, so the bot pays what `apply` charges. Null when the profile
// has no pattern, the level is the last, or it adds nothing.
export const nightShiftPayback = (
  core: Core,
  profile: Profile,
  state: GameState,
): { cost: Big; payback: Big } | null => {
  const pattern = nightShiftPattern(profile)
  if (pattern === undefined) return null
  const context = core.context()
  const line = core.derive(state, context).nightShift
  if (line.maxed || !gt(line.cost, ZERO)) return null
  const session = pattern.sessionHours * SECONDS_PER_HOUR
  const away = pattern.awayHours * SECONDS_PER_HOUR
  // A cycle of no time has nothing to divide the gain by, and Big's 0 / 0 is not a result to rely on.
  if (!(session + away > 0)) return null
  const credit = (s: GameState): Big => {
    const d = core.derive(s, context)
    return mul(d.incomeBeforeEvents, fromNumber(d.offlineRate * Math.min(away, d.offlineCapSeconds)))
  }
  const raised = {
    ...state,
    dimensionScope: { ...state.dimensionScope, nightShift: line.level + 1 },
    revision: state.revision + 1,
  }
  const gain = div(sub(credit(raised), credit(state)), fromNumber(session + away))
  if (!isFinite(gain)) throw new Error('the income gain from the Night Shift is not finite')
  if (!gt(gain, ZERO)) return null
  return { cost: line.cost, payback: div(line.cost, gain) }
}

// Candidates are what `buy` accepts in the state's region, so the bot has no rule of its own about
// what is reachable. Lowest cost / delta-income wins. A purchase's delta is what the whole economy
// earns per second (items plus the profile's counted clicks). Where the next small milestone is
// within MILESTONE_LOOKAHEAD levels, the bundle of levels up to it competes too, so milestone-gated
// items are not starved by a first level that looks poor on its own.
export const createPaybackPolicy = (core: Core, profile: Profile) => {
  const { config } = core
  const { ITEM_COST_GROWTH, CLICK_CAP, MILESTONE_LOOKAHEAD, LOCATION_MAX_SECONDS } = config.balance
  const growth = fromNumber(ITEM_COST_GROWTH)
  const clicksPerSecond = fromNumber(Math.min(profile.clicksPerSecond, CLICK_CAP))
  // Every tier's spacing is a multiple of the small tier's, so the next milestone of any tier is
  // always a multiple of it.
  const smallEvery = config.milestoneTiers.find((t) => t.id === 'small')!.every
  const baseCost = (id: string): number =>
    id === GRILL_MASTER_ID ? config.balance.GRILL_MASTER_BASE_COST : config.items.find((i) => i.id === id)!.baseCost
  const levelOf = (state: GameState, id: string): number =>
    id === GRILL_MASTER_ID ? state.grillMaster : Object.hasOwn(state.owned, id) ? state.owned[id]! : 0

  // Income before events: a purchase is judged on what it is worth, not on a timed effect that
  // scales items but not clicks, which would swing the choice for as long as an event runs.
  const rate = (state: GameState): Big => {
    const d = core.derive(state, core.context())
    return add(d.incomeBeforeEvents, mul(d.clickValue, clicksPerSecond))
  }
  // A forked state at another level. The bumped revision stops derive serving a stale memo.
  const at = (state: GameState, id: string, level: number): GameState =>
    id === GRILL_MASTER_ID
      ? { ...state, grillMaster: level, revision: state.revision + 1 }
      : { ...state, owned: { ...state.owned, [id]: level }, revision: state.revision + 1 }
  // Cost of levels [from, to): a geometric series. The next level's own price (the one the core
  // charges) is base * growth^level, computed as derive does so the two agree to the bit.
  const costBetween = (id: string, from: number, to: number): Big =>
    ITEM_COST_GROWTH === 1
      ? mul(fromNumber(baseCost(id)), fromNumber(to - from))
      : mul(fromNumber(baseCost(id)), div(sub(pow(growth, to), pow(growth, from)), fromNumber(ITEM_COST_GROWTH - 1)))

  // Never waits on Cash: Shares buy nothing else. Float is worth nothing in a region's last location (no
  // Move on to hand it over at), and Tongs and Open Late are valued at 0, so the bot never buys them.
  const franchiseChoice = (state: GameState, now: Big): Choice | null => {
    const derived = core.derive(state, core.context())
    const moveOnAhead = state.location + 1 < config.regions[state.region]!.locations.length
    let best: { choice: Choice; payback: Big } | null = null
    for (const line of derived.franchise) {
      if (line.maxed || !gte(state.shares, line.cost)) continue
      let gain: Big = ZERO
      if (line.id === FRANCHISE_IDS.handbook) {
        const raised = {
          ...state,
          franchiseLevels: { ...state.franchiseLevels, [line.id]: line.level + 1 },
          revision: state.revision + 1,
        }
        gain = sub(rate(raised), now)
      } else if (line.id === FRANCHISE_IDS.float && moveOnAhead) {
        const minutes = config.franchise.find((f) => f.id === line.id)!.effect
        gain = div(
          mul(derived.incomeBeforeEvents, fromNumber(SECONDS_PER_MINUTE * minutes)),
          fromNumber(LOCATION_MAX_SECONDS),
        )
      }
      if (!isFinite(gain)) throw new Error(`the income gain from the Franchise upgrade ${line.id} is not finite`)
      if (!gt(gain, ZERO)) continue
      const payback = div(line.cost, gain)
      if (best === null || lt(payback, best.payback))
        best = { choice: { item: line.id, cost: line.cost, franchise: line.id }, payback }
    }
    return best?.choice ?? null
  }

  const nightShiftChoice = (state: GameState): { choice: Choice; payback: Big } | null => {
    const found = nightShiftPayback(core, profile, state)
    return found === null
      ? null
      : { choice: { item: NIGHT_SHIFT_PURCHASE_KEY, cost: found.cost, nightShift: true }, payback: found.payback }
  }

  return (state: GameState): Choice | null => {
    const now = rate(state)
    const spendShares = franchiseChoice(state, now)
    if (spendShares !== null) return spendShares
    let best: { choice: Choice; payback: Big } | null = null
    for (const line of core.derive(state, core.context()).dividends) {
      if (line.maxed) continue
      const key = dividendKey(line.region, line.location)
      const raised = {
        ...state,
        dividendLevels: { ...state.dividendLevels, [key]: line.level + 1 },
        revision: state.revision + 1,
      }
      const gain = sub(rate(raised), now)
      if (!isFinite(gain)) throw new Error(`the income gain from the dividend at ${key} is not finite`)
      if (!gt(gain, ZERO)) continue
      const payback = div(line.upgradeCost, gain)
      if (best === null || lt(payback, best.payback))
        best = {
          choice: {
            item: `dividend:${line.region + 1}.${line.location + 1}`,
            cost: line.upgradeCost,
            dividend: { region: line.region, location: line.location },
          },
          payback,
        }
    }
    const night = nightShiftChoice(state)
    if (night !== null && (best === null || lt(night.payback, best.payback))) best = night
    for (const id of core.buyable(state)) {
      const level = levelOf(state, id)
      const targets = [level + 1]
      const milestone = (Math.floor(level / smallEvery) + 1) * smallEvery
      if (milestone - level <= MILESTONE_LOOKAHEAD && milestone > level + 1) targets.push(milestone)
      for (const to of targets) {
        const gain = sub(rate(at(state, id, to)), now)
        // Skipping a NaN gain would hide a broken economy as "nothing worth buying".
        if (!isFinite(gain)) throw new Error(`the income gain from ${id} level ${to} is not finite`)
        if (!gt(gain, ZERO)) continue
        const payback = div(costBetween(id, level, to), gain)
        if (best === null || lt(payback, best.payback)) {
          best = { choice: { item: id, cost: mul(fromNumber(baseCost(id)), pow(growth, level)) }, payback }
        }
      }
    }
    return best?.choice ?? null
  }
}
