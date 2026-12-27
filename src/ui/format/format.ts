import { ONE, encodeBig, gt, isFinite as isFiniteBig, lt, neg } from '../../core/big/index.ts'
import type { Big } from '../../core/big/index.ts'

export const NUMBER_FORMATS = ['named', 'scientific', 'logarithmic'] as const
export type NumberFormat = (typeof NUMBER_FORMATS)[number]
// The settings object and its storage are `app/settings.ts` (Story 7.6); this is the one field the formats read.
export type FormatSettings = Readonly<{ numberFormat: NumberFormat }>

// Short-scale names for 10^(3n+3), n = 1 (million) to 100 (centillion). Conway-Wechsler joins (see the Story 7.5 spec,
// Design Notes) except 15, 16 and 19, which keep the common dictionary spellings.
export const NAMES: readonly string[] = [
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
  'unvigintillion',
  'duovigintillion',
  'tresvigintillion',
  'quattuorvigintillion',
  'quinquavigintillion',
  'sesvigintillion',
  'septemvigintillion',
  'octovigintillion',
  'novemvigintillion',
  'trigintillion',
  'untrigintillion',
  'duotrigintillion',
  'trestrigintillion',
  'quattuortrigintillion',
  'quinquatrigintillion',
  'sestrigintillion',
  'septentrigintillion',
  'octotrigintillion',
  'noventrigintillion',
  'quadragintillion',
  'unquadragintillion',
  'duoquadragintillion',
  'tresquadragintillion',
  'quattuorquadragintillion',
  'quinquaquadragintillion',
  'sesquadragintillion',
  'septenquadragintillion',
  'octoquadragintillion',
  'novenquadragintillion',
  'quinquagintillion',
  'unquinquagintillion',
  'duoquinquagintillion',
  'tresquinquagintillion',
  'quattuorquinquagintillion',
  'quinquaquinquagintillion',
  'sesquinquagintillion',
  'septenquinquagintillion',
  'octoquinquagintillion',
  'novenquinquagintillion',
  'sexagintillion',
  'unsexagintillion',
  'duosexagintillion',
  'tresexagintillion',
  'quattuorsexagintillion',
  'quinquasexagintillion',
  'sesexagintillion',
  'septensexagintillion',
  'octosexagintillion',
  'novensexagintillion',
  'septuagintillion',
  'unseptuagintillion',
  'duoseptuagintillion',
  'treseptuagintillion',
  'quattuorseptuagintillion',
  'quinquaseptuagintillion',
  'seseptuagintillion',
  'septenseptuagintillion',
  'octoseptuagintillion',
  'novenseptuagintillion',
  'octogintillion',
  'unoctogintillion',
  'duooctogintillion',
  'tresoctogintillion',
  'quattuoroctogintillion',
  'quinquaoctogintillion',
  'sexoctogintillion',
  'septemoctogintillion',
  'octooctogintillion',
  'novemoctogintillion',
  'nonagintillion',
  'unnonagintillion',
  'duononagintillion',
  'trenonagintillion',
  'quattuornonagintillion',
  'quinquanonagintillion',
  'senonagintillion',
  'septenonagintillion',
  'octononagintillion',
  'novenonagintillion',
  'centillion',
]

const FIRST_LETTER_INDEX = NAMES.length + 1
const LETTERS_PER_RANGE = 26 * 26
const LOWER = 'abcdefghijklmnopqrstuvwxyz'
const UPPER = LOWER.toUpperCase()
const LAST_INDEX = NAMES.length + 2 * LETTERS_PER_RANGE
// Below this exponent every format is the grouped number (owner decision OD4 b).
const PLAIN_BELOW_EXPONENT = 6

// n is the index of 10^(3n+3).
export const unitName = (n: number): string | undefined => {
  if (!Number.isInteger(n) || n < 1 || n > LAST_INDEX) return undefined
  if (n < FIRST_LETTER_INDEX) return NAMES[n - 1]
  const k = n - FIRST_LETTER_INDEX
  const letters = k < LETTERS_PER_RANGE ? [LOWER, LOWER] : [UPPER, LOWER]
  const j = k % LETTERS_PER_RANGE
  return letters[0]![Math.floor(j / 26)]! + letters[1]![j % 26]!
}

