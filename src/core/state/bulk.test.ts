// Story 8.5: the exact affordability of `max`. Whatever the logarithm's estimate does, the count must be the largest whose
// summed price the cash covers, so each correction loop in `affordable` is pinned here by cash at a price exactly and a hair short.
import { describe, expect, it } from 'vitest'
import { fromNumber, mul } from '../big/index.ts'
import { tinyConfig } from '../config/fixture.ts'
import { createBulk } from './bulk.ts'

const bulkAt = (growth: number) => {
  const base = tinyConfig()
  return createBulk({ ...base, balance: { ...base.balance, ITEM_COST_GROWTH: growth } })
}
const first = fromNumber(10)
const LIMIT = 5000

describe('affordable is exact at the price of n levels', () => {
  // Falling prices stop differing within float range after a few dozen levels, so that case stops there.
  it.each([
    [1.0735, 3000],
    [1, 3000],
    [0.5, 30],
  ])(
    'with growth %s',
    (growth, most) => {
      const { cost, affordable } = bulkAt(growth)
      for (let n = 1; n <= most; n++) {
        const price = cost(first, n)
        expect(affordable(first, price, LIMIT), `exact cash for ${String(n)}`).toBe(n)
        expect(affordable(first, mul(price, fromNumber(1 - 1e-13)), LIMIT), `a hair short of ${String(n)}`).toBe(n - 1)
      }
    },
    20_000,
  )
})
