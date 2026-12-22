import { encodeBig, isFinite } from '../../core/big/index.ts'
import type { Big } from '../../core/big/index.ts'

export type NumberFormat = 'named' | 'scientific' | 'logarithmic'
// Story 7.6 owns the settings object and its storage; this is the one field the formats read.
export type FormatSettings = Readonly<{ numberFormat: NumberFormat }>

// Short-scale names for 10^(3n+3), n = 1 (million) to 100 (centillion). Conway-Wechsler joins (see the Story 7.5 spec,
// Design Notes) except 15, 16 and 19, which keep the common dictionary spellings. Pinned by format.test.ts.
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

// The name of 10^(3n+3): the dictionary names, then aa to zz, then Aa to Zz, then nothing.
export const unitName = (n: number): string | undefined => {
  if (!Number.isInteger(n) || n < 1 || n > LAST_INDEX) return undefined
  if (n < FIRST_LETTER_INDEX) return NAMES[n - 1]
  const k = n - FIRST_LETTER_INDEX
  const letters = k < LETTERS_PER_RANGE ? [LOWER, LOWER] : [UPPER, LOWER]
  const j = k % LETTERS_PER_RANGE
  return letters[0]![Math.floor(j / 26)]! + letters[1]![j % 26]!
}

// Mantissa digits (one digit, then a fraction) times 10^shift, cut to two decimals with trailing zeros dropped. The cut
// is on the digit string, never a float product, so a mantissa of 9.999999999999999 cannot round up to 10.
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

// The log is the exponent plus log10 of the mantissa, so only the mantissa's log is cut to hundredths. A float log can land
// a few ulps above a hundredth boundary (2.1877616239495525 has log 0.33999..., the float says 0.34), which would read a
// hundredth high; the 1e-9 pulls the cut down so the text never reads above the value. Only a mantissa of exactly 1 sits on a boundary.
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
  if (!isFinite(value)) return 'NaN'
  let parts: ReturnType<typeof split>
  try {
    parts = split(value)
  } catch {
    // encodeBig refuses an exponent past the library limit, which arithmetic can overflow to.
    return 'NaN'
  }
  const { negative, digits, exponent } = parts
  const render = Object.hasOwn(FORMATS, settings.numberFormat) ? FORMATS[settings.numberFormat] : named
  const body = exponent < PLAIN_BELOW_EXPONENT ? scaled(digits, exponent) : render(digits, exponent)
  return negative && body !== '0' ? `-${body}` : body
}
