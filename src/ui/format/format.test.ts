// Story 7.5, owner decision OD4. Pure format(Big, settings) -> string; the table is the spec's I/O matrix.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { fromNumber, fromString, mul } from '../../core/big/index.ts'
import { NAMES, format, unitName } from './format.ts'
import type { FormatSettings, NumberFormat } from './format.ts'
import * as barrel from './index.ts'

const f = (text: string, numberFormat: NumberFormat): string => format(fromString(text), { numberFormat })

// [input, named, scientific, logarithmic]
type Row = readonly [string, string, string, string]
const rows: readonly Row[] = [
  // Below 1e6 every format is the grouped number, up to two decimals, trailing zeros dropped (OD4 b, d).
  ['0', '0', '0', '0'],
  ['1', '1', '1', '1'],
  ['12.5', '12.5', '12.5', '12.5'],
  ['999', '999', '999', '999'],
  ['999.99', '999.99', '999.99', '999.99'],
  ['1000', '1,000', '1,000', '1,000'],
  ['999999', '999,999', '999,999', '999,999'],
  ['0.125', '0.12', '0.12', '0.12'],
  ['0.5', '0.5', '0.5', '0.5'],
  ['0.004', '0', '0', '0'],
  // Truncation, never rounding up (OD4 c).
  ['999999.999', '999,999.99', '999,999.99', '999,999.99'],
  ['1.999e6', '1.99 million', '1.99e6', 'e6.30'],
  ['9.999999999999999e6', '9.99 million', '9.99e6', 'e6.99'],
  ['9.999e8', '999.9 million', '9.99e8', 'e8.99'],
  // A float log10 says 0.34 here; the exact log is 0.33999..., so the text must read 33.
  ['2.1877616239495525e6', '2.18 million', '2.18e6', 'e6.33'],
  // The first value of each format.
  ['1e6', '1 million', '1e6', 'e6.00'],
  ['1.5e6', '1.5 million', '1.5e6', 'e6.17'],
  ['1e9', '1 billion', '1e9', 'e9.00'],
  ['1.23e45', '1.23 quattuordecillion', '1.23e45', 'e45.08'],
  ['1.25e45', '1.25 quattuordecillion', '1.25e45', 'e45.09'],
  // Centillion and the first letters.
  ['1e303', '1 centillion', '1e303', 'e303.00'],
  ['9.99e305', '999 centillion', '9.99e305', 'e305.99'],
  ['1e306', '1 aa', '1e306', 'e306.00'],
  ['1e309', '1 ab', '1e309', 'e309.00'],
  // zz to Aa.
  ['1e2331', '1 zz', '1e2331', 'e2331.00'],
  ['9.99e2333', '999 zz', '9.99e2333', 'e2333.99'],
  ['1e2334', '1 Aa', '1e2334', 'e2334.00'],
  // The largest Zz, and above it (Named falls back to scientific).
  ['9.99e4361', '999 Zz', '9.99e4361', 'e4361.99'],
  ['1e4362', '1e4362', '1e4362', 'e4362.00'],
  ['1.239e5000', '1.23e5000', '1.23e5000', 'e5000.09'],
  // Negatives: the sign, then the magnitude's text.
  ['-12.5', '-12.5', '-12.5', '-12.5'],
  ['-1.5e6', '-1.5 million', '-1.5e6', '-e6.17'],
  ['-0.004', '0', '0', '0'],
]

describe('format: boundary table (AC 1 to 4)', () => {
  const formats: readonly [number, NumberFormat][] = [
    [1, 'named'],
    [2, 'scientific'],
    [3, 'logarithmic'],
  ]
  for (const row of rows) {
    for (const [column, numberFormat] of formats) {
      it(`${row[0]} as ${numberFormat} is ${row[column]}`, () => {
        expect(f(row[0], numberFormat)).toBe(row[column])
      })
    }
  }

  it('shows an exact one-million mantissa without a float product', () => {
    expect(format(fromNumber(1e6), { numberFormat: 'named' })).toBe('1 million')
    expect(format(fromNumber(1234567), { numberFormat: 'named' })).toBe('1.23 million')
  })

  it('reads Scientific 1.23e45 as 1.23e45 (AC 2)', () => {
    expect(f('1.23e45', 'scientific')).toBe('1.23e45')
  })

  it('does not throw on NaN, and does not claim a number', () => {
    for (const numberFormat of ['named', 'scientific', 'logarithmic'] as const) {
      expect(format(fromNumber(Number.NaN), { numberFormat })).toBe('NaN')
    }
  })

  it('reads an overflowed value as NaN rather than throwing', () => {
    const over = mul(fromString('1e9000000000000000'), fromString('1e9000000000000000'))
    expect(format(over, { numberFormat: 'named' })).toBe('NaN')
  })

  it('falls back to Named for a format name it does not know, above and below 1e6', () => {
    for (const numberFormat of ['bogus', 'constructor', 'toString', undefined]) {
      const settings = { numberFormat } as unknown as FormatSettings
      expect(format(fromString('1.5e6'), settings)).toBe('1.5 million')
      expect(format(fromString('12.5'), settings)).toBe('12.5')
    }
  })

  it('ignores settings fields it does not own', () => {
    const settings = { numberFormat: 'scientific', reducedMotion: true } as const
    expect(format(fromString('1.23e45'), settings)).toBe('1.23e45')
  })
})

