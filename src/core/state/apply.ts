import { ZERO, add, fromNumber, gt, gte, mul, sub } from '../big/index.ts'
import { GRILL_MASTER_ID } from '../config/index.ts'
import type { GameConfig } from '../config/index.ts'
import { StateError } from './error.ts'
import { createFranchise } from './franchise.ts'
import { deepFreeze } from './freeze.ts'
import { createBands } from '../rewards/bands.ts'
import { createDominance } from '../rival/dominance.ts'
import { NO_CONTEXT } from './context.ts'
import type { ContextSource } from './context.ts'
import { createMilestones } from './milestone.ts'
import { createMoveOn } from './moveon.ts'
import type { MoveOnResult } from './moveon.ts'
import { EVENT_BOUNDARY_KINDS, bumpRevision, dividendKey, emit } from './state.ts'
import type { Conquered, Derived, DeriveContext, GameState, WinCheck } from './types.ts'

// `setAttention` is how the runtime reports the lifecycle. A click counts only if the bucket has a
// token. `clickBatch` is a train of `count` clicks evenly spaced over the `window` seconds that end
// at state.time (a harness bot steps the window, then dispatches the batch).
export type Action =
  | { readonly type: 'setAttention'; readonly on: boolean }
  | { readonly type: 'buy'; readonly item: string }
  | { readonly type: 'click' }
  | { readonly type: 'clickBatch'; readonly count: number; readonly window: number }
  | { readonly type: 'moveOn' }
  | { readonly type: 'buyDividend'; readonly region: number; readonly location: number }
  | { readonly type: 'buyFranchise'; readonly id: string }
  | { readonly type: 'buyNightShift' }
  | { readonly type: 'claimWelcomeBack'; readonly band: string }
  | { readonly type: 'claimBeforeYouGo'; readonly band: string }

// Why an action changed nothing. Only actions that can fail in play report one. `locked` is a buy
// of an item outside the current region's `itemIds`. `notWon` and `noNext` are Move on's: the
// location is not won yet, or it is the region's last (D17). A dividend upgrade is `unknown` for a place
// outside the config or a payload that is not two integers, `notConquered` for a place that pays no
// dividend (not conquered, or the one being played), `maxed` at DIVIDEND_CAP, and `insufficient` while income is 0 (an unpriced upgrade).
// A welcome-back claim is `unknown` for a band that is not one of the four, `noOffer` with no pending record, `claimed`
// when the offer was taken, and `cooldown` while the shared mini-game cooldown runs. A before-you-go claim is `unknown`
// for the same bands, `claimed` while a boost already waits for the next absence, and `cooldown` as above.
export type ApplyResult =
  | 'ok'
  | 'insufficient'
  | 'unknown'
  | 'locked'
  | 'capped'
  | 'notConquered'
  | 'maxed'
  | 'noOffer'
  | 'claimed'
  | 'cooldown'
  | MoveOnResult

// Payload bound (ASVS 2.2.1): a batch loops once per click, so an absurd count must not hang the core.
export const MAX_BATCH = 1_000_000
// Float slack so a token that arrives "exactly" on a boundary is not lost to rounding. It cannot
// add a click: the shortfall is repaid by the next refill, so the long-run bound is unchanged.
const TOKEN_EPSILON = 1e-9

