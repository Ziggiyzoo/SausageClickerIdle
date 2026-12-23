import { ONE, ZERO, add, div, floor, fromNumber, gt, gte, log10, mul, pow, sub, toNumber } from '../big/index.ts'
import type { Big } from '../big/index.ts'
import type { GameConfig } from '../config/index.ts'

export const BUY_AMOUNTS = [1, 10, 100, 'max'] as const
export type BuyAmount = (typeof BUY_AMOUNTS)[number]

// How far the exact compares may move the logarithm's estimate. The estimate is within one level of the answer at any
// size a save can hold; a few steps of slack cover rounding in the Big pow, and a loop that never ends is not worth the
// risk.
const CORRECTIONS = 8

// The price of several levels at once (Story 8.5): the next level costs `first` (derive's price) and each one after
// costs ITEM_COST_GROWTH times the last, so n levels cost first * (g^n - 1) / (g - 1). Level arithmetic, never a loop
// over the levels, so a purchase of any size costs the same to work out (as the milestone count does).
export const createBulk = (config: GameConfig) => {
  const g = config.balance.ITEM_COST_GROWTH
  const growth = fromNumber(g)

  // One level is derive's own price, bit for bit, so a single buy is what it always was.
  const cost = (first: Big, n: number): Big => {
    if (n === 1) return first
    if (g === 1) return mul(first, fromNumber(n))
    return mul(first, div(sub(pow(growth, n), ONE), fromNumber(g - 1)))
  }

  // The most levels, up to `limit`, whose summed price `cash` covers. From the logarithm of the geometric sum, then
  // corrected by exact compares against `cost`, so the answer is the largest count that fits whatever the rounding.
  const affordable = (first: Big, cash: Big, limit: number): number => {
    // A free level has no price to spread the cash over; one is all `max` takes, as a single buy would.
    if (!gt(first, ZERO)) return Math.min(1, limit)
    let n: number
    if (g === 1) n = toNumber(floor(div(cash, first)))
    else {
      // 1 + cash * (g - 1) / first is g^n at the answer. It leaves double range for a huge cash, so it stays a Big.
      const x = add(ONE, div(mul(cash, fromNumber(g - 1)), first))
      // Falling prices (g below 1) add up to a finite total: past it every level is affordable.
      if (!gt(x, ZERO)) return limit
      n = Math.floor(log10(x) / Math.log10(g))
    }
    n = Number.isNaN(n) ? 0 : Math.min(Math.max(n, 0), limit)
    for (let i = 0; i < CORRECTIONS && n > 0 && !gte(cash, cost(first, n)); i++) n--
    for (let i = 0; i < CORRECTIONS && n < limit && gte(cash, cost(first, n + 1)); i++) n++
    return n
  }

  return { cost, affordable }
}
