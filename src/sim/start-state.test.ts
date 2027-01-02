import { describe, expect, it } from 'vitest'
import { createCore, serializeState } from '../core/index.ts'
import { startStateInRegion } from '../core/state/start-state.testing.ts'
import { config } from '../data/index.ts'

const core = createCore(config)

describe('dimension 1 synthetic starts', () => {
  it.each(config.regions.map(({ name }, region) => ({ name, region })))(
    'round-trips a start in $name through the current save codec',
    ({ region }) => {
      const state = startStateInRegion(core, 11, region)
      const earlierLocations = config.regions
        .slice(0, region)
        .flatMap(({ locations }, earlierRegion) => locations.map((_, location) => [earlierRegion, location]))
      expect(state).toMatchObject({ seed: 11, region, location: 0, win: null, endOfSlice: false })
      expect(state.conquered.map(({ region, location }) => [region, location])).toEqual(earlierLocations)

      const meta = { gameVersion: '0.0.0', savedAt: 1000, highWater: 1000 }
      const saved = core.save.encode(state, meta)
      const decoded = core.save.decode(saved)
      expect(decoded.meta).toMatchObject({ ...meta, schemaVersion: core.save.schemaVersion })
      expect(serializeState(decoded.state)).toEqual(serializeState(state))
    },
  )
})
