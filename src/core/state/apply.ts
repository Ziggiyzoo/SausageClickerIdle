import { ZERO, add, fromNumber, gt, gte, mul, sub } from '../big/index.ts'
import { GRILL_MASTER_ID } from '../config/index.ts'
import type { GameConfig } from '../config/index.ts'
import { StateError } from './error.ts'
import { createFranchise } from './franchise.ts'
import { deepFreeze } from './freeze.ts'
import { createBands } from '../rewards/bands.ts'
import { restoreRng } from '../rng/index.ts'
import type { Rng } from '../rng/index.ts'
import { createDominance } from '../rival/dominance.ts'
import { NO_CONTEXT } from './context.ts'
import type { ContextSource } from './context.ts'
import { BUY_AMOUNTS, createBulk } from './bulk.ts'
import type { BuyAmount } from './bulk.ts'
import { endCountered } from './countered.ts'
import { createMilestones } from './milestone.ts'
import { createMoveOn } from './moveon.ts'
import type { MoveOnResult } from './moveon.ts'
import { bumpRevision, dividendKey, emit } from './state.ts'
import type { Conquered, Derived, DeriveContext, GameState, OfflineRoute, WinCheck } from './types.ts'

// `buy` takes an `amount` of 1 (the default), 10, 100 or `max`; all but 1 need the achievement that unlocks bulk-buy
// (Story 8.5). `setAttention` is how the runtime reports the lifecycle. A click counts only if the bucket has a
// token. `clickBatch` is a train of `count` clicks evenly spaced over the `window` seconds that end
// at state.time (a harness bot steps the window, then dispatches the batch).
export type Action =
  | { readonly type: 'setAttention'; readonly on: boolean }
  | { readonly type: 'buy'; readonly item: string; readonly amount?: BuyAmount }
  | { readonly type: 'click' }
  | { readonly type: 'clickBatch'; readonly count: number; readonly window: number }
  | { readonly type: 'moveOn' }
  | { readonly type: 'buyDividend'; readonly region: number; readonly location: number }
  | { readonly type: 'buyFranchise'; readonly id: string }
  | { readonly type: 'buyNightShift' }
  | { readonly type: 'startOfflineGame'; readonly route: OfflineRoute; readonly gameId: string }
  | { readonly type: 'claimOfflineGame'; readonly gameId: string; readonly score: number }
  | { readonly type: 'endOfflineGame' }
  | { readonly type: 'dismissWelcomeBack' }
  | { readonly type: 'dismissCustomer' }
  | { readonly type: 'serveCustomer' }
  | { readonly type: 'startCustomerGame'; readonly gameId: string }
  | { readonly type: 'claimCustomerGame'; readonly gameId: string; readonly score: number }
  | { readonly type: 'endCustomerGame' }

