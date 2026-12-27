import type { GameConfig } from '../config/index.ts'
import type { Rng } from '../rng/index.ts'
import { NO_CONTEXT } from '../state/context.ts'
import type { ContextSource } from '../state/context.ts'
import { deepFreeze } from '../state/freeze.ts'
import { add, fromNumber, mul } from '../big/index.ts'
import { StateError } from '../state/error.ts'
import { CUSTOMER_BOUNDARY_KINDS, CUSTOMER_BOOST_BOUNDARY_KINDS, bumpRevision, emit, schedule } from '../state/state.ts'
import type { BoundaryHandler } from '../state/step.ts'
import type { ActiveCustomer, CustomerType, Derived, DeriveContext, GameState } from '../state/types.ts'

// What `timeScale` multiplies the stay by (Relaxed timing, D19). A supplier, like entitlements, because the setting lives in
// the shell and can change while the game runs.
export type TimeScale = () => number
// Whether a customer waits until it is served or dismissed (the Timing setting's Customers wait level, D36, WCAG 2.2.1). Read at
// each arrival, like the time scale, so a change applies to the next customer.
export type CustomersWait = () => boolean

const TYPES: readonly CustomerType[] = ['food-critic', 'bulk-order']

// Customers (GDD "Customers"), a chain of boundaries like the rival events'. A spawn picks the type and the next gap from
// the `customers` stream, and sets the customer and its leaving time; a leave clears it. One customer is present at a
// time, because the next spawn never falls before the leaving.
export const createCustomers = (
  config: GameConfig,
  derive: (state: GameState, ctx: DeriveContext) => Derived,
  timeScale: TimeScale,
  context: ContextSource = NO_CONTEXT,
  customersWait: CustomersWait = () => false,
) => {
  const {
    CUSTOMER_INTERVAL,
    CUSTOMER_STAY_SECONDS,
    CUSTOMER_WEIGHT_CRITIC,
    CUSTOMER_WEIGHT_BULK,
    CUSTOMER_CRITIC_FREE_MULTIPLIER,
    CUSTOMER_CRITIC_FREE_SECONDS,
    CUSTOMER_BULK_FREE_SECONDS,
    CUSTOMER_CRITIC_BIG_MULTIPLIER,
    CUSTOMER_CRITIC_BIG_SECONDS,
    CUSTOMER_BULK_BIG_SECONDS,
    MINIGAME_REWARD_CAP,
  } = config.balance
  const total = CUSTOMER_WEIGHT_CRITIC + CUSTOMER_WEIGHT_BULK

  // Uniform in [0.5, 1.5] x the interval, as D26 does for events, so the mean is the interval. Open Late and the Condiment
  // Station signature arrive through the multiplier.
  const gap = (state: GameState, rng: Rng): number =>
    (0.5 + rng.stream('customers').next()) * CUSTOMER_INTERVAL * derive(state, context()).customerIntervalMultiplier

  const stay = (): number => {
    const scale = timeScale()
    // A wiring fault, not a default to paper over: a stay of 0 or NaN would drop or pin every customer.
    if (typeof scale !== 'number' || !Number.isFinite(scale) || scale <= 0)
      throw new TypeError('the time scale supplier must return a finite number above 0')
    return CUSTOMER_STAY_SECONDS * scale
  }

  const customerSpawn: BoundaryHandler = (state, _boundary, rng) => {
    // A spawn that falls due while the game is hidden is dropped, not delayed: nothing is rescheduled, and `prepare` draws
    // a fresh gap once `attention` returns. One that finds a customer present (it cannot, but a stray one must not stack)
    // is dropped the same way.
    if (!state.attention || state.customer !== null) return state
    // First, so a bad supplier throws before any draw and leaves the stream where state.rng has it.
    const waits = customersWait()
    const stayFor = waits ? Number.POSITIVE_INFINITY : stay()
    const type = rng.stream('customers').next() * total < CUSTOMER_WEIGHT_CRITIC ? TYPES[0]! : TYPES[1]!
    if (waits) {
      // No leaving and no next spawn: `prepare` draws a fresh gap once the customer is served or dismissed, so one customer is
      // present at a time and the gap is measured from that moment.
      const customer: ActiveCustomer = { type, arrivedAt: state.time, leavesAt: stayFor }
      return emit(deepFreeze({ ...state, customer }), { type: 'customerArrived', at: state.time, id: type })
    }
    const next = gap(state, rng)
    const leavesAt = state.time + stayFor
    const customer: ActiveCustomer = { type, arrivedAt: state.time, leavesAt }
    // The leaving is scheduled first, so at a tie it fires before the spawn that follows it.
    const present = schedule(deepFreeze({ ...state, customer }), { at: leavesAt, kind: 'customerLeave' })
    const scheduled = schedule(present, { at: Math.max(state.time + next, leavesAt), kind: 'customerSpawn' })
    return emit(scheduled, { type: 'customerArrived', at: state.time, id: type })
  }

  // Dismissal removes its own leaving boundary, but one that is left over must not clear a customer it was not made for.
  // A customer at the Sausage Catch table has no leaving; a stray one must not clear it.
  const customerLeave: BoundaryHandler = (state) =>
    state.customer === null || state.customer.session !== undefined || state.customer.leavesAt > state.time
      ? state
      : deepFreeze({ ...state, customer: null })

  // Customers begin here, and resume after a hidden spawn was dropped or Move on or a settle cleared them.
  const prepare = (state: GameState, rng: Rng): GameState => {
    if (!state.attention || state.customer !== null) return state
    if (state.boundaries.some((b) => CUSTOMER_BOUNDARY_KINDS.includes(b.kind))) return state
    return schedule(state, { at: state.time + gap(state, rng), kind: 'customerSpawn' })
  }

  const dismiss = (state: GameState): GameState =>
    state.customer === null
      ? state
      : deepFreeze({
          ...state,
          customer: null,
          boundaries: state.boundaries.filter((b) => b.kind !== 'customerLeave'),
        })

  // A serve removes the old end before it schedules the new one, so no stale end arises in play; this guards a crafted or
  // loaded state, where an early end must not cut short a boost it was not made for.
  const customerBoostEnd: BoundaryHandler = (state) =>
    state.customerBoost === null || state.customerBoost.endsAt > state.time
      ? state
      : deepFreeze({ ...state, customerBoost: null })

  // What a reward is, before it is paid: a Food critic's boost (a multiplier for some seconds) or a Bulk order's seconds of
  // income. The free and the bigger rewards differ only in these numbers.
  type Grant = { readonly multiplier: number | null; readonly seconds: number }

  // The bigger reward at a band fraction (GDD D18): the multiplier scales as `1 + (m - 1) * cap * f` for the same duration, a
  // Cash lump scales linearly, and neither falls below the free reward's.
  const bigGrant = (type: CustomerType, fraction: number): Grant => {
    const scale = MINIGAME_REWARD_CAP * fraction
    if (type === 'bulk-order')
      return { multiplier: null, seconds: Math.max(CUSTOMER_BULK_FREE_SECONDS, CUSTOMER_BULK_BIG_SECONDS * scale) }
    if (type !== 'food-critic') throw new StateError(`no bigger reward for customer type "${String(type)}"`)
    return {
      multiplier: Math.max(CUSTOMER_CRITIC_FREE_MULTIPLIER, 1 + (CUSTOMER_CRITIC_BIG_MULTIPLIER - 1) * scale),
      seconds: Math.max(CUSTOMER_CRITIC_FREE_SECONDS, CUSTOMER_CRITIC_BIG_SECONDS),
    }
  }
  const freeGrant = (type: CustomerType): Grant =>
    type === 'bulk-order'
      ? { multiplier: null, seconds: CUSTOMER_BULK_FREE_SECONDS }
      : { multiplier: CUSTOMER_CRITIC_FREE_MULTIPLIER, seconds: CUSTOMER_CRITIC_FREE_SECONDS }

  // Pays a reward. Everything happens in this one state change, so a serve is counted once and never without its reward; the
  // caller runs the win check on the result. A Food critic's boost pays no currency and changes income, so the revision
  // bumps; a Bulk order pays Cash only, from the income at the moment of the serve.
  const pay = (state: GameState, grant: Grant): GameState => {
    const customer = state.customer
    if (customer === null) return state
    const served = {
      ...state,
      customer: null,
      customersServed: state.customersServed + 1,
      boundaries: state.boundaries.filter((b) => b.kind !== 'customerLeave'),
    }
    if (customer.type === 'bulk-order') {
      const lump = mul(derive(state, context()).incomePerSecond, fromNumber(grant.seconds))
      return deepFreeze({ ...served, cash: add(state.cash, lump), cashEarned: add(state.cashEarned, lump) })
    }
    // A new type must be given its reward on purpose, not the critic's by falling through.
    if (customer.type !== 'food-critic')
      throw new StateError(`no free reward for customer type "${String(customer.type)}"`)
    // A weaker new boost never replaces a stronger running one: that one stays until its own end (GDD D30, OD17). An equal or
    // stronger one replaces it.
    const running = state.customerBoost
    if (running !== null && running.endsAt > state.time && running.multiplier > grant.multiplier!)
      return deepFreeze(served)
    const endsAt = state.time + grant.seconds
    // A second critic refreshes the boost rather than stacking it, so its old end must not cut the new one short.
    const boosted = {
      ...served,
      customerBoost: { multiplier: grant.multiplier!, endsAt },
      boundaries: served.boundaries.filter((b) => !CUSTOMER_BOOST_BOUNDARY_KINDS.includes(b.kind)),
    }
    return bumpRevision(schedule(deepFreeze(boosted), { at: endsAt, kind: 'customerBoostEnd' }))
  }

  const serve = (state: GameState): GameState =>
    state.customer === null ? state : pay(state, freeGrant(state.customer.type))

  // The bigger reward, for a band the core resolved from a finished session's score. The caller starts the cooldown.
  const claim = (state: GameState, fraction: number): GameState =>
    state.customer === null ? state : pay(state, bigGrant(state.customer.type, fraction))

  // OD6: the stay stops while the session is open. The leaving is dropped and what is left of the stay is kept, so closing
  // the session unpaid gives the customer the rest of its stay, and the paused game costs the player none of it.
  const openSession = (state: GameState, gameId: string, seed: number): GameState => {
    const customer = state.customer
    if (customer === null) return state
    const remaining = Math.max(0, customer.leavesAt - state.time)
    return deepFreeze({
      ...state,
      customer: { ...customer, session: { gameId, seed, remaining } },
      boundaries: state.boundaries.filter((b) => b.kind !== 'customerLeave'),
    })
  }

  const endSession = (state: GameState): GameState => {
    const customer = state.customer
    if (customer === null || customer.session === undefined) return state
    const { session: held, ...rest } = customer
    const leavesAt = state.time + held.remaining
    // `remaining` is Infinity for a waiting customer, so there is no leaving to schedule.
    if (!Number.isFinite(leavesAt))
      return deepFreeze({ ...state, customer: { ...rest, leavesAt: Number.POSITIVE_INFINITY } })
    return schedule(deepFreeze({ ...state, customer: { ...rest, leavesAt } }), { at: leavesAt, kind: 'customerLeave' })
  }

  return {
    handlers: { customerSpawn, customerLeave, customerBoostEnd } as Readonly<Record<string, BoundaryHandler>>,
    prepare,
    dismiss,
    serve,
    claim,
    bigGrant,
    openSession,
    endSession,
  }
}
