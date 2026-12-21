import { ZERO, add, div, fromNumber, gt, isFinite, lt, mul, pow, sub } from '../core/big/index.ts'
import type { Big } from '../core/big/index.ts'
import { GRILL_MASTER_ID, dividendKey } from '../core/index.ts'
import type { Core, DeriveContext, GameState } from '../core/index.ts'
import type { Profile } from './profiles.ts'

// `dividend` names the place when the pick is a dividend upgrade, whose `item` is only a label.
export type Choice = {
  readonly item: string
  readonly cost: Big
  readonly dividend?: { readonly region: number; readonly location: number }
}

const CTX: DeriveContext = { entitlements: new Set() }

// Candidates are what `buy` accepts in the state's region, so the bot has no rule of its own about
// what is reachable. Lowest cost / delta-income wins. A purchase's delta is what the whole economy
// earns per second (items plus the profile's counted clicks). Where the next small milestone is
// within MILESTONE_LOOKAHEAD levels, the bundle of levels up to it competes too, so milestone-gated
// items are not starved by a first level that looks poor on its own. A dividend upgrade of a place that
// pays competes on the same payback: its price over what one more step adds to income.
export const createPaybackPolicy = (core: Core, profile: Profile) => {
  const { config } = core
  const { ITEM_COST_GROWTH, CLICK_CAP, MILESTONE_LOOKAHEAD } = config.balance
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
    const d = core.derive(state, CTX)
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

  return (state: GameState): Choice | null => {
    const now = rate(state)
    let best: { choice: Choice; payback: Big } | null = null
    for (const line of core.derive(state, CTX).dividends) {
      if (line.maxed || !gt(line.upgradeCost, ZERO)) continue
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