describe('the Named unit names (AC 1)', () => {
  it('runs 100 short-scale names from million to centillion', () => {
    expect(NAMES).toHaveLength(100)
    expect(NAMES[0]).toBe('million')
    expect(NAMES[99]).toBe('centillion')
    expect(new Set(NAMES).size).toBe(100)
    for (const name of NAMES) expect(name).toMatch(/^[a-z]+illion$/)
  })

  it('names the first twenty as the dictionary does', () => {
    expect(NAMES.slice(0, 20)).toEqual([
      'million',
      'billion',
      'trillion',
      'quadrillion',
      'quintillion',
      'sextillion',
      'septillion',
      'octillion',
      'nonillion',
      'decillion',
      'undecillion',
      'duodecillion',
      'tredecillion',
      'quattuordecillion',
      'quindecillion',
      'sexdecillion',
      'septendecillion',
      'octodecillion',
      'novemdecillion',
      'vigintillion',
    ])
  })

  // An independent build of 21 to 99 from the Conway-Wechsler table (units, tens stems and their join letters), so a
  // typo in the literal cannot hide behind the spot checks below.
  it('equals the Conway-Wechsler build for every name from 21 to 99', () => {
    const units = ['', 'un', 'duo', 'tre', 'quattuor', 'quinqua', 'se', 'septe', 'octo', 'nove']
    const tens: Record<number, [string, string]> = {
      2: ['vigint', 'MS'],
      3: ['trigint', 'NS'],
      4: ['quadragint', 'NS'],
      5: ['quinquagint', 'NS'],
      6: ['sexagint', 'N'],
      7: ['septuagint', 'N'],
      8: ['octogint', 'MX'],
      9: ['nonagint', ''],
    }
    const build = (n: number): string => {
      const [stem, letters] = tens[Math.floor(n / 10)]!
      const u = n % 10
      let join = ''
      if (u === 3 && /[SX]/.test(letters)) join = 's'
      if (u === 6) join = letters.includes('S') ? 's' : letters.includes('X') ? 'x' : ''
      if ((u === 7 || u === 9) && /[MN]/.test(letters)) join = letters.includes('M') ? 'm' : 'n'
      return `${units[u]}${join}${stem}illion`
    }
    for (let n = 21; n <= 99; n++) if (n % 10 !== 0) expect(NAMES[n - 1], String(n)).toBe(build(n))
    for (const n of [20, 30, 40, 50, 60, 70, 80, 90])
      expect(NAMES[n - 1]).toBe(`${tens[n / 10]?.[0] ?? 'vigint'}illion`)
  })

  it('joins unit and tens by the Conway-Wechsler rules above vigintillion', () => {
    const byIndex = (n: number): string | undefined => NAMES[n - 1]
    expect(byIndex(21)).toBe('unvigintillion')
    expect(byIndex(23)).toBe('tresvigintillion')
    expect(byIndex(26)).toBe('sesvigintillion')
    expect(byIndex(27)).toBe('septemvigintillion')
    expect(byIndex(30)).toBe('trigintillion')
    expect(byIndex(33)).toBe('trestrigintillion')
    expect(byIndex(37)).toBe('septentrigintillion')
    expect(byIndex(40)).toBe('quadragintillion')
    expect(byIndex(56)).toBe('sesquinquagintillion')
    expect(byIndex(60)).toBe('sexagintillion')
    expect(byIndex(70)).toBe('septuagintillion')
    expect(byIndex(83)).toBe('tresoctogintillion')
    expect(byIndex(86)).toBe('sexoctogintillion')
    expect(byIndex(90)).toBe('nonagintillion')
    expect(byIndex(99)).toBe('novenonagintillion')
  })

  it('follows centillion with aa to zz, then Aa to Zz, then nothing', () => {
    expect(unitName(100)).toBe('centillion')
    expect(unitName(101)).toBe('aa')
    expect(unitName(102)).toBe('ab')
    expect(unitName(126)).toBe('az')
    expect(unitName(127)).toBe('ba')
    expect(unitName(776)).toBe('zz')
    expect(unitName(777)).toBe('Aa')
    expect(unitName(778)).toBe('Ab')
    expect(unitName(1452)).toBe('Zz')
    expect(unitName(1453)).toBeUndefined()
    expect(unitName(0)).toBeUndefined()
  })

  it('gives every unit a distinct name', () => {
    const seen = new Set<string>()
    for (let n = 1; n <= 1452; n++) seen.add(unitName(n) ?? '')
    expect(seen.size).toBe(1452)
    expect(seen.has('')).toBe(false)
  })
})

describe('the barrel (AC 5)', () => {
  it('re-exports the whole surface', () => {
    expect(barrel.format).toBe(format)
    expect(barrel.unitName).toBe(unitName)
    expect(barrel.NAMES).toBe(NAMES)
  })
})

describe('purity (AC 5)', () => {
  // Comments may name what the file avoids, so only code is read.
  const code = (name: string): string =>
    readFileSync(new URL(name, import.meta.url), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '')
  const sources = { 'format.ts': code('./format.ts'), 'index.ts': code('./index.ts') }
  it('names no DOM, clock, locale, global or platform API', () => {
    const banned = [
      'document',
      'window',
      'Date',
      'Intl',
      'toLocale',
      'Math.random',
      'navigator',
      'platform',
      'globalThis',
      'performance',
    ]
    for (const [name, source] of Object.entries(sources)) {
      for (const word of banned)
        expect(source, `${name}: ${word}`).not.toMatch(new RegExp(`\\b${word.replace('.', '\\.')}`))
    }
  })
  it('imports only core/big and its own files', () => {
    for (const [name, source] of Object.entries(sources)) {
      for (const match of source.matchAll(/\bfrom\s+'([^']*)'/g)) {
        expect(match[1], name).toMatch(/^(\.\.\/\.\.\/core\/big\/index\.ts|\.\/format\.ts)$/)
      }
    }
  })
})
