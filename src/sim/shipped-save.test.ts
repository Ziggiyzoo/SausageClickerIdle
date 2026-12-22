import { describe, expect, it } from 'vitest'
import { createCore } from '../core/index.ts'
import { config } from '../data/index.ts'
import { restoreRng } from '../core/rng/index.ts'

// The save tests in core run on a small fixture config; this one round-trips a played state under the shipped data
// (core tests may not import src/data).
describe('a save of the shipped game', () => {
  it('encodes and decodes a played state, and the loaded state plays on', () => {
    const core = createCore(config)
    let state = core.apply(core.initialState(11), { type: 'setAttention', on: true })
    state = core.apply(state, { type: 'clickBatch', count: 20, window: 4 })
    for (let i = 0; i < 5; i++) state = core.apply(state, { type: 'buy', item: config.items[0]!.id })
    state = core.step(state, 90, restoreRng(state.rng))
    for (let i = 0; state.pending > 0 && i < 1000; i++) state = core.step(state, 0, restoreRng(state.rng))

    const text = core.save.encode(state, {
      gameVersion: '0.0.0',
      savedAt: 1_765_470_000_000,
      highWater: 1_765_470_000_000,
    })
    const loaded = core.save.decode(text).state
    expect(loaded.owned).toEqual(state.owned)
    expect(loaded.clicks).toBe(state.clicks)
    expect(loaded.time).toBe(state.time)
    expect(loaded.rng).toEqual(state.rng)
    expect(core.save.decode(text).meta.configHash).toBe(core.configHash)
    expect(() => core.step(loaded, 30, restoreRng(loaded.rng))).not.toThrow()
  })
})
