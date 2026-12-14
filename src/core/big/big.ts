import { Decimal } from './library.ts'

// The only file that touches the library for arithmetic. Swapping libraries is a change here
// and in the codec's use of fromNormalizedParts, mantissaOf and exponentOf (architecture 4.2).
export type Big = Decimal

export const ZERO: Big = Decimal.fromNumber(0)
export const ONE: Big = Decimal.fromNumber(1)

// The library's exponent limit; the codec rejects anything beyond it.
export const MAX_EXPONENT = 9e15

export const fromNumber = (n: number): Big => Decimal.fromNumber(n)
export const fromString = (s: string): Big => Decimal.fromString(s)
export const toNumber = (a: Big): number => a.toNumber()

export const add = (a: Big, b: Big): Big => Decimal.add(a, b)
export const sub = (a: Big, b: Big): Big => Decimal.sub(a, b)
export const mul = (a: Big, b: Big): Big => Decimal.mul(a, b)
export const div = (a: Big, b: Big): Big => Decimal.div(a, b)
export const neg = (a: Big): Big => Decimal.neg(a)
export const pow = (a: Big, exponent: number): Big => Decimal.pow(a, exponent)
export const log10 = (a: Big): number => Decimal.log10(a)
export const floor = (a: Big): Big => Decimal.floor(a)

// False for NaN only. Infinity saturates at the library's exponent limit, and division by
// zero returns zero, so neither is caught here.
export const isFinite = (a: Big): boolean => Number.isFinite(a.mantissa) && Number.isFinite(a.exponent)
export const cmp = (a: Big, b: Big): -1 | 0 | 1 => Decimal.cmp(a, b)
export const eq = (a: Big, b: Big): boolean => Decimal.eq(a, b)
export const gt = (a: Big, b: Big): boolean => Decimal.gt(a, b)
export const gte = (a: Big, b: Big): boolean => Decimal.gte(a, b)
export const lt = (a: Big, b: Big): boolean => Decimal.lt(a, b)
export const lte = (a: Big, b: Big): boolean => Decimal.lte(a, b)
export const max = (a: Big, b: Big): Big => Decimal.max(a, b)
export const min = (a: Big, b: Big): Big => Decimal.min(a, b)

// Codec access to the normalized representation. Callers outside core/big use encodeBig.
export const fromParts = (mantissa: number, exponent: number): Big => Decimal.fromMantissaExponent(mantissa, exponent)
export const fromNormalizedParts = (mantissa: number, exponent: number): Big =>
  Decimal.fromMantissaExponent_noNormalize(mantissa, exponent)
export const mantissaOf = (a: Big): number => a.mantissa
export const exponentOf = (a: Big): number => a.exponent
