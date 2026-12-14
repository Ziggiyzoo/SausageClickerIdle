import { add, cmp, exponentOf, fromParts, log10, mantissaOf, mul, pow } from '../big.ts'
import type { Big } from '../big.ts'
import { decodeBig, encodeBig } from '../codec.ts'
import type { BigAdapter } from './contract.ts'

// Runs the contract through the real facade and codec, so a wrapper bug cannot hide.
export const infinityAdapter: BigAdapter<Big> = {
  name: 'break_infinity.js (facade)',
  fromParts,
  log10,
  add,
  mul,
  pow,
  cmp,
  mantissa: mantissaOf,
  exponent: exponentOf,
  parse: decodeBig,
  format: encodeBig,
}
