import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import * as B from './index.ts'

const n = B.fromNumber
const small = fc.integer({ min: -1_000_000, max: 1_000_000 })

describe('core/big facade', () => {
  it('exposes ZERO and ONE', () => {
    expect(B.toNumber(B.ZERO)).toBe(0)
    expect(B.toNumber(B.ONE)).toBe(1)
  })

  it('maps arithmetic to the right operation', () => {
    expect(B.toNumber(B.add(n(2), n(3)))).toBe(5)
    expect(B.toNumber(B.sub(n(2), n(3)))).toBe(-1)
    expect(B.toNumber(B.mul(n(4), n(3)))).toBe(12)
    expect(B.toNumber(B.div(n(12), n(4)))).toBe(3)
    expect(B.toNumber(B.neg(n(7)))).toBe(-7)
    expect(B.toNumber(B.pow(n(2), 10))).toBeCloseTo(1024, 9)
    expect(B.log10(n(1000))).toBeCloseTo(3, 12)
    expect(B.toNumber(B.floor(n(2.7)))).toBe(2)
    expect(B.toNumber(B.floor(n(-2.1)))).toBe(-3)
  })

  it('reports NaN as not finite, and Infinity saturates', () => {
    expect(B.isFinite(n(NaN))).toBe(false)
    expect(B.isFinite(n(Infinity))).toBe(true)
    expect(B.isFinite(n(5))).toBe(true)
  })

  it('returns zero, not NaN, when dividing by zero', () => {
    expect(B.toNumber(B.div(n(5), B.ZERO))).toBe(0)
  })

  it('maps max and min the right way round', () => {
    expect(B.toNumber(B.max(n(2), n(9)))).toBe(9)
    expect(B.toNumber(B.min(n(2), n(9)))).toBe(2)
  })

  it('parses strings and converts back', () => {
    expect(B.toNumber(B.fromString('1.5e3'))).toBe(1500)
    expect(B.log10(B.fromString('1e500'))).toBeCloseTo(500, 9)
  })

  it('keeps every comparison consistent with cmp', async () => {
    await fc.assert(
      fc.property(small, small, (x, y) => {
        const a = n(x)
        const b = n(y)
        expect(B.cmp(a, b)).toBe(Math.sign(x - y) || 0)
        expect(B.gt(a, b)).toBe(x > y)
        expect(B.gte(a, b)).toBe(x >= y)
        expect(B.lt(a, b)).toBe(x < y)
        expect(B.lte(a, b)).toBe(x <= y)
        expect(B.eq(a, b)).toBe(x === y)
      }),
    )
  })

  it('subtracts what was added', async () => {
    await fc.assert(
      fc.property(small, small, (x, y) => {
        expect(B.toNumber(B.sub(B.add(n(x), n(y)), n(y)))).toBeCloseTo(x, 6)
      }),
    )
  })
})