// Why an action changed nothing. Only actions that can fail in play report one. `locked` is a buy of an item outside
// the reached regions' `itemIds`. `notUnlocked` is a buy amount above 1 before bulk-buy is unlocked. Move on reports
// `notWon` at any unwon location and `noNext` at the won final location of `dimensionUnlockRegion`, where there is no destination.
// A dividend upgrade is `unknown` for a place outside the config or a payload that is not two integers, `notConquered` for a place that pays
// no dividend (not conquered, or the one being played), `maxed` at DIVIDEND_CAP, and `insufficient` while the price is 0
// (no income now and none recorded: an unpriced upgrade). The two offline rewards (Story 9.6) are claimed from a finished session, as a customer's bigger reward
// is: `startOfflineGame` opens it for a route (`welcomeBack` or `beforeYouGo`) and a game, and is `noOffer` with no pending
// welcome-back record, `claimed` when that offer was taken or a boost already waits for the next absence, `emptyOffer` for a
// welcome-back that earned no Cash (owner decision OD10), `cooldown` while the shared mini-game cooldown runs and `inSession`
// while any session is open, a customer's or an offline one. `claimOfflineGame` takes the game and the score the host produced,
// never a band, and pays by the route the session was opened for; it is `noSession` with none open and `unknown` for another
// game or a score that is not a finite number of at least 0. `endOfflineGame` closes the session unpaid. `dismissWelcomeBack` (Story 10.5,
// the screen's Close) clears the record, claimed or not: `noOffer` with none, `inSession` while the game played for it is open. Dismissing a customer is `noCustomer` when none is present (Story 9.1); so is taking its free reward (Story 9.2).
// The bigger reward (Story 9.5): `startCustomerGame` opens a session for the present customer and is `unknown` for a game that is
// not in the config, `inSession` when any session is open (the customer's, or an offline one), `cooldown` as above. `claimCustomerGame` takes the game and the score the host
// produced, never a band: `noSession` with none open, `unknown` for another game or a score that is not a finite number of at
// least 0. `endCustomerGame` closes the session unpaid. Take, Dismiss and a second start are `inSession` while one is open.
export type ApplyResult =
  | 'ok'
  | 'insufficient'
  | 'unknown'
  | 'locked'
  | 'notUnlocked'
  | 'capped'
  | 'notConquered'
  | 'maxed'
  | 'noOffer'
  | 'emptyOffer'
  | 'claimed'
  | 'cooldown'
  | 'noCustomer'
  | 'noSession'
  | 'inSession'
  | MoveOnResult

// A session seed is an integer in [0, 2^32), which the host's `createSession` requires.
const SEED_RANGE = 2 ** 32
// Payload bound (ASVS 2.2.1): a batch loops once per click, so an absurd count must not hang the core.
export const MAX_BATCH = 1_000_000
// Float slack so a token that arrives "exactly" on a boundary is not lost to rounding. It cannot
// add a click: the shortfall is repaid by the next refill, so the long-run bound is unchanged.
const TOKEN_EPSILON = 1e-9
// A bulk purchase may cross a milestone for every few levels, and `max` has no other bound, so at most this many
// identical notifications are queued. The multiplier counts every milestone crossed, since it is level arithmetic; only
// the notification stops.
export const MAX_MILESTONE_EVENTS = 1000

export type CustomerGame = {
  readonly claim: (state: GameState, fraction: number) => GameState
  readonly open: (state: GameState, gameId: string, seed: number) => GameState
  readonly end: (state: GameState) => GameState
}
const NO_CUSTOMER_GAME: CustomerGame = { claim: (state) => state, open: (state) => state, end: (state) => state }

