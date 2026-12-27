// Story 10.6, AC 1 (D36, WCAG 2.2.1): under the Customers wait level a customer stays until it is served or dismissed, and the
// next one arrives a fresh gap after that. The customer is never saved, so SCHEMA_VERSION stays 4. Core tests may not import
// src/data, so the balance is the tiny config's (interval 180 s, stay 15 s).
import { describe, expect, it } from 'vitest'
import { tinyConfig } from '../config/fixture.ts'
import { createCore, drainOutbox, restoreRng } from '../index.ts'
import type { Core, GameState } from '../index.ts'

const attended = (core: Core, seed = 1): GameState =>
  core.apply(core.initialState(seed), { type: 'setAttention', on: true })
const untilCustomer = (core: Core, from: GameState) => {
  const rng = restoreRng(from.rng)
  let state = from
  for (let i = 0; i < 20_000 && state.customer === null; i++) state = drainOutbox(core.step(state, 1, rng)).state
  return { state, rng }
}
const kinds = (state: GameState) => state.boundaries.filter((b) => b.kind.startsWith('customer')).map((b) => b.kind)

const waiting = createCore(
  tinyConfig(),
  {},
  {},
  undefined,
  undefined,
  () => 1,
  () => true,
)
const standard = createCore(tinyConfig())
const { CUSTOMER_STAY_SECONDS: STAY, CUSTOMER_INTERVAL: INTERVAL } = standard.config.balance

describe('Customers wait (Story 10.6, AC 1, D36)', () => {
  it('schedules no customerLeave and no next spawn when a customer arrives, and the customer never leaves by itself', () => {
    const { state, rng } = untilCustomer(waiting, attended(waiting))
    expect(state.customer).not.toBeNull()
    expect(kinds(state)).toEqual([])
    let later = state
    for (let i = 0; i < 3 * INTERVAL + 10 * STAY; i++) later = drainOutbox(waiting.step(later, 1, rng)).state
    expect(later.customer).toMatchObject({ type: state.customer!.type, arrivedAt: state.customer!.arrivedAt })
    expect(later.customersServed).toBe(0)
  })

  it('draws the next spawn a fresh gap after a serve, in [0.5, 1.5] intervals, and one customer is present at a time', () => {
    const { state, rng } = untilCustomer(waiting, attended(waiting))
    const served = waiting.apply(state, { type: 'serveCustomer' })
    expect(served.customer).toBeNull()
    const next = drainOutbox(waiting.step(served, 0.001, rng)).state
    const spawn = next.boundaries.find((b) => b.kind === 'customerSpawn')
    expect(spawn).toBeDefined()
    const gap = spawn!.at - next.time
    expect(gap).toBeGreaterThanOrEqual(0.5 * INTERVAL - 0.01)
    expect(gap).toBeLessThanOrEqual(1.5 * INTERVAL + 0.01)
  })

  it('draws the next spawn after a dismissal too, and a second customer arrives', () => {
    const { state, rng } = untilCustomer(waiting, attended(waiting))
    const dismissed = waiting.apply(state, { type: 'dismissCustomer' })
    expect(dismissed.customer).toBeNull()
    const second = untilCustomer(waiting, drainOutbox(waiting.step(dismissed, 0.001, rng)).state)
    expect(second.state.customer).not.toBeNull()
    expect(second.state.customer!.arrivedAt).toBeGreaterThan(state.customer!.arrivedAt)
  })

  it('holds the stay while a Sausage Catch session is open and gives no leaving when it ends unpaid', () => {
    const { state } = untilCustomer(waiting, attended(waiting))
    const opened = waiting.apply(state, { type: 'startCustomerGame', gameId: 'sausage-catch' })
    expect(opened.customer?.session).toBeDefined()
    expect(opened.customer!.leavesAt).toBe(Number.POSITIVE_INFINITY)
    const closed = waiting.apply(opened, { type: 'endCustomerGame' })
    expect(closed.customer?.session).toBeUndefined()
    expect(kinds(closed)).toEqual([])
    expect(closed.customer!.leavesAt).toBe(Number.POSITIVE_INFINITY)
  })

  it('never saves the customer: a decoded save has none, and the schema version is still 4', () => {
    const { state } = untilCustomer(waiting, attended(waiting))
    const text = waiting.save.encode(state, { gameVersion: 'test', savedAt: 1, highWater: 1 })
    expect(waiting.save.decode(text).state.customer).toBeNull()
    // Infinity is not JSON: it would be written as null, so the text must hold no customer at all.
    expect(text).not.toMatch(/"customer"\s*:|leavesAt|Infinity/)
    expect(JSON.parse(text).schemaVersion).toBe(4)
  })

  it('keeps the standard stay of 15 s and a leaving boundary when the supplier says false (the harness default)', () => {
    const { state } = untilCustomer(standard, attended(standard))
    expect(state.customer!.leavesAt - state.customer!.arrivedAt).toBe(STAY)
    expect(kinds(state)).toContain('customerLeave')
  })

  it('reads the supplier at each arrival, so a setting changed mid-game applies to the next customer', () => {
    let wait = false
    const core = createCore(
      tinyConfig(),
      {},
      {},
      undefined,
      undefined,
      () => 1,
      () => wait,
    )
    const first = untilCustomer(core, attended(core))
    expect(kinds(first.state)).toContain('customerLeave')
    wait = true
    const gone = untilCustomer(
      core,
      drainOutbox(core.step(core.apply(first.state, { type: 'dismissCustomer' }), 0.001, first.rng)).state,
    )
    expect(gone.state.customer!.leavesAt).toBe(Number.POSITIVE_INFINITY)
  })
})

describe('a customer that arrived under Customers wait keeps waiting after the level is switched back (Implementation Note)', () => {
  it('stays past the standard stay, and can still be dismissed', () => {
    let wait = true
    const core = createCore(
      tinyConfig(),
      {},
      {},
      undefined,
      undefined,
      () => 1,
      () => wait,
    )
    const { state, rng } = untilCustomer(core, attended(core))
    wait = false
    let later = state
    for (let i = 0; i < 3 * STAY; i++) later = drainOutbox(core.step(later, 1, rng)).state
    expect(later.customer).toMatchObject({ arrivedAt: state.customer!.arrivedAt })
    expect(core.apply(later, { type: 'dismissCustomer' }).customer).toBeNull()
  })
})

describe('Move on with a waiting customer', () => {
  it('clears it, as for any customer, and leaves no boundary behind', () => {
    const base = tinyConfig()
    const config = {
      ...base,
      balance: {
        ...base.balance,
        START_CASH: 1000,
        RIVAL_REGION_BASE: 0.1,
        RIVAL_LOCATION_STEP: 2,
        RIVAL_LIMIT_RATIO: 100,
      },
      regions: [
        {
          ...base.regions[0]!,
          locations: ['a', 'b', 'c'].map((id) => ({
            id,
            name: id,
            rivalName: `Batterside ${id}`,
            rivalGrowthScale: 1,
          })),
        },
      ],
    }
    const core = createCore(
      config,
      {},
      {},
      undefined,
      undefined,
      () => 1,
      () => true,
    )
    let s = attended(core)
    for (let i = 0; i < 100 && s.win === null; i++) s = core.apply(s, { type: 'buy', item: 'bun-tray' })
    expect(s.win).not.toBeNull()
    const rng = restoreRng(s.rng)
    while (s.customer === null) s = core.step(s, 1, rng)
    const moved = core.applyResult(s, { type: 'moveOn' })
    expect(moved.result).toBe('ok')
    expect(moved.state.customer).toBeNull()
    expect(kinds(moved.state)).toEqual([])
  })
})
