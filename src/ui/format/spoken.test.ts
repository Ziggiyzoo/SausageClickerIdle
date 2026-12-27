// Story 10.6, AC 6 (WCAG 1.3.1, 4.1.2; the Story 7.5 entry): a figure shown through `format` has accessible text that reads
// as words in every number format, because a screen reader reads `1.23e45` and `e45.08` letter by letter.
import { describe, expect, it } from 'vitest'
import { fromNumber, fromString } from '../../core/big/index.ts'
import { NUMBER_FORMATS, format, formatSpoken } from './index.ts'

const big = (mantissa: number, exponent: number) => fromString(`${mantissa}e${exponent}`)

describe('formatSpoken (Story 10.6, AC 6)', () => {
  it('reads Scientific as "times ten to the"', () => {
    expect(formatSpoken(big(1.23, 45), { numberFormat: 'scientific' })).toBe('1.23 times ten to the 45')
    expect(format(big(1.23, 45), { numberFormat: 'scientific' })).toBe('1.23e45')
  })

  it('reads Logarithmic as "ten to the" the exponent with its hundredths', () => {
    const shown = format(big(1.23, 45), { numberFormat: 'logarithmic' })
    expect(shown).toMatch(/^e45\.\d\d$/)
    expect(formatSpoken(big(1.23, 45), { numberFormat: 'logarithmic' })).toBe(`ten to the ${shown.slice(1)}`)
  })

  it('reads Named as it is written, because its names are words', () => {
    expect(formatSpoken(big(1.23, 6), { numberFormat: 'named' })).toBe('1.23 million')
    expect(formatSpoken(big(4.5, 9), { numberFormat: 'named' })).toBe('4.5 billion')
  })

  it('spells out the letter units past the names, so "aa" is not read as one word', () => {
    const shown = format(big(1.5, 306), { numberFormat: 'named' })
    expect(shown).toMatch(/^1\.5 [a-zA-Z]{2}$/)
    expect(formatSpoken(big(1.5, 306), { numberFormat: 'named' })).toBe(
      `1.5 unit ${shown
        .split(' ')[1]!
        .split('')
        .map((c) => (c === c.toUpperCase() ? `capital ${c}` : c))
        .join(' ')}`,
    )
  })

  it('reads a plain number below a million as it is, in every format', () => {
    for (const numberFormat of NUMBER_FORMATS) {
      expect(formatSpoken(fromNumber(1234), { numberFormat })).toBe('1,234')
      expect(formatSpoken(fromNumber(0), { numberFormat })).toBe('0')
    }
  })

  it('says minus for a negative value and not a number for NaN', () => {
    expect(formatSpoken(big(-1.23, 45), { numberFormat: 'scientific' })).toBe('minus 1.23 times ten to the 45')
    expect(formatSpoken(fromNumber(Number.NaN), { numberFormat: 'named' })).toBe('not a number')
  })

  it('has no digit run of letters like "e45" in the words of any format at a large exponent', () => {
    for (const numberFormat of NUMBER_FORMATS)
      expect(formatSpoken(big(9.99, 123), { numberFormat })).not.toMatch(/\de\d|^e\d/)
  })
})
