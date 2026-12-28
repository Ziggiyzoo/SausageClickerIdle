import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { BigDecodeError, decodeBig, encodeBig } from './codec.ts'
import { add, fromNormalizedParts, fromNumber, fromParts, mul, mantissaOf, exponentOf, neg, toNumber } from './big.ts'

// Exponents to 1e6 (architecture 4.3); mantissa covers the full double range of [1, 10).
const finiteBig = fc
  .record({
    mantissa: fc.double({ min: 1, max: 9.999999999999998, noNaN: true }),
    exponent: fc.integer({ min: -1_000_000, max: 1_000_000 }),
    negative: fc.boolean(),
  })
  .map(({ mantissa, exponent, negative }) => {
    const x = fromParts(mantissa, exponent)
    return negative ? neg(x) : x
  })

describe('encodeBig and decodeBig', () => {
  it('round-trips any finite Big exactly', async () => {
    await fc.assert(
      fc.property(finiteBig, (x) => {
        const y = decodeBig(encodeBig(x))
        expect(mantissaOf(y)).toBe(mantissaOf(x))
        expect(exponentOf(y)).toBe(exponentOf(x))
      }),
      { numRuns: 2000 },
    )
  })

  // Found by the save round-trip property (Story 7.1): the sum leaves the mantissa at 0.999999999999998 with exponent 5.
  it('writes an arithmetic result whose mantissa left [1, 10), as a value decodeBig accepts', () => {
    const sum = add(fromNumber(99999.99999999975), fromNumber(1e-13))
    expect(mantissaOf(sum)).toBeLessThan(1)
    const y = decodeBig(encodeBig(sum))
    expect(mantissaOf(y)).toBeGreaterThanOrEqual(1)
    expect(Math.abs(toNumber(y) - toNumber(sum)) / toNumber(sum)).toBeLessThan(1e-14)
  })

  it('round-trips zero, in both signs, to zero', () => {
    expect(encodeBig(fromParts(0, 0))).toBe('0e0')
    expect(encodeBig(neg(fromParts(0, 0)))).toBe('0e0')
    expect(mantissaOf(decodeBig('0e0'))).toBe(0)
  })

  it('keeps full double precision in the mantissa', () => {
    const x = fromParts(1.2345678901234567, 12)
    expect(encodeBig(x)).toBe('1.2345678901234567e12')
  })

  it.each([
    ['empty', ''],
    ['letters', 'abc'],
    ['missing exponent digits', '1e'],
    ['missing mantissa', 'e5'],
    ['two exponents', '1e2e3'],
    ['leading space', ' 1e2'],
    ['trailing space', '1e2 '],
    ['plain number, no exponent', '12'],
    ['plus sign', '+1e2'],
    ['denormalized mantissa', '12e2'],
    ['mantissa below one', '0.5e2'],
    ['negative zero', '-0e0'],
    ['zero with exponent', '0e5'],
    ['leading zero in exponent', '1e05'],
    ['trailing zero in fraction', '1.0e2'],
    ['digits beyond double precision', '1.00000000000000000001e0'],
  ])('rejects malformed input: %s', (_name, text) => {
    expect(() => decodeBig(text)).toThrow(BigDecodeError)
  })

  it.each(['NaN', 'Infinity', '-Infinity', '1eInfinity', '1eNaN', '1e1e400'])(
    'rejects non-finite input: %s',
    (text) => {
      expect(() => decodeBig(text)).toThrow(BigDecodeError)
    },
  )

  it.each(['1e9000000000000001', '1e-9000000000000001', '1e99999999999999999999'])(
    'rejects an exponent beyond the library range: %s',
    (text) => {
      expect(() => decodeBig(text)).toThrow(BigDecodeError)
    },
  )

  it('accepts the exponent limit itself, in both directions', () => {
    expect(exponentOf(decodeBig('1e9000000000000000'))).toBe(9e15)
    expect(exponentOf(decodeBig('1e-9000000000000000'))).toBe(-9e15)
  })

  it('refuses to encode a non-finite value', () => {
    expect(() => encodeBig(fromNumber(NaN))).toThrow(RangeError)
  })

  it('rejects oversized input before parsing, at exactly one past the bound', () => {
    expect(() => decodeBig(`1e${'1'.repeat(47)}`)).toThrow(/too long/)
    // 48 characters passes the length guard and fails on range instead.
    expect(() => decodeBig(`1e${'1'.repeat(46)}`)).toThrow(/out of range/)
  })

  it('refuses to encode an exponent the decoder would reject', () => {
    const limit = fromNormalizedParts(1, 9e15)
    expect(() => encodeBig(mul(limit, limit))).toThrow(RangeError)
  })

  it('names the reason a string was rejected', () => {
    expect(() => decodeBig('1.0e2')).toThrow(/not canonical/)
    expect(() => decodeBig('12e2')).toThrow(/malformed/)
  })

  it('rejects non-string input', () => {
    expect(() => decodeBig(5 as unknown as string)).toThrow(BigDecodeError)
    expect(() => decodeBig(null as unknown as string)).toThrow(BigDecodeError)
  })

  it('never returns NaN for arbitrary strings', async () => {
    await fc.assert(
      fc.property(fc.string(), (text) => {
        try {
          const x = decodeBig(text)
          expect(Number.isNaN(mantissaOf(x))).toBe(false)
          expect(Number.isFinite(mantissaOf(x))).toBe(true)
        } catch (e) {
          expect(e).toBeInstanceOf(BigDecodeError)
        }
      }),
      { numRuns: 2000 },
    )
  })

  it('throws a typed error carrying the offending reason', () => {
    try {
      decodeBig('nope')
      expect.unreachable()
    } catch (e) {
      expect(e).toBeInstanceOf(BigDecodeError)
      expect((e as Error).name).toBe('BigDecodeError')
    }
  })
})
