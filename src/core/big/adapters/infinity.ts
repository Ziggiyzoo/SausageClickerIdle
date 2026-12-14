import { Decimal } from '../library.ts'
import type { BigAdapter } from './contract.ts'

export const infinityAdapter: BigAdapter<Decimal> = {
  name: 'break_infinity.js',
  fromParts: (m, e) => Decimal.fromMantissaExponent(m, e),
  log10: (x) => Decimal.log10(x),
  add: (a, b) => Decimal.add(a, b),
  mul: (a, b) => Decimal.mul(a, b),
  pow: (a, p) => Decimal.pow(a, p),
  cmp: (a, b) => Decimal.cmp(a, b),
  mantissa: (x) => x.mantissa,
  exponent: (x) => x.exponent,
  parse: (t) => Decimal.fromString(t),
  format: (x) => (x.mantissa === 0 ? '0e0' : `${x.mantissa}e${x.exponent}`),
}
