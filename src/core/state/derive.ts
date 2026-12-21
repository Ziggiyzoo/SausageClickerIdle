import { ZERO, add, fromNumber, mul, pow } from '../big/index.ts'
import type { Big } from '../big/index.ts'
import { GRILL_MASTER_ID } from '../config/index.ts'
import type { GameConfig } from '../config/index.ts'
import { StateError } from './error.ts'
import { deepFreeze } from './freeze.ts'
import { createMilestones } from './milestone.ts'
import { createSignatures } from './signature.ts'
import type { Derived, DeriveContext, DividendLine, GameState } from './types.ts'

// Values other systems fold into derived figures. `counterStrength` is the Franchise tree's hook
// (Sharper Tongs): a multiplier for the state, neutral 1 until a story supplies one. It is
// memoised with the rest, so whatever it reads must bump the revision (a Franchise purchase does).
export type DeriveHooks = { readonly counterStrength?: (state: GameState) => number }

// Memoised on the revision counter, as the architecture says. The owned map's identity is part
// of the key too: two states forked from one parent can reach the same revision with different
// holdings, and structural sharing keeps `owned` identical whenever it has not changed. One entry
// per entitlements set, so step's internal context and the UI's do not evict each other.
export const createDerive = (config: GameConfig, hooks: DeriveHooks = {}) => {
  const growth = fromNumber(config.balance.ITEM_COST_GROWTH)
  const milestones = createMilestones(config)
  const signatures = createSignatures(config)
  const bigGlobal = fromNumber(config.balance.MILESTONE_BIG_GLOBAL)
  const cache = new WeakMap<
    ReadonlySet<string>,
    {
      revision: number
      owned: GameState['owned']
      grillMaster: number
      // What derive reads of the active event. Its counter changes with every click and must not evict the memo.
      eventTarget: 'yours' | 'rival' | null
      eventMultiplier: number
      // Dividends read the list and the player's place. The win check appends the final location's
      // record without a revision bump of its own, so the list is keyed by identity.
      conquered: GameState['conquered']
      region: number
      location: number
      result: Derived
    }
  >()

  return (state: GameState, ctx: DeriveContext): Derived => {
    const event = state.activeEvent
    const eventTarget = event === null ? null : event.target
    const eventMultiplier = event === null ? 1 : event.multiplier
    const hit = cache.get(ctx.entitlements)
    if (
      hit !== undefined &&
      hit.revision === state.revision &&
      hit.owned === state.owned &&
      hit.grillMaster === state.grillMaster &&
      hit.eventTarget === eventTarget &&
      hit.eventMultiplier === eventMultiplier &&
      hit.conquered === state.conquered &&
      hit.region === state.region &&
      hit.location === state.location
    )
      return hit.result
    let income: Big = ZERO
    let bigReached = milestones.bigCount(state.grillMaster)
    const itemCosts: Record<string, Big> = {}
    for (const item of config.items) {
      const count = Object.hasOwn(state.owned, item.id) ? state.owned[item.id]! : 0
      bigReached += milestones.bigCount(count)
      const output = mul(fromNumber(count), fromNumber(item.baseOutput))
      income = add(income, mul(output, milestones.multiplier(count)))
      itemCosts[item.id] = mul(fromNumber(item.baseCost), pow(growth, count))
    }
    itemCosts[GRILL_MASTER_ID] = mul(fromNumber(config.balance.GRILL_MASTER_BASE_COST), pow(growth, state.grillMaster))
    // Each Big milestone, on any item or Grill Master, lifts all income, and so does Bun Tray's
    // signature. The click share below inherits both; the flat click part carries only Grill Master's own multiplier.
    const sig = signatures(state.owned, state.grillMaster)
    income = mul(mul(income, pow(bigGlobal, bigReached)), sig.incomeMultiplier)
    const flat = mul(
      fromNumber(config.balance.CLICK_FLAT * (1 + config.balance.CLICK_FLAT_PER_LEVEL * state.grillMaster)),
      milestones.multiplier(state.grillMaster),
    )
    const clickValue = add(flat, mul(income, fromNumber(config.balance.CLICK_INCOME_SHARE * sig.clickShareMultiplier)))
    // Dividends: each conquered location pays its percentage of this location's income, never of
    // another dividend, and the percentages add. The location the player is in pays nothing to itself
    // (the final location's record is made at its win, OD2).
    let dividendIncome: Big = ZERO
    const dividends: DividendLine[] = []
    for (const c of state.conquered) {
      const pct = c.startDividendPct
      // Checked before the skip, so a corrupt record is caught while it is still the current location's.
      if (!Number.isFinite(pct) || pct < 0 || pct > 1)
        throw new StateError(`a dividend percentage must be a number from 0 to 1, got ${String(pct)}`)
      if (c.region === state.region && c.location === state.location) continue
      const line = mul(income, fromNumber(pct))
      dividends.push({ region: c.region, location: c.location, pct, income: line })
      dividendIncome = add(dividendIncome, line)
    }
    const locationIncome = income
    const totalBeforeEvents = add(locationIncome, dividendIncome)
    // A rival event on your income scales the total: the click's flat part and its income share
    // above are fixed from the income before the event, and the rival's own events act in core.rival.
    const incomePerSecond =
      event !== null && event.target === 'yours'
        ? mul(totalBeforeEvents, fromNumber(event.multiplier))
        : totalBeforeEvents
    const franchise = hooks.counterStrength === undefined ? 1 : hooks.counterStrength(state)
    if (!Number.isFinite(franchise) || franchise <= 0)
      throw new StateError(`the counterStrength hook must return a positive finite number, got ${String(franchise)}`)
    // Timed effects on the click cap join in a later epic; until then the cap is unscaled.
    const result = deepFreeze({
      incomePerSecond,
      incomeBeforeEvents: totalBeforeEvents,
      locationIncomeBeforeEvents: locationIncome,
      dividends,
      dividendIncome,
      clickValue,
      clickCapMultiplier: 1,
      customerIntervalMultiplier: sig.customerIntervalMultiplier,
      eventDurationMultiplier: sig.eventDurationMultiplier,
      eventImpactMultiplier: sig.eventImpactMultiplier,
      counterStrength: config.balance.COUNTER_STRENGTH_BASE * sig.counterStrength * franchise,
      itemCosts,
    })
    cache.set(ctx.entitlements, {
      revision: state.revision,
      owned: state.owned,
      grillMaster: state.grillMaster,
      eventTarget,
      eventMultiplier,
      conquered: state.conquered,
      region: state.region,
      location: state.location,
      result,
    })
    return result
  }
}
