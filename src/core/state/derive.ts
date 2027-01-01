import { ZERO, add, fromNumber, max, mul, pow } from '../big/index.ts'
import type { Big } from '../big/index.ts'
import { GRILL_MASTER_ID } from '../config/index.ts'
import type { GameConfig } from '../config/index.ts'
import { StateError } from './error.ts'
import { createDividends } from './dividend.ts'
import { createFranchise } from './franchise.ts'
import { deepFreeze } from './freeze.ts'
import { createMilestones } from './milestone.ts'
import { createNightShift } from './night-shift.ts'
import { createShares } from './shares.ts'
import { createSignatures } from './signature.ts'
import { SECONDS_PER_HOUR } from './time-units.ts'
import type { Derived, DeriveContext, GameState } from './types.ts'

// Values other systems fold into derived figures. `counterStrength` is a multiplier for the state,
// neutral 1; `createCore` supplies Sharper Tongs through it (Story 4.6's hook). It is memoised with
// the rest, so whatever it reads must bump the revision (a Franchise purchase does).
export type DeriveHooks = { readonly counterStrength?: (state: GameState) => number }

// Memoised on the revision counter, as the architecture says. The owned map's identity is part
// of the key too: two states forked from one parent can reach the same revision with different
// holdings, and structural sharing keeps `owned` identical whenever it has not changed. One entry
// per entitlements set, so a changed set does not evict the other's entry.
export const createDerive = (config: GameConfig, hooks: DeriveHooks = {}) => {
  const growth = fromNumber(config.balance.ITEM_COST_GROWTH)
  const milestones = createMilestones(config)
  const signatures = createSignatures(config)
  const franchise = createFranchise(config)
  const bigGlobal = fromNumber(config.balance.MILESTONE_BIG_GLOBAL)
  const dividends = createDividends(config)
  const shares = createShares(config)
  const nightShift = createNightShift(config)
  const cache = new WeakMap<
    ReadonlySet<string>,
    {
      revision: number
      owned: GameState['owned']
      grillMaster: number
      // What derive reads of the active event. Its counter changes with every click and must not evict the memo.
      eventTarget: 'yours' | 'rival' | null
      eventMultiplier: number
      // Keyed like the event's multiplier, so a state forked without a revision bump cannot read a stale income.
      boostMultiplier: number
      // Keyed because Move on replaces the list, and a fork from one revision can carry a different
      // one. `region` and `location` are keyed because the skip of the current location's record depends on them.
      conquered: GameState['conquered']
      dividendLevels: GameState['dividendLevels']
      franchiseLevels: GameState['franchiseLevels']
      achievements: GameState['achievements']
      familyCounts: GameState['familyCounts']
      dimensionScope: GameState['dimensionScope']
      beforeYouGo: GameState['beforeYouGo']
      // The achievement pass raises it without bumping the revision, and the dividend price reads it.
      highestIncome: GameState['highestIncome']
      region: number
      location: number
      result: Derived
    }
  >()

  return (state: GameState, ctx: DeriveContext): Derived => {
    const event = state.activeEvent
    const eventTarget = event === null ? null : event.target
    const eventMultiplier = event === null ? 1 : event.multiplier
    const boostMultiplier = state.customerBoost === null ? 1 : state.customerBoost.multiplier
    const hit = cache.get(ctx.entitlements)
    if (
      hit !== undefined &&
      hit.revision === state.revision &&
      hit.owned === state.owned &&
      hit.grillMaster === state.grillMaster &&
      hit.eventTarget === eventTarget &&
      hit.eventMultiplier === eventMultiplier &&
      hit.boostMultiplier === boostMultiplier &&
      hit.conquered === state.conquered &&
      hit.dividendLevels === state.dividendLevels &&
      hit.franchiseLevels === state.franchiseLevels &&
      hit.achievements === state.achievements &&
      hit.familyCounts === state.familyCounts &&
      hit.dimensionScope === state.dimensionScope &&
      hit.beforeYouGo === state.beforeYouGo &&
      hit.highestIncome === state.highestIncome &&
      hit.region === state.region &&
      hit.location === state.location
    )
      return hit.result
    // Checked on every miss: a corrupt level must not reach the multipliers below.
    const held = franchise.levels(state)
    const night = nightShift.level(state)
    // The fraction scales the offline rate and cap, so a load that bypasses `normalizeLoaded` must not reach them with
    // one the bands could not have set (the rate ceiling in the schema assumes at most 1).
    const pending = state.beforeYouGo
    if (pending !== null && !(Number.isFinite(pending.fraction) && pending.fraction >= 0 && pending.fraction <= 1))
      throw new StateError(`a before-you-go fraction must be from 0 to 1, got ${String(pending.fraction)}`)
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
    // Franchise Handbook is global: it scales the location's item income, so a dividend line (a percentage of
    // it) and the click's income share scale with it, and the click's flat part does not. The achievement bonus is
    // global in the same way: additive among achievements (`1 + n * bonus`), one factor here, never one per achievement.
    const unlockedCount = Object.values(state.familyCounts).reduce((n, count) => n + count, state.achievements.length)
    const achievementMultiplier = 1 + unlockedCount * config.balance.ACHIEVEMENT_BONUS
    income = mul(
      mul(mul(mul(income, pow(bigGlobal, bigReached)), sig.incomeMultiplier), fromNumber(franchise.handbook(held))),
      fromNumber(achievementMultiplier),
    )
    const flat = mul(
      fromNumber(config.balance.CLICK_FLAT * (1 + config.balance.CLICK_FLAT_PER_LEVEL * state.grillMaster)),
      milestones.multiplier(state.grillMaster),
    )
    const clickValue = add(flat, mul(income, fromNumber(config.balance.CLICK_INCOME_SHARE * sig.clickShareMultiplier)))
    const paying = dividends.collect(state, income)
    const dividendIncome = paying.income
    const locationIncome = income
    const totalBeforeEvents = add(locationIncome, dividendIncome)
    // Issue #133: Move on resets the location's items, so the current income starts again near zero. Priced on it alone,
    // every dividend upgrade was nearly free straight after a move; the best income so far does not reset.
    // Night Shift reads the same figure (D59, reopening T14). The Upgrades tab and the harness bot read this one `bestIncome`;
    // a second `max` elsewhere would let the price shown and the price charged diverge.
    const bestIncome = max(totalBeforeEvents, state.highestIncome)
    const lines = dividends.price(paying.lines, bestIncome)
    const earning = shares(state)
    // A rival event on your income scales the total: the click's flat part and its income share
    // above are fixed from the income before the event, and the rival's own events act in core.rival.
    const afterEvent =
      event !== null && event.target === 'yours'
        ? mul(totalBeforeEvents, fromNumber(event.multiplier))
        : totalBeforeEvents
    // A Food critic's free reward (Story 9.2) scales the same total, and like an event stays out of `incomeBeforeEvents`,
    // so the income curve, dividends and an offline settle never read it.
    const incomePerSecond = boostMultiplier === 1 ? afterEvent : mul(afterEvent, fromNumber(boostMultiplier))
    const hook = hooks.counterStrength === undefined ? 1 : hooks.counterStrength(state)
    if (!Number.isFinite(hook) || hook <= 0)
      throw new StateError(`the counterStrength hook must return a positive finite number, got ${String(hook)}`)
    // D18
    const boost = state.beforeYouGo === null ? 0 : config.balance.MINIGAME_REWARD_CAP * state.beforeYouGo.fraction
    // Timed effects on the click cap join in a later epic; until then the cap is unscaled.
    const result = deepFreeze({
      achievementMultiplier,
      incomePerSecond,
      incomeBeforeBoost: afterEvent,
      incomeBeforeEvents: totalBeforeEvents,
      bestIncome,
      locationIncomeBeforeEvents: locationIncome,
      dividends: lines,
      dividendIncome,
      shares: earning.lines,
      sharesPerSecond: earning.perSecond,
      franchise: franchise.lines(held),
      nightShift: nightShift.line(night, bestIncome),
      clickValue,
      clickCapMultiplier: 1,
      customerIntervalMultiplier: sig.customerIntervalMultiplier * franchise.openLate(held),
      eventDurationMultiplier: sig.eventDurationMultiplier,
      eventImpactMultiplier: sig.eventImpactMultiplier,
      counterStrength: config.balance.COUNTER_STRENGTH_BASE * sig.counterStrength * hook,
      offlineRate:
        config.balance.OFFLINE_RATE + config.balance.BEFORE_YOU_GO_RATE * boost + nightShift.rateBonus(night),
      offlineCapSeconds:
        (config.balance.OFFLINE_CAP_HOURS + config.balance.BEFORE_YOU_GO_CAP_HOURS * boost) * SECONDS_PER_HOUR +
        nightShift.capBonusSeconds(night),
      itemCosts,
    })
    cache.set(ctx.entitlements, {
      revision: state.revision,
      owned: state.owned,
      grillMaster: state.grillMaster,
      eventTarget,
      eventMultiplier,
      boostMultiplier,
      conquered: state.conquered,
      dividendLevels: state.dividendLevels,
      franchiseLevels: state.franchiseLevels,
      achievements: state.achievements,
      familyCounts: state.familyCounts,
      dimensionScope: state.dimensionScope,
      beforeYouGo: state.beforeYouGo,
      highestIncome: state.highestIncome,
      region: state.region,
      location: state.location,
      result,
    })
    return result
  }
}
