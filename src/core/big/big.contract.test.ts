import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { eternityAdapter } from './adapters/eternity.ts'
import { infinityAdapter } from './adapters/infinity.ts'
import type { BigAdapter } from './adapters/contract.ts'

// The exit door is tested, not assumed: the same properties must hold for either library
// (architecture 4.2). Exponents stay within the range the game needs.
const mantissa = fc.double({ min: 1, max: 9.999999999999998, noNaN: true })
const exponent = fc.integer({ min: -1000, max: 1000 })

function suite<T>(a: BigAdapter<T>): void {
  const value = fc.tuple(mantissa, exponent).map(([m, e]) => a.fromParts(m, e))
  const relClose = (x: number, y: number, eps: number) => Math.abs(x - y) <= eps * Math.max(Math.abs(x), Math.abs(y), 1)

  describe(`contract: ${a.name}`, () => {
    it('round-trips mantissa and exponent through the string form', async () => {
      await fc.assert(
        fc.property(value, (x) => {
          const y = a.parse(a.format(x))
          // Within epsilon, not exact: break_eternity perturbs the mantissa in fromParts.
          // Exact round trip for the facade is proven in codec.test.ts.
          expect(relClose(a.log10(x), a.log10(y), 1e-13)).toBe(true)
        }),
        { numRuns: 500 },
      )
    })

    it('is monotonic: adding a positive value never decreases, within epsilon', async () => {
      await fc.assert(
        fc.property(value, value, (x, y) => {
          // Both libraries round the sum by an ulp when the operands are close in magnitude.
          expect(a.log10(a.add(x, y)) - a.log10(x)).toBeGreaterThanOrEqual(-1e-13 * Math.max(1, Math.abs(a.log10(x))))
          expect(a.cmp(x, y)).toBe(-a.cmp(y, x) || 0)
        }),
        { numRuns: 500 },
      )
    })

    it('orders values the same way as their log10', async () => {
      await fc.assert(
        fc.property(value, value, (x, y) => {
          const d = a.log10(x) - a.log10(y)
          if (d > 1e-12) expect(a.cmp(x, y)).toBe(1)
          if (d < -1e-12) expect(a.cmp(x, y)).toBe(-1)
        }),
        { numRuns: 500 },
      )
    })

    it('keeps add associative within epsilon', async () => {
      await fc.assert(
        fc.property(value, value, value, (x, y, z) => {
          const left = a.log10(a.add(a.add(x, y), z))
          const right = a.log10(a.add(x, a.add(y, z)))
          expect(relClose(left, right, 1e-9)).toBe(true)
        }),
        { numRuns: 500 },
      )
    })

    it('keeps pow and log10 inverse within epsilon', async () => {
      await fc.assert(
        fc.property(value, fc.double({ min: 0.5, max: 8, noNaN: true }), (x, p) => {
          expect(relClose(a.log10(a.pow(x, p)), p * a.log10(x), 1e-9)).toBe(true)
        }),
        { numRuns: 500 },
      )
    })

    it('multiplication adds log10', async () => {
      await fc.assert(
        fc.property(value, value, (x, y) => {
          expect(relClose(a.log10(a.mul(x, y)), a.log10(x) + a.log10(y), 1e-9)).toBe(true)
        }),
        { numRuns: 500 },
      )
    })
  })
}

suite(infinityAdapter)
suite(eternityAdapter)