// The runtime has already stepped the core to now (architecture 7.1). `live` is the generator an action that draws from a
// stream shares with `step`.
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
  bulkBuyUnlocked: (state: GameState) => boolean = () => false,
  dismissCustomer: (state: GameState) => GameState = (state) => state,
  serveCustomer: (state: GameState) => GameState = (state) => state,
  customerGame: CustomerGame = NO_CUSTOMER_GAME,
) => {
  const milestones = createMilestones(config)
  const bulk = createBulk(config)
  const moveOn = createMoveOn(config, conquer, derive, context)
  const franchise = createFranchise(config)
  const bands = createBands(config)
  const { MINIGAME_COOLDOWN, MINIGAME_REWARD_CAP } = config.balance
  const known = new Set([...config.items.map((item) => item.id), GRILL_MASTER_ID])

  // Each shop keeps earlier equipment available while enforcing the region unlock for future equipment.
  const reachedItems: string[] = [GRILL_MASTER_ID]
  const shops = config.regions.map(({ itemIds }) => {
    reachedItems.push(...itemIds)
    return Object.freeze([...reachedItems])
  })
  const buyable = (state: GameState): readonly string[] => {
    const shop = shops[state.region]
    // A region outside the config is a corrupt state, not an empty shop (ASVS 2.2.1).
    if (shop === undefined) throw new StateError(`no region at index ${String(state.region)}`)
    return shop
  }

  // A failed buy returns the same state object, so callers can test for "nothing happened" by identity.
  // The amount is untrusted too: only the four listed values reach the code below (a partial amount is never bought).
  const buy = (state: GameState, item: unknown, amount: unknown): { state: GameState; result: ApplyResult } => {
    // Payloads are untrusted (ASVS 2.2.1): a Set lookup on a string cannot reach the prototype.
    if (typeof item !== 'string' || !known.has(item)) return { state, result: 'unknown' }
    if (!buyable(state).includes(item)) return { state, result: 'locked' }
    const wanted = amount === undefined ? 1 : BUY_AMOUNTS.find((a) => a === amount)
    if (wanted === undefined) return { state, result: 'unknown' }
    if (wanted !== 1 && !bulkBuyUnlocked(state)) return { state, result: 'notUnlocked' }
    const first = derive(state, context()).itemCosts[item]!
    const level =
      item === GRILL_MASTER_ID ? state.grillMaster : Object.hasOwn(state.owned, item) ? state.owned[item]! : 0
    // A save holds a level as a safe integer (security.md input integrity), so none past it is bought.
    const room = Number.MAX_SAFE_INTEGER - level
    if (room < (wanted === 'max' ? 1 : wanted)) return { state, result: 'capped' }
    const count = wanted === 'max' ? bulk.affordable(first, state.cash, room) : wanted
    if (count === 0) return { state, result: 'insufficient' }
    const cost = bulk.cost(first, count)
    if (!gte(state.cash, cost)) return { state, result: 'insufficient' }
    const paid = { ...state, cash: sub(state.cash, cost) }
    const reached = level + count
    const bought = deepFreeze(
      item === GRILL_MASTER_ID
        ? { ...paid, grillMaster: reached }
        : { ...paid, owned: { ...state.owned, [item]: reached } },
    )
    // Same revision bump as the buy, so derive sees the new multiplier at once.
    const next = emit(bumpRevision(bought), { type: 'buy', at: state.time })
    // One update for all the milestones: emitting each would copy and freeze the outbox every time.
    const crossed = Math.min(milestones.crossed(level, reached), MAX_MILESTONE_EVENTS)
    const events = Array.from({ length: crossed }, () => ({ type: 'milestone' as const, at: state.time }))
    const noted = crossed === 0 ? next : deepFreeze({ ...next, outbox: [...next.outbox, ...events] })
    return { state: winCheck(noted, context()), result: 'ok' }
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
    // With no income now and none recorded (a new game) the cost is 0: refuse rather than give it away.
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

  // What an offer needs before a game opens for it and again before it pays, in the order a refusal is reported. One cooldown
  // serves all three reward routes (owner decision OD5), so a claim on one starts it for the others.
  const offerRefusal = (state: GameState, route: OfflineRoute): ApplyResult | null => {
    if (route === 'welcomeBack') {
      const offer = state.welcomeBack
      if (offer === null) return 'noOffer'
      if (offer.claimed) return 'claimed'
      // A claim of nothing would pay nothing and still burn the cooldown (owner decision OD10).
      if (!gt(offer.summary.cashEarned, ZERO)) return 'emptyOffer'
    } else if (state.beforeYouGo !== null) {
      // Checked before the cooldown, so a second claim reads as claimed, not as too soon.
      return 'claimed'
    }
    return state.time < state.minigameReadyAt ? 'cooldown' : null
  }

  // Cash only for the x2, so no revision bump (derive does not read it). The boost is read by derive, so it bumps.
  const payOffline = (state: GameState, route: OfflineRoute, gameId: string, score: number): GameState => {
    const band = bands.resolveBand(gameId, score)
    const fraction = bands.fractionOf(band)!
    const cooldown = { offlineSession: null, minigameReadyAt: state.time + MINIGAME_COOLDOWN }
    if (route === 'beforeYouGo')
      return bumpRevision(deepFreeze({ ...state, ...cooldown, beforeYouGo: { band, fraction } }))
    const offer = state.welcomeBack!
    const bonus = mul(offer.summary.cashEarned, fromNumber(MINIGAME_REWARD_CAP * fraction))
    return deepFreeze({
      ...state,
      ...cooldown,
      cash: add(state.cash, bonus),
      cashEarned: add(state.cashEarned, bonus),
      welcomeBack: { ...offer, claimed: true, bonus },
    })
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
      locationClicks: state.locationClicks + times.length,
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
    return winCheck(endCountered(state), context())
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

  // The session's seed comes from the `minigame` stream, which lives in state.rng. A caller with a live generator passes it, so
  // it stays in step with the state as `step` requires; without one the stream is restored from the state, which gives the
  // same seed.
  const drawSeed = (state: GameState, live: Rng | undefined): { seed: number; rng: GameState['rng'] } => {
    if (live !== undefined && JSON.stringify(live.snapshot()) !== JSON.stringify(state.rng))
      throw new StateError('rng does not match state.rng')
    const rng = live ?? restoreRng(state.rng)
    const seed = Math.floor(rng.stream('minigame').next() * SEED_RANGE)
    return { seed, rng: rng.snapshot() }
  }

  const startOfflineGame = (
    state: GameState,
    route: unknown,
    gameId: unknown,
    live: Rng | undefined,
  ): { state: GameState; result: ApplyResult } => {
    // Untrusted input (ASVS 2.2.1): the route and the game are checked before either is used as a key.
    if ((route !== 'welcomeBack' && route !== 'beforeYouGo') || !bands.hasGame(gameId))
      return { state, result: 'unknown' }
    // One session at a time over all three routes: a claim on one route can then never block the game that is open.
    if (state.offlineSession !== null || state.customer?.session !== undefined) return { state, result: 'inSession' }
    const refusal = offerRefusal(state, route)
    if (refusal !== null) return { state, result: refusal }
    const drawn = drawSeed(state, live)
    return {
      state: deepFreeze({ ...state, offlineSession: { route, gameId, seed: drawn.seed }, rng: drawn.rng }),
      result: 'ok',
    }
  }

  const claimOfflineGame = (
    state: GameState,
    action: { readonly gameId?: unknown; readonly score?: unknown },
  ): { state: GameState; result: ApplyResult } => {
    const session = state.offlineSession
    if (session === null) return { state, result: 'noSession' }
    const { gameId, score } = action
    if (gameId !== session.gameId || typeof score !== 'number' || !Number.isFinite(score) || score < 0)
      return { state, result: 'unknown' }
    const refusal = offerRefusal(state, session.route)
    if (refusal !== null) return { state, result: refusal }
    return { state: payOffline(state, session.route, session.gameId, score), result: 'ok' }
  }

  const endOfflineGame = (state: GameState): { state: GameState; result: ApplyResult } =>
    state.offlineSession === null
      ? { state, result: 'noSession' }
      : { state: deepFreeze({ ...state, offlineSession: null }), result: 'ok' }

  // Forfeits an unclaimed x2 on purpose: the player closed the screen that offered it. The game played for that offer must
  // finish first, or its claim would pay a record that was gone.
  const dismissWelcomeBack = (state: GameState): { state: GameState; result: ApplyResult } => {
    if (state.welcomeBack === null) return { state, result: 'noOffer' }
    if (state.offlineSession?.route === 'welcomeBack') return { state, result: 'inSession' }
    return { state: deepFreeze({ ...state, welcomeBack: null }), result: 'ok' }
  }

  const startCustomerGame = (
    state: GameState,
    gameId: unknown,
    live: Rng | undefined,
  ): { state: GameState; result: ApplyResult } => {
    if (!bands.hasGame(gameId)) return { state, result: 'unknown' }
    const customer = state.customer
    if (customer === null) return { state, result: 'noCustomer' }
    if (customer.session !== undefined || state.offlineSession !== null) return { state, result: 'inSession' }
    if (state.time < state.minigameReadyAt) return { state, result: 'cooldown' }
    const drawn = drawSeed(state, live)
    return { state: deepFreeze({ ...customerGame.open(state, gameId, drawn.seed), rng: drawn.rng }), result: 'ok' }
  }

  // The band comes from the score through the config's table: the caller never names one (ASVS 2.2.1 for the payload).
  const claimCustomerGame = (
    state: GameState,
    action: { readonly gameId?: unknown; readonly score?: unknown },
  ): { state: GameState; result: ApplyResult } => {
    const customer = state.customer
    if (customer === null) return { state, result: 'noCustomer' }
    const session = customer.session
    if (session === undefined) return { state, result: 'noSession' }
    const { gameId, score } = action
    if (gameId !== session.gameId || typeof score !== 'number' || !Number.isFinite(score) || score < 0)
      return { state, result: 'unknown' }
    if (state.time < state.minigameReadyAt) return { state, result: 'cooldown' }
    const fraction = bands.fractionOf(bands.resolveBand(session.gameId, score))!
    const paid = customerGame.claim(state, fraction)
    // The win check runs on the paid state, as for a free serve: a boost does not feed share, so it only catches a win already due.
    return {
      state: winCheck(deepFreeze({ ...paid, minigameReadyAt: state.time + MINIGAME_COOLDOWN }), context()),
      result: 'ok',
    }
  }

  const endCustomerGame = (state: GameState): { state: GameState; result: ApplyResult } => {
    if (state.customer === null) return { state, result: 'noCustomer' }
    if (state.customer.session === undefined) return { state, result: 'noSession' }
    return { state: customerGame.end(state), result: 'ok' }
  }

  const applyOne = (state: GameState, action: Action, live?: Rng): { state: GameState; result: ApplyResult } => {
    if (action === null || typeof action !== 'object') throw new StateError('an action must be an object')
    switch (action.type) {
      case 'setAttention':
        if (typeof action.on !== 'boolean') throw new StateError('setAttention needs a boolean')
        return {
          state: action.on === state.attention ? state : deepFreeze({ ...state, attention: action.on }),
          result: 'ok',
        }
      case 'buy':
        return buy(state, action.item, action.amount)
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
      case 'startOfflineGame':
        return startOfflineGame(state, action.route, action.gameId, live)
      case 'claimOfflineGame':
        return claimOfflineGame(state, action)
      case 'endOfflineGame':
        return endOfflineGame(state)
      case 'dismissWelcomeBack':
        return dismissWelcomeBack(state)
      case 'dismissCustomer': {
        if (state.customer === null) return { state, result: 'noCustomer' }
        if (state.customer.session !== undefined) return { state, result: 'inSession' }
        return { state: dismissCustomer(state), result: 'ok' }
      }
      case 'serveCustomer': {
        if (state.customer === null) return { state, result: 'noCustomer' }
        if (state.customer.session !== undefined) return { state, result: 'inSession' }
        // Share ignores the boost (Derived.incomeBeforeBoost), so this catches a win already due, on the serve's own state.
        return { state: winCheck(serveCustomer(state), context()), result: 'ok' }
      }
      case 'startCustomerGame':
        return startCustomerGame(state, action.gameId, live)
      case 'claimCustomerGame':
        return claimCustomerGame(state, action)
      case 'endCustomerGame':
        return endCustomerGame(state)
      default:
        throw new StateError(`unknown action "${String((action as { type?: unknown }).type)}"`)
    }
  }

  const applyResult = (state: GameState, action: Action, live?: Rng): { state: GameState; result: ApplyResult } => {
    const done = applyOne(state, action, live)
    return done.state === state ? done : { state: after(done.state, context()), result: done.result }
  }

  return {
    applyResult,
    apply: (state: GameState, action: Action, live?: Rng): GameState => applyResult(state, action, live).state,
    buyable,
  }
}
