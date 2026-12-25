import { ZERO, encodeBig, fromNumber } from '../big/index.ts'
import type { GameConfig } from '../config/index.ts'
import { createRng } from '../rng/index.ts'
import { StateError } from './error.ts'
import { deepFreeze } from './freeze.ts'
import type { Boundary, DimensionScope, GameEvent, GameState } from './types.ts'

// The boundary kinds of rival events. Move on drops them and a save leaves them out, because the
// active event is never saved (architecture 8) and a restored state schedules afresh.
export const EVENT_BOUNDARY_KINDS: readonly string[] = ['eventStart', 'eventEnd']

// The boundary kinds of customers (Story 9.1), dropped as the events' are: the active customer is never saved either.
export const CUSTOMER_BOUNDARY_KINDS: readonly string[] = ['customerSpawn', 'customerLeave']

// The end of a Food critic's boost (Story 9.2). Not in CUSTOMER_BOUNDARY_KINDS: `prepare` reads that list to decide whether the
// spawn chain is running, and a boost outlives the customer that gave it.
export const CUSTOMER_BOOST_BOUNDARY_KINDS: readonly string[] = ['customerBoostEnd']

// What Move on, a settle and a save drop. A counter ending an event drops only the event's own kinds.
export const UNSAVED_BOUNDARY_KINDS: readonly string[] = [
  ...EVENT_BOUNDARY_KINDS,
  ...CUSTOMER_BOUNDARY_KINDS,
  ...CUSTOMER_BOOST_BOUNDARY_KINDS,
]

// Every key of GameState.dimensionScope. Phase 2's reset replaces the scope with `initialDimensionScope`; the type below
// fails to compile when a key is added to the scope and not listed here.
export const DIMENSION_SCOPE_KEYS = ['nightShift'] as const
type Unlisted = Exclude<keyof DimensionScope, (typeof DIMENSION_SCOPE_KEYS)[number]>
const scopeIsListed: [Unlisted] extends [never] ? true : never = true
void scopeIsListed
export const initialDimensionScope = (): DimensionScope => ({ nightShift: 0 })

export const initialState = (config: GameConfig, seed: number): GameState =>
  deepFreeze({
    seed,
    time: 0,
    pending: 0,
    revision: 0,
    cash: fromNumber(config.balance.START_CASH),
    shares: ZERO,
    sharesEarned: ZERO,
    owned: {},
    grillMaster: 0,
    clicks: 0,
    locationClicks: 0,
    eventsCountered: 0,
    customersServed: 0,
    cashEarned: ZERO,
    highestIncome: ZERO,
    achievements: [],
    familyCounts: {},
    clickTokens: config.balance.CLICK_BURST,
    clickTokenAt: 0,
    region: 0,
    location: 0,
    arrivedAt: 0,
    win: null,
    conquered: [],
    endOfSlice: false,
    dividendLevels: {},
    franchiseLevels: {},
    dimensionScope: initialDimensionScope(),
    welcomeBack: null,
    minigameReadyAt: 0,
    beforeYouGo: null,
    activeEvent: null,
    customer: null,
    offlineSession: null,
    customerBoost: null,
    boundaries: [],
    rng: createRng(seed).snapshot(),
    debugUsed: false,
    attention: false,
    outbox: [],
  })

export const dividendKey = (region: number, location: number): string => `${region}.${location}`

export const bumpRevision = (state: GameState): GameState => deepFreeze({ ...state, revision: state.revision + 1 })

export const schedule = (state: GameState, boundary: Boundary): GameState => {
  if (!Number.isFinite(boundary.at) || typeof boundary.kind !== 'string') {
    throw new StateError('a boundary needs a finite time and a kind')
  }
  let index = state.boundaries.length
  while (index > 0 && state.boundaries[index - 1]!.at > boundary.at) index--
  const boundaries = [
    ...state.boundaries.slice(0, index),
    { at: boundary.at, kind: boundary.kind },
    ...state.boundaries.slice(index),
  ]
  return deepFreeze({ ...state, boundaries })
}

export const emit = (state: GameState, event: GameEvent): GameState =>
  deepFreeze({ ...state, outbox: [...state.outbox, event] })

// Pure: returns the events and a state with an empty outbox, so the runtime sees each once.
export const drainOutbox = (state: GameState): { state: GameState; events: readonly GameEvent[] } => ({
  state: state.outbox.length === 0 ? state : deepFreeze({ ...state, outbox: [] }),
  events: state.outbox,
})

// JSON-clean form of the save payload; `core/save` wraps it and reads it back. Leaves
// out what architecture 6.1 and 8 mark as not saved: outbox, attention, revision.
export const serializeState = (state: GameState) => ({
  seed: state.seed,
  time: state.time,
  pending: state.pending,
  cash: encodeBig(state.cash),
  shares: encodeBig(state.shares),
  sharesEarned: encodeBig(state.sharesEarned),
  owned: { ...state.owned },
  grillMaster: state.grillMaster,
  clicks: state.clicks,
  locationClicks: state.locationClicks,
  eventsCountered: state.eventsCountered,
  customersServed: state.customersServed,
  cashEarned: encodeBig(state.cashEarned),
  highestIncome: encodeBig(state.highestIncome),
  achievements: [...state.achievements],
  familyCounts: { ...state.familyCounts },
  region: state.region,
  location: state.location,
  arrivedAt: state.arrivedAt,
  win: state.win === null ? null : { heldSince: state.win.heldSince, peakShare: state.win.peakShare },
  conquered: state.conquered.map((c) => ({ ...c })),
  endOfSlice: state.endOfSlice,
  dividendLevels: { ...state.dividendLevels },
  franchiseLevels: { ...state.franchiseLevels },
  dimensionScope: { ...state.dimensionScope },
  // The welcome-back record is left out on purpose: an unclaimed offer is dropped on a load (Story 6.3).
  minigameReadyAt: state.minigameReadyAt,
  beforeYouGo:
    state.beforeYouGo === null ? null : { band: state.beforeYouGo.band, fraction: state.beforeYouGo.fraction },
  boundaries: state.boundaries
    .filter((b) => !UNSAVED_BOUNDARY_KINDS.includes(b.kind))
    .map((b) => ({ at: b.at, kind: b.kind })),
  rng: state.rng,
  debugUsed: state.debugUsed,
})
