import { ZERO, add, fromNumber, mul, pow } from '../big/index.ts'
import type { Big } from '../big/index.ts'
import { GRILL_MASTER_ID } from '../config/index.ts'
import type { GameConfig } from '../config/index.ts'
import { StateError } from './error.ts'
import { createFranchise } from './franchise.ts'
import { deepFreeze } from './freeze.ts'
import { createMilestones } from './milestone.ts'
import { createSignatures } from './signature.ts'
import { dividendKey } from './state.ts'
import type { Derived, DeriveContext, DividendLine, GameState, ShareLine } from './types.ts'

// Float slack: start + k x step lands a hair under the cap after the last whole step.
const CAP_EPSILON = 1e-12

// Values other systems fold into derived figures. `counterStrength` is a multiplier for the state,
// neutral 1; `createCore` supplies Sharper Tongs through it (Story 4.6's hook). It is memoised with
// the rest, so whatever it reads must bump the revision (a Franchise purchase does).
export type DeriveHooks = { readonly counterStrength?: (state: GameState) => number }

// Memoised on the revision counter, as the architecture says. The owned map's identity is part
// of the key too: two states forked from one parent can reach the same revision with different
// holdings, and structural sharing keeps `owned` identical whenever it has not changed. One entry
// per entitlements set, so step's internal context and the UI's do not evict each other.
export const createDerive = (config: GameConfig, hooks: DeriveHooks = {}) => {
  const growth = fromNumber(config.balance.ITEM_COST_GROWTH)
  const milestones = createMilestones(config)
  const signatures = createSignatures(config)
  const franchise = createFranchise(config)
  const bigGlobal = fromNumber(config.balance.MILESTONE_BIG_GLOBAL)
  const { DIVIDEND_CAP, DIVIDEND_STEP, DIVIDEND_UPGRADE_SECONDS } = config.balance
  const upgradeGrowth = fromNumber(config.balance.DIVIDEND_UPGRADE_GROWTH)
  // The last level a purchase can reach from a start of 0: the percentage is at the cap from there on, and a zero
  // step is never bought. A looser start only lowers it, so this bound never refuses a level the game made.
  const topDividendLevel = DIVIDEND_STEP > 0 ? Math.ceil(DIVIDEND_CAP / DIVIDEND_STEP) : 0
  const { SHARES_BASE, SHARES_TIER_GROWTH } = config.balance
  const cache = new WeakMap<
    ReadonlySet<string>,
    {
      revision: number
      owned: GameState['owned']
      grillMaster: number
      // What derive reads of the active event. Its counter changes with every click and must not evict the memo.
      eventTarget: 'yours' | 'rival' | null
      eventMultiplier: number
      // Keyed because Move on replaces the list, and a fork from one revision can carry a different
      // one. `region` and `location` are keyed because the skip of the current location's record depends on them.
      conquered: GameState['conquered']
      dividendLevels: GameState['dividendLevels']
      franchiseLevels: GameState['franchiseLevels']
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
      hit.dividendLevels === state.dividendLevels &&
      hit.franchiseLevels === state.franchiseLevels &&
      hit.region === state.region &&
      hit.location === state.location
    )
      return hit.result
    // Checked on every miss: a corrupt level must not reach the multipliers below.
    const held = franchise.levels(state)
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
    // it) and the click's income share scale with it, and the click's flat part does not.
    income = mul(
      mul(mul(income, pow(bigGlobal, bigReached)), sig.incomeMultiplier),
      fromNumber(franchise.handbook(held)),
    )
    const flat = mul(
      fromNumber(config.balance.CLICK_FLAT * (1 + config.balance.CLICK_FLAT_PER_LEVEL * state.grillMaster)),
      milestones.multiplier(state.grillMaster),
    )
    const clickValue = add(flat, mul(income, fromNumber(config.balance.CLICK_INCOME_SHARE * sig.clickShareMultiplier)))
    // The location the player is in pays nothing to itself: the final location's record is made at
    // its win and not refreshed (OD2).
    let dividendIncome: Big = ZERO
    const dividends: Omit<DividendLine, 'upgradeCost'>[] = []
    let sharesPerSecond: Big = ZERO
    const shareLines: ShareLine[] = []
    // Every stored level is checked, including the played place's and any key with no record.
    for (const level of Object.values(state.dividendLevels))
      if (!Number.isInteger(level) || level < 0 || level > topDividendLevel)
        throw new StateError(
          `a dividend level must be a whole number from 0 to ${topDividendLevel}, got ${String(level)}`,
        )
    for (const c of state.conquered) {
      const pct = c.startDividendPct
      // Checked before the skip, so a corrupt record is caught while it is still the current location's.
      if (!Number.isFinite(pct) || pct < 0 || pct > 1)
        throw new StateError(`a dividend percentage must be a number from 0 to 1, got ${String(pct)}`)
      // Trap: the Shares line must come before the `continue` that skips the current location, or the final record loses its Shares.
      const bonus = c.dominanceBonus
      if (!Number.isFinite(bonus) || bonus < 0)
        throw new StateError(`a dominance bonus must be a finite number from 0 up, got ${String(bonus)}`)
      // regionTier is the 1-based region number (region 1, the Cart, is tier 1), so the exponent is the 0-based index.
      const perSecond = fromNumber(SHARES_BASE * SHARES_TIER_GROWTH ** c.region * (1 + bonus))
      shareLines.push({ region: c.region, location: c.location, perSecond })
      sharesPerSecond = add(sharesPerSecond, perSecond)
      if (c.region === state.region && c.location === state.location) continue
      const key = dividendKey(c.region, c.location)
      const level = Object.hasOwn(state.dividendLevels, key) ? state.dividendLevels[key]! : 0
      const raised = Math.min(DIVIDEND_CAP, pct + level * DIVIDEND_STEP)
      // Config validation keeps DIVIDEND_MAX at or under the cap, but a stored percentage is only checked
      // to be 0 to 1: the cap stops upgrades and never cuts what a record holds.
      const paid = Math.max(pct, raised)
      const line = mul(income, fromNumber(paid))
      dividends.push({
        region: c.region,
        location: c.location,
        pct: paid,
        income: line,
        level,
        // A zero step could never reach the cap, and buying it would spend Cash on nothing.
        maxed: paid >= DIVIDEND_CAP - CAP_EPSILON || DIVIDEND_STEP <= 0,
      })
      dividendIncome = add(dividendIncome, line)
    }
    const locationIncome = income
    const totalBeforeEvents = add(locationIncome, dividendIncome)
    // Priced on the player's total income before events (not the location income, and not after a rival
    // event, which must not reprice an upgrade), so it stays worth the same seconds of income at any scale.
    const priced = mul(totalBeforeEvents, fromNumber(DIVIDEND_UPGRADE_SECONDS))
    const lines: DividendLine[] = dividends.map((l) => ({
      ...l,
      upgradeCost: mul(priced, pow(upgradeGrowth, l.level)),
    }))
    // A rival event on your income scales the total: the click's flat part and its income share
    // above are fixed from the income before the event, and the rival's own events act in core.rival.
    const incomePerSecond =
      event !== null && event.target === 'yours'
        ? mul(totalBeforeEvents, fromNumber(event.multiplier))
        : totalBeforeEvents
    const hook = hooks.counterStrength === undefined ? 1 : hooks.counterStrength(state)
    if (!Number.isFinite(hook) || hook <= 0)
      throw new StateError(`the counterStrength hook must return a positive finite number, got ${String(hook)}`)
    // Timed effects on the click cap join in a later epic; until then the cap is unscaled.
    const result = deepFreeze({
      incomePerSecond,
      incomeBeforeEvents: totalBeforeEvents,
      locationIncomeBeforeEvents: locationIncome,
      dividends: lines,
      dividendIncome,
      shares: shareLines,
      sharesPerSecond,
      franchise: franchise.lines(held),
      clickValue,
      clickCapMultiplier: 1,
      customerIntervalMultiplier: sig.customerIntervalMultiplier * franchise.openLate(held),
      eventDurationMultiplier: sig.eventDurationMultiplier,
      eventImpactMultiplier: sig.eventImpactMultiplier,
      counterStrength: config.balance.COUNTER_STRENGTH_BASE * sig.counterStrength * hook,
      itemCosts,
    })
    cache.set(ctx.entitlements, {
      revision: state.revision,
      owned: state.owned,
      grillMaster: state.grillMaster,
      eventTarget,
      eventMultiplier,
      conquered: state.conquered,
      dividendLevels: state.dividendLevels,
      franchiseLevels: state.franchiseLevels,
      region: state.region,
      location: state.location,
      result,
    })
    return result
  }
}
