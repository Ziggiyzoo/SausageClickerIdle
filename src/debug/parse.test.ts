import { describe, expect, it } from 'vitest'
import { toNumber } from '../core/big/index.ts'
import { parseCash, parseNumber } from './parse.ts'

describe('parseNumber', () => {
  it('reads plain decimals and exponents, trimmed', () => {
    expect(parseNumber(' 600 ', 'seconds')).toBe(600)
    expect(parseNumber('1.5', 'seconds')).toBe(1.5)
    expect(parseNumber('-1', 'seconds')).toBe(-1)
    expect(parseNumber('1e3', 'seconds')).toBe(1000)
    expect(parseNumber('.5', 'seconds')).toBe(0.5)
  })

  it('refuses empty, whitespace-only, hex, binary and other non-decimal text', () => {
    for (const bad of ['', '   ', '0x10', '0b11', 'Infinity', 'abc', '1,5', '1_000', '+', '1e']) {
      expect(() => parseNumber(bad, 'seconds'), bad).toThrow(RangeError)
    }
    expect(() => parseNumber('', 'seconds')).toThrow('enter seconds')
  })

  it('says "not a valid number" for text the browser rejected from a number field', () => {
    expect(() => parseNumber('', 'seconds', true)).toThrow('not a valid number')
  })
})

describe('parseCash', () => {
  it('reads plain and exponent amounts', () => {
    expect(toNumber(parseCash(' 5000 '))).toBe(5000)
    expect(toNumber(parseCash('1e9'))).toBe(1e9)
  })

  it('refuses text, and an exponent of more than 6 digits', () => {
    expect(() => parseCash('lots')).toThrow('enter a number such as 5000 or 1e9')
    expect(() => parseCash('1e1000000')).toThrow(RangeError)
    expect(() => parseCash('1e999999')).not.toThrow()
  })
})
