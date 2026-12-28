// Story 7.5: whatever the value, the text never reads above it (a price never looks affordable early), never
// reads much below it, and a larger value never reads smaller. The decoder below turns text back into an
// exponent and a mantissa so the properties are checked on the player's view, not on the implementation's.
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { fromString } from '../../core/big/index.ts'
import { format, unitName } from './format.ts'
import type { NumberFormat } from './format.ts'

const TOLERANCE = 1e-9
const indexOfName = new Map<string, number>()
for (let n = 1; n <= 1452; n++) indexOfName.set(unitName(n) ?? '', n)

type Key = { exponent: number; mantissa: number }
const keyOfMantissaText = (digits: string, scale: number): Key => {
  const integerDigits = digits.split('.')[0]!.length
  return { exponent: scale + integerDigits - 1, mantissa: Number(digits) / 10 ** (integerDigits - 1) }
}
const decodeLarge = (text: string): Key => {
  const scientific = /^(\d(?:\.\d{1,2})?)e(\d+)$/.exec(text)
  if (scientific) return { exponent: Number(scientific[2]), mantissa: Number(scientific[1]) }
  const named = /^(\d{1,3}(?:\.\d{1,2})?) (\S+)$/.exec(text)
  if (!named) throw new Error(`unreadable: ${text}`)
  const index = indexOfName.get(named[2]!)
  if (index === undefined) throw new Error(`unknown unit: ${text}`)
  return keyOfMantissaText(named[1]!, 3 * index + 3)
}
const compareKeys = (a: Key, b: Key): number => a.exponent - b.exponent || a.mantissa - b.mantissa

const mantissaArb = fc.double({ min: 1, max: 9.999999999999998, noNaN: true })
const largeExponentArb = fc.integer({ min: 6, max: 4500 })
const largeArb = fc.tuple(mantissaArb, largeExponentArb)
const big = (mantissa: number, exponent: number) => fromString(`${mantissa}e${exponent}`)
// The same exponent, or exponents one apart, where an ordering bug shows; two random exponents rarely meet.
const nearArb = fc
  .tuple(mantissaArb, mantissaArb, largeExponentArb, fc.constantFrom(0, 0, 1))
  .map(([m1, m2, e, gap]): [[number, number], [number, number]] => [
    [m1, e],
    [m2, e + gap],
  ])
// A decimal string of up to 15 significant digits: the exact input, so the oracle is a string cut, not a float.
const digitsArb = fc
  .tuple(fc.integer({ min: 1, max: 9 }), fc.stringMatching(/^[0-9]{0,14}$/))
  .map(([first, rest]) => (rest === '' ? String(first) : `${first}.${rest}`))
// Shift the point `shift` places right of the first digit, keep two decimals, drop trailing zeros, no grouping needed
// (callers use shifts of 0 to 2, so the integer part has at most three digits).
const cut = (digits: string, shift: number): string => {
  const all = digits.replace('.', '')
  const padded = all.padEnd(shift + 1 + 2, '0')
  const integer = padded.slice(0, shift + 1)
  const decimals = padded.slice(shift + 1, shift + 3).replace(/0+$/, '')
  return decimals === '' ? integer : `${integer}.${decimals}`
}
const formats: readonly NumberFormat[] = ['named', 'scientific']

describe('format properties', () => {
  for (const numberFormat of formats) {
    it(`${numberFormat}: never reads above the value, and loses under 1%`, async () => {
      await fc.assert(
        fc.property(largeArb, ([mantissa, exponent]) => {
          const key = decodeLarge(format(big(mantissa, exponent), { numberFormat }))
          expect(key.exponent).toBe(exponent)
          expect(key.mantissa).toBeLessThanOrEqual(mantissa * (1 + TOLERANCE))
          expect(key.mantissa).toBeGreaterThan(mantissa * 0.99 - TOLERANCE)
        }),
        { numRuns: 2000 },
      )
    })

    it(`${numberFormat}: the text is the input digits cut to two decimals, exactly`, async () => {
      await fc.assert(
        fc.property(digitsArb, largeExponentArb, (digits, exponent) => {
          const text = format(fromString(`${digits}e${exponent}`), { numberFormat })
          const group = Math.floor(exponent / 3)
          const name = unitName(group - 1)
          const expected =
            numberFormat === 'scientific' || name === undefined
              ? `${cut(digits, 0)}e${exponent}`
              : `${cut(digits, exponent - 3 * group)} ${name}`
          expect(text).toBe(expected)
        }),
        { numRuns: 2000 },
      )
    })

    it(`${numberFormat}: a larger value never reads smaller`, async () => {
      await fc.assert(
        fc.property(nearArb, ([a, b]) => {
          const [low, high] = [a, b].sort((x, y) => x[1] - y[1] || x[0] - y[0]) as [typeof a, typeof b]
          const lowKey = decodeLarge(format(big(...low), { numberFormat }))
          const highKey = decodeLarge(format(big(...high), { numberFormat }))
          expect(compareKeys(lowKey, highKey)).toBeLessThanOrEqual(TOLERANCE)
        }),
        { numRuns: 2000 },
      )
    })
  }

  it('logarithmic: never reads above the log, loses under 0.01, and keeps order', async () => {
    const read = (text: string): number => Number(text.slice(1))
    await fc.assert(
      fc.property(nearArb, ([a, b]) => {
        const log = ([mantissa, exponent]: typeof a): number => exponent + Math.log10(mantissa)
        // Ordered by exponent then mantissa, not by the float log: near a mantissa of 10 two logs tie in a double.
        const [low, high] = [a, b].sort((x, y) => x[1] - y[1] || x[0] - y[0]) as [typeof a, typeof b]
        const lowText = format(big(...low), { numberFormat: 'logarithmic' })
        expect(lowText).toMatch(/^e\d+\.\d\d$/)
        expect(read(lowText)).toBeLessThanOrEqual(log(low) + TOLERANCE)
        expect(read(lowText)).toBeGreaterThan(log(low) - 0.01 - TOLERANCE)
        expect(read(lowText)).toBeLessThanOrEqual(read(format(big(...high), { numberFormat: 'logarithmic' })))
      }),
      { numRuns: 2000 },
    )
  })

  it('below 1e6: grouped, at most two decimals, never above the value, never a trailing zero', async () => {
    await fc.assert(
      fc.property(
        mantissaArb,
        fc.integer({ min: -4, max: 5 }),
        fc.constantFrom(...formats, 'logarithmic' as const),
        (mantissa, exponent, numberFormat) => {
          const text = format(big(mantissa, exponent), { numberFormat })
          expect(text).toMatch(/^(0|[1-9]\d{0,2}(,\d{3})*)(\.\d?[1-9])?$/)
          const shown = Number(text.replaceAll(',', ''))
          const value = mantissa * 10 ** exponent
          expect(shown).toBeLessThanOrEqual(value * (1 + TOLERANCE))
          expect(shown).toBeGreaterThan(value - 0.01 - TOLERANCE * value)
        },
      ),
      { numRuns: 2000 },
    )
  })

  it('a negative value reads as the minus sign and the positive text, and never as -0', async () => {
    await fc.assert(
      fc.property(
        mantissaArb,
        fc.integer({ min: -6, max: 4500 }),
        fc.constantFrom(...formats, 'logarithmic' as const),
        (mantissa, exponent, numberFormat) => {
          const positive = format(big(mantissa, exponent), { numberFormat })
          const negative = format(big(-mantissa, exponent), { numberFormat })
          expect(negative).toBe(positive === '0' ? '0' : `-${positive}`)
        },
      ),
      { numRuns: 1000 },
    )
  })
})
