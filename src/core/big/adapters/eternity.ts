import Decimal from 'break_eternity.js'
import type { BigAdapter } from './contract.ts'

export const eternityAdapter: BigAdapter<Decimal> = {
  name: 'break_eternity.js',
  fromParts: (m, e) => Decimal.fromMantissaExponent(m, e),
  log10: (x) => Decimal.log10(x).toNumber(),
  add: (a, b) => Decimal.add(a, b),
  mul: (a, b) => Decimal.mul(a, b),
  pow: (a, p) => Decimal.pow(a, p),
  cmp: (a, b) => Decimal.cmp(a, b) as -1 | 0 | 1,
  mantissa: (x) => x.mantissa,
  exponent: (x) => x.exponent,
  parse: (t) => Decimal.fromString(t),
  format: (x) => (x.mantissa === 0 ? '0e0' : `${x.mantissa}e${x.exponent}`),
}
