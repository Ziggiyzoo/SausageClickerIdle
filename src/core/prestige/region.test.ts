import { expect, it } from 'vitest'
import { tinyConfig } from '../config/fixture.ts'
import { StateError } from '../state/error.ts'
import { nextPlace } from './region.ts'

const first = tinyConfig().regions[0]!
const second = { ...first, id: 'high-street' }
const regions = [first, second]

it("stops at region 1's last location when the cutoff is 1 even with another region configured", () => {
  const config = { regions, dimensionUnlockRegion: 1 }
  expect(nextPlace(config, { region: 0, location: first.locations.length - 1 })).toBeNull()
})

it("takes a single-location region before the cutoff directly to the next region's first location", () => {
  const single = { ...first, locations: [first.locations[0]!] }
  const config = { regions: [single, second], dimensionUnlockRegion: 2 }
  expect(nextPlace(config, { region: 0, location: 0 })).toEqual({ region: 1, location: 0 })
})

it('throws StateError for an unknown current region', () => {
  const config = { regions, dimensionUnlockRegion: 2 }
  expect(() => nextPlace(config, { region: 2, location: 0 })).toThrow(StateError)
})
