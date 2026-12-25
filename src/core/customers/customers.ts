import type { GameConfig } from '../config/index.ts'
import type { Rng } from '../rng/index.ts'
import { NO_CONTEXT } from '../state/context.ts'
import type { ContextSource } from '../state/context.ts'
import { deepFreeze } from '../state/freeze.ts'
import { CUSTOMER_BOUNDARY_KINDS, emit, schedule } from '../state/state.ts'
import type { BoundaryHandler } from '../state/step.ts'
import type { ActiveCustomer, CustomerType, Derived, DeriveContext, GameState } from '../state/types.ts'

// What `timeScale` multiplies the stay by (Relaxed timing, D19). A supplier, like entitlements, because the setting lives in
// the shell and can change while the game runs.
export type TimeScale = () => number

// Weight order is draw order: a draw below the critic's share of the total is a Food critic.
const TYPES: readonly CustomerType[] = ['food-critic', 'bulk-order']

// Customers (GDD "Customers"), a chain of boundaries like the rival events'. A spawn picks the type and the next gap from
// the `customers` stream, and sets the customer and its leaving time; a leave clears it. One customer is present at a
// time, because the next spawn never falls before the leaving.
export const createCustomers = (
  config: GameConfig,
  derive: (state: GameState, ctx: DeriveContext) => Derived,
  timeScale: TimeScale,
  context: ContextSource = NO_CONTEXT,
) => {
  const { CUSTOMER_INTERVAL, CUSTOMER_STAY_SECONDS, CUSTOMER_WEIGHT_CRITIC, CUSTOMER_WEIGHT_BULK } = config.balance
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
    const stayFor = stay()
    const type = rng.stream('customers').next() * total < CUSTOMER_WEIGHT_CRITIC ? TYPES[0]! : TYPES[1]!
    const next = gap(state, rng)
    const leavesAt = state.time + stayFor
    const customer: ActiveCustomer = { type, arrivedAt: state.time, leavesAt }
    // The leaving is scheduled first, so at a tie it fires before the spawn that follows it.
    const present = schedule(deepFreeze({ ...state, customer }), { at: leavesAt, kind: 'customerLeave' })
    const scheduled = schedule(present, { at: Math.max(state.time + next, leavesAt), kind: 'customerSpawn' })
    return emit(scheduled, { type: 'customerArrived', at: state.time, id: type })
  }

  // Dismissal removes its own leaving boundary, but one that is left over must not clear a customer it was not made for.
  const customerLeave: BoundaryHandler = (state) =>
    state.customer === null || state.customer.leavesAt > state.time ? state : deepFreeze({ ...state, customer: null })

  // Runs at the start of every step: while the game is open and no customer is present or scheduled, draw the first gap.
  // This is how customers begin, and how they resume after a hidden spawn was dropped, Move on or a settle cleared them.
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

  return {
    handlers: { customerSpawn, customerLeave } as Readonly<Record<string, BoundaryHandler>>,
    prepare,
    dismiss,
  }
}
