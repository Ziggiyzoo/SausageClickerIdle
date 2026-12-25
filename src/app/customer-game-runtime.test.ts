// Story 9.5: the runtime hands its live generator to the action that draws the session seed, so the next step does not meet
// a generator that disagrees with state.rng. Lives in app/ because runtime may not import platform.
import { describe, expect, it, vi } from 'vitest'
import { tinyConfig } from '../core/config/fixture.ts'
import { createCore, restoreRng } from '../core/index.ts'
import type { GameState } from '../core/index.ts'
import { createMemoryPlatform } from '../platform/index.ts'
import { createRuntime } from '../runtime/index.ts'

const base = tinyConfig()
const core = createCore({ ...base, balance: { ...base.balance, CUSTOMER_WEIGHT_CRITIC: 1, CUSTOMER_WEIGHT_BULK: 0 } })

const withCustomer = (): GameState => {
  let s = core.apply(core.initialState(1), { type: 'setAttention', on: true })
  const rng = restoreRng(s.rng)
  for (let i = 0; i < 2000 && s.customer === null; i++) s = core.step(s, 1, rng)
  expect(s.customer).not.toBeNull()
  return s
}

describe('the customer game through the runtime (Story 9.5)', () => {
  it('draws the seed with the live generator, and carries on stepping, closing and claiming', () => {
    const platform = createMemoryPlatform()
    const reportError = vi.fn()
    const runtime = createRuntime({ core, platform, seed: 1, state: withCustomer(), reportError })
    runtime.start()
    const frame = (ms: number) => {
      platform.clock.advance(ms)
      platform.frames.tick(platform.clock.monotonicNow())
    }
    runtime.dispatch({ type: 'startCustomerGame', gameId: 'sausage-catch' })
    const { state } = runtime.getSnapshot()
    expect(state.customer?.session?.gameId).toBe('sausage-catch')
    frame(500)
    frame(500)
    expect(reportError).not.toHaveBeenCalled()
    expect(runtime.isRunning()).toBe(true)
    runtime.dispatch({ type: 'endCustomerGame' })
    expect(runtime.getSnapshot().state.customer?.session).toBeUndefined()
    runtime.dispatch({ type: 'startCustomerGame', gameId: 'sausage-catch' })
    frame(500)
    runtime.dispatch({ type: 'claimCustomerGame', gameId: 'sausage-catch', score: 100 })
    frame(500)
    const done = runtime.getSnapshot().state
    expect(done.customer).toBeNull()
    expect(done.customersServed).toBe(1)
    expect(done.customerBoost).not.toBeNull()
    expect(reportError).not.toHaveBeenCalled()
    expect(runtime.isRunning()).toBe(true)
  })
})