// The runtime has already stepped the core to now (architecture 7.1). Actions that draw from an
// rng stream add the parameter with the story that needs it.
export const createApply = (
  config: GameConfig,
  derive: (state: GameState, ctx: DeriveContext) => Derived,
  // Runs after every action that changes income: a buy, a dividend upgrade or a Franchise purchase. Move on leaves income at 0.
  winCheck: WinCheck = (state) => state,
  conquer: (state: GameState) => Conquered = createDominance(config).conquer,
  context: ContextSource = NO_CONTEXT,
  // Runs after every action that changed the state, for the achievements (Story 8.1): an action may move a counter that
  // `winCheck` never sees (a click, a claim), and an unlock lifts income. The core passes its evaluator.
  after: WinCheck = (state) => state,
) => {
  const milestones = createMilestones(config)
  const moveOn = createMoveOn(config, conquer, derive, context)
  const franchise = createFranchise(config)
  const bands = createBands(config)
  const { MINIGAME_COOLDOWN, MINIGAME_REWARD_CAP } = config.balance
  const known = new Set([...config.items.map((item) => item.id), GRILL_MASTER_ID])

  // Grill Master first, then the items of the region the player is in: the one list `buy` accepts
  // and the harness bot chooses from.
  const shops = config.regions.map((region) => Object.freeze([GRILL_MASTER_ID, ...region.itemIds]))
  const buyable = (state: GameState): readonly string[] => {
    const shop = shops[state.region]
    // A region outside the config is a corrupt state, not an empty shop (ASVS 2.2.1).
    if (shop === undefined) throw new StateError(`no region at index ${String(state.region)}`)
    return shop
  }

  // A failed buy returns the same state object, so callers can test for "nothing happened" by identity.
  const buy = (state: GameState, item: unknown): { state: GameState; result: ApplyResult } => {
    // Payloads are untrusted (ASVS 2.2.1): a Set lookup on a string cannot reach the prototype.
    if (typeof item !== 'string' || !known.has(item)) return { state, result: 'unknown' }
    if (!buyable(state).includes(item)) return { state, result: 'locked' }
    const cost = derive(state, context()).itemCosts[item]!
    if (!gte(state.cash, cost)) return { state, result: 'insufficient' }
    const paid = { ...state, cash: sub(state.cash, cost) }
    const level = Object.hasOwn(state.owned, item) ? state.owned[item]! : 0
    const bought = deepFreeze(
      item === GRILL_MASTER_ID
        ? { ...paid, grillMaster: state.grillMaster + 1 }
        : { ...paid, owned: { ...state.owned, [item]: level + 1 } },
    )
    // Same revision bump as the buy, so derive sees the new multiplier at once.
    let next = emit(bumpRevision(bought), { type: 'buy', at: state.time })
    const reached = item === GRILL_MASTER_ID ? state.grillMaster + 1 : level + 1
    for (let i = milestones.crossed(reached - 1, reached); i > 0; i--)
      next = emit(next, { type: 'milestone', at: state.time })
    return { state: winCheck(next, context()), result: 'ok' }
  }

  // The cost and the percentage come from derive's line, so the core and the UI cannot disagree on them. A
  // failed purchase returns the same state object.
  const buyDividend = (
    state: GameState,
    region: unknown,
    location: unknown,
  ): { state: GameState; result: ApplyResult } => {
    if (
      typeof region !== 'number' ||
      !Number.isInteger(region) ||
      typeof location !== 'number' ||
      !Number.isInteger(location)
    )
      return { state, result: 'unknown' }
    const place = config.regions[region]?.locations[location]
    if (place === undefined) return { state, result: 'unknown' }
    const line = derive(state, context()).dividends.find((l) => l.region === region && l.location === location)
    if (line === undefined) return { state, result: 'notConquered' }
    if (line.maxed) return { state, result: 'maxed' }
    // With no income to price from (arrival at a new location) the cost is 0: refuse rather than give it away.
    if (!gt(line.upgradeCost, ZERO) || !gte(state.cash, line.upgradeCost)) return { state, result: 'insufficient' }
    const key = dividendKey(region, location)
    const bought = deepFreeze({
      ...state,
      cash: sub(state.cash, line.upgradeCost),
      dividendLevels: { ...state.dividendLevels, [key]: line.level + 1 },
    })
    // A higher share may win the location.
    const next = emit(bumpRevision(bought), { type: 'buy', at: state.time })
    return { state: winCheck(next, context()), result: 'ok' }
  }

  // Spends `shares`, never `sharesEarned`. The Handbook raises income, so the win check runs.
  const buyFranchise = (state: GameState, id: unknown): { state: GameState; result: ApplyResult } => {
    // Untrusted payload (ASVS 2.2.1): only a string that names one of the four reaches the lookup.
    if (typeof id !== 'string' || !franchise.has(id)) return { state, result: 'unknown' }
    const line = derive(state, context()).franchise.find((l) => l.id === id)!
    if (line.maxed) return { state, result: 'maxed' }
    if (!gte(state.shares, line.cost)) return { state, result: 'insufficient' }
    const bought = deepFreeze({
      ...state,
      shares: sub(state.shares, line.cost),
      franchiseLevels: { ...state.franchiseLevels, [id]: line.level + 1 },
    })
    const next = emit(bumpRevision(bought), { type: 'buy', at: state.time })
    return { state: winCheck(next, context()), result: 'ok' }
  }

  // A price of 0 (no income to price from) is refused, not given away. Income does not change, so no win check runs.
  const buyNightShift = (state: GameState): { state: GameState; result: ApplyResult } => {
    const line = derive(state, context()).nightShift
    if (line.maxed) return { state, result: 'maxed' }
    if (!gt(line.cost, ZERO) || !gte(state.cash, line.cost)) return { state, result: 'insufficient' }
    const bought = deepFreeze({
      ...state,
      cash: sub(state.cash, line.cost),
      dimensionScope: { ...state.dimensionScope, nightShift: line.level + 1 },
    })
    return { state: emit(bumpRevision(bought), { type: 'buy', at: state.time }), result: 'ok' }
  }

  // The band is the only input: the mini-game that produced it is Epic 9's, and tests and the debug panel supply it
  // until then. Cash only, so no revision bump (derive does not read it). Every refusal returns the same state object.
  const claimWelcomeBack = (state: GameState, band: unknown): { state: GameState; result: ApplyResult } => {
    const fraction = bands.fractionOf(band)
    if (fraction === undefined) return { state, result: 'unknown' }
    const offer = state.welcomeBack
    if (offer === null) return { state, result: 'noOffer' }
    if (offer.claimed) return { state, result: 'claimed' }
    if (state.time < state.minigameReadyAt) return { state, result: 'cooldown' }
    const bonus = mul(offer.summary.cashEarned, fromNumber(MINIGAME_REWARD_CAP * fraction))
    const paid = deepFreeze({
      ...state,
      cash: add(state.cash, bonus),
      cashEarned: add(state.cashEarned, bonus),
      welcomeBack: { ...offer, claimed: true, bonus },
      minigameReadyAt: state.time + MINIGAME_COOLDOWN,
    })
    return { state: paid, result: 'ok' }
  }

  // Shares the cooldown with the x2 claim (owner decision OD5) and takes its band the same way. A boost already waiting
  // is refused before the cooldown, so a second claim reads as claimed, not as too soon. Derive reads the boost, so the
  // revision bumps.
  const claimBeforeYouGo = (state: GameState, band: unknown): { state: GameState; result: ApplyResult } => {
    const fraction = bands.fractionOf(band)
    if (fraction === undefined) return { state, result: 'unknown' }
    if (state.beforeYouGo !== null) return { state, result: 'claimed' }
    if (state.time < state.minigameReadyAt) return { state, result: 'cooldown' }
    const boosted = deepFreeze({
      ...state,
      beforeYouGo: { band: band as string, fraction },
      minigameReadyAt: state.time + MINIGAME_COOLDOWN,
    })
    return { state: bumpRevision(boosted), result: 'ok' }
  }

  // Counts `count` clicks at times from `first` in steps of `gap`, each needing a token. Returns the
  // identical state when none counted, so callers can test for "nothing happened" by identity.
  const clickTrain = (
    state: GameState,
    count: number,
    first: number,
    gap: number,
  ): { state: GameState; result: ApplyResult } => {
    const derived = derive(state, context())
    const { CLICK_CAP, CLICK_BURST } = config.balance
    const rate = CLICK_CAP * derived.clickCapMultiplier
    let tokens = state.clickTokens
    let at = state.clickTokenAt
    const times: number[] = []
    for (let i = 0; i < count; i++) {
      // Time never runs backwards for the bucket, whatever the batch window reaches back to, and
      // float rounding in `first + i * gap` must not push a click past state.time.
      const t = Math.min(Math.max(first + i * gap, at), Math.max(state.time, at))
      tokens = Math.min(CLICK_BURST, tokens + (t - at) * rate)
      at = t
      if (tokens >= 1 - TOKEN_EPSILON) {
        tokens -= 1
        times.push(t)
      }
    }
    if (times.length === 0) return { state, result: 'capped' }
    const paid = add(state.cash, mul(derived.clickValue, fromNumber(times.length)))
    const base = deepFreeze({
      ...state,
      cash: paid,
      cashEarned: add(state.cashEarned, mul(derived.clickValue, fromNumber(times.length))),
      clicks: state.clicks + times.length,
      clickTokens: tokens,
      clickTokenAt: at,
    })
    // One update for all events: emitting per click would copy and freeze the outbox each time.
    const events = times.map((t) => ({ type: 'click' as const, at: t }))
    const clicked = deepFreeze({ ...base, outbox: [...base.outbox, ...events] })
    return { state: counterEvent(clicked, derived, times), result: 'ok' }
  }

  // The counted clicks fill the active event's counter. Only clicks at or after its start count (a
  // batch window can reach back past it), and once the counter holds the goal the event ends at
  // once, however many clicks follow: they still paid their Cash, and add to nothing.
  // The goal reads this location's live income before events, so an event that cuts your income does not make it easier,
  // and dividends (which click value does not include) do not make it harder.
  // Ending drops the event's boundaries as Move on does and the next `step` draws the next gap, at
  // this same time, from the same stream a natural end draws it from.
  const counterEvent = (state: GameState, derived: Derived, times: readonly number[]): GameState => {
    const event = state.activeEvent
    if (event === null) return state
    const landed = times.filter((t) => t >= event.startedAt).length
    if (landed === 0) return state
    const perClick = mul(derived.clickValue, fromNumber(derived.counterStrength))
    const counter = add(event.counter, mul(perClick, fromNumber(landed)))
    if (!gte(counter, mul(derived.locationIncomeBeforeEvents, fromNumber(event.counterFactor))))
      return deepFreeze({ ...state, activeEvent: { ...event, counter } })
    const ended = deepFreeze({
      ...state,
      activeEvent: null,
      eventsCountered: state.eventsCountered + 1,
      boundaries: state.boundaries.filter((b) => !EVENT_BOUNDARY_KINDS.includes(b.kind)),
    })
    return winCheck(emit(bumpRevision(ended), { type: 'eventCountered', at: state.time, id: event.id }), context())
  }

  const click = (state: GameState) => clickTrain(state, 1, state.time, 0)

  const clickBatch = (state: GameState, count: unknown, window: unknown) => {
    if (typeof count !== 'number' || !Number.isInteger(count) || count < 0 || count > MAX_BATCH)
      throw new StateError(`clickBatch count must be an integer from 0 to ${MAX_BATCH}`)
    if (typeof window !== 'number' || !Number.isFinite(window) || window < 0)
      throw new StateError('clickBatch window must be a finite number of seconds >= 0')
    if (count === 0) return { state, result: 'capped' as const }
    // The last click lands at state.time; spacing is window / count.
    const gap = window / count
    return clickTrain(state, count, state.time - window + gap, gap)
  }

  const applyOne = (state: GameState, action: Action): { state: GameState; result: ApplyResult } => {
    if (action === null || typeof action !== 'object') throw new StateError('an action must be an object')
    switch (action.type) {
      case 'setAttention':
        if (typeof action.on !== 'boolean') throw new StateError('setAttention needs a boolean')
        return {
          state: action.on === state.attention ? state : deepFreeze({ ...state, attention: action.on }),
          result: 'ok',
        }
      case 'buy':
        return buy(state, action.item)
      case 'click':
        return click(state)
      case 'clickBatch':
        return clickBatch(state, action.count, action.window)
      case 'moveOn':
        return moveOn(state)
      case 'buyDividend':
        return buyDividend(state, action.region, action.location)
      case 'buyFranchise':
        return buyFranchise(state, action.id)
      case 'buyNightShift':
        return buyNightShift(state)
      case 'claimWelcomeBack':
        return claimWelcomeBack(state, action.band)
      case 'claimBeforeYouGo':
        return claimBeforeYouGo(state, action.band)
      default:
        throw new StateError(`unknown action "${String((action as { type?: unknown }).type)}"`)
    }
  }

  // A refused action returns the same object and is left alone.
  const applyResult = (state: GameState, action: Action): { state: GameState; result: ApplyResult } => {
    const done = applyOne(state, action)
    return done.state === state ? done : { state: after(done.state, context()), result: done.result }
  }

  return {
    applyResult,
    apply: (state: GameState, action: Action): GameState => applyResult(state, action).state,
    buyable,
  }
}