// A float product would cut 1.15 * 100 to 114 and read 1.14, or round 9.999999999999999 up to 10; shift the digit string.
const scaled = (digits: string, shift: number): string => {
  const [whole = '', fraction = ''] = digits.split('.')
  const all = whole + fraction
  const pointAt = 1 + shift
  if (pointAt <= -2) return '0'
  let integer: string
  let decimals: string
  if (pointAt <= 0) {
    integer = '0'
    decimals = '0'.repeat(-pointAt) + all
  } else if (pointAt >= all.length) {
    integer = all + '0'.repeat(pointAt - all.length)
    decimals = ''
  } else {
    integer = all.slice(0, pointAt)
    decimals = all.slice(pointAt)
  }
  const kept = decimals.slice(0, 2).replace(/0+$/, '')
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return kept === '' ? grouped : `${grouped}.${kept}`
}

// encodeBig gives the normalized mantissa as its shortest round-trip digits, so reading the text is exact.
const split = (value: Big): { negative: boolean; digits: string; exponent: number } => {
  const match = /^(-?)(.+)e(-?\d+)$/.exec(encodeBig(value))
  return { negative: match![1] === '-', digits: match![2]!, exponent: Number(match![3]) }
}

const scientific = (digits: string, exponent: number): string => `${scaled(digits, 0)}e${exponent}`

const named = (digits: string, exponent: number): string => {
  const group = Math.floor(exponent / 3)
  const name = unitName(group - 1)
  return name === undefined ? scientific(digits, exponent) : `${scaled(digits, exponent - 3 * group)} ${name}`
}

// A float log can land a few ulps above a hundredth boundary (2.1877616239495525 has log 0.33999..., the float says 0.34),
// which would read a hundredth high; the 1e-9 (hundredths) pulls the cut down so the text never reads above the value. The
// price is a reading one hundredth low for a value within 1e-11 above a boundary (1.0232929922807543 reads .00, true .01).
const logarithmic = (digits: string, exponent: number): string => {
  const hundredths = Math.max(0, Math.floor(Math.log10(Number(digits)) * 100 - 1e-9))
  return `e${exponent}.${String(hundredths).padStart(2, '0')}`
}

const FORMATS: Readonly<Record<NumberFormat, (digits: string, exponent: number) => string>> = {
  named,
  scientific,
  logarithmic,
}

// Negative values are not in the design documents: the sign goes before the magnitude's text (owner-to-confirm).
// A stored setting can be stale or hand-edited, so an unknown format reads as Named rather than throwing.
export const format = (value: Big, settings: FormatSettings): string => {
  if (!isFiniteBig(value)) return 'NaN'
  let parts: ReturnType<typeof split>
  try {
    parts = split(value)
  } catch (error) {
    if (!(error instanceof RangeError)) throw error
    // encodeBig refuses an exponent past the library limit, which arithmetic can overflow (not representable: NaN) or
    // underflow (a nonzero magnitude under 1 reads 0, as every tiny value does).
    return lt(value, ONE) && gt(value, neg(ONE)) ? '0' : 'NaN'
  }
  const { negative, digits, exponent } = parts
  const render = Object.hasOwn(FORMATS, settings.numberFormat) ? FORMATS[settings.numberFormat] : named
  const body = exponent < PLAIN_BELOW_EXPONENT ? scaled(digits, exponent) : render(digits, exponent)
  return negative && body !== '0' ? `-${body}` : body
}

const spelled = (name: string): string =>
  [...name].map((c) => (c === c.toUpperCase() ? `capital ${c}` : c)).join(' ')

// The same figure as words, for a screen reader (Story 10.6; WCAG 1.3.1): "1.23e45" is read letter by letter, "1.23 times ten
// to the 45" is not. Named keeps its names, which are words, and spells out a letter unit.
export const formatSpoken = (value: Big, settings: FormatSettings): string => {
  const shown = format(value, settings)
  if (shown === 'NaN') return 'not a number'
  const negative = shown.startsWith('-')
  const body = negative ? shown.slice(1) : shown
  const words = ((): string => {
    const scientific = /^(.+)e(\d+)$/.exec(body)
    if (scientific !== null) return `${scientific[1]} times ten to the ${scientific[2]}`
    const logarithmic = /^e(\d+\.\d\d)$/.exec(body)
    if (logarithmic !== null) return `ten to the ${logarithmic[1]}`
    const unit = /^(\S+) ([A-Za-z]{2})$/.exec(body)
    if (unit !== null && !NAMES.includes(unit[2]!)) return `${unit[1]} unit ${spelled(unit[2]!)}`
    return body
  })()
  return negative ? `minus ${words}` : words
}
