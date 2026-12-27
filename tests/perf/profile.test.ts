import { describe, expect, it } from 'vitest'
import { CPU_THROTTLE_RATE, SLOW_4G } from './profile.ts'

// Chrome DevTools "Slow 4G" (formerly "Fast 3G", renamed May 2024), from devtools-frontend
// front_end/core/sdk/NetworkManager.ts Slow4GConditions: download 1.6 * 1000 * 1000 / 8 * .9 bytes/s, upload 750 * 1000 / 8 * .9
// bytes/s, latency 150 ms * 3.75 (a 150 ms round trip). The CPU rate is architecture 7.4.
describe('the throttle profile', () => {
  it('is the DevTools Slow 4G preset', () => {
    expect(SLOW_4G).toEqual({
      offline: false,
      latency: 562.5,
      downloadThroughput: 180_000,
      uploadThroughput: 84_375,
    })
  })
  it('is 4x CPU', () => {
    expect(CPU_THROTTLE_RATE).toBe(4)
  })
})
