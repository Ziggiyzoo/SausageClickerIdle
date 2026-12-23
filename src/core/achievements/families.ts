import { fromNumber, gte, isFinite, log10, lt, mul, pow } from '../big/index.ts'
import type { Big } from '../big/index.ts'
import type { GameConfig } from '../config/index.ts'

export type Family = GameConfig['families'][number]

// One evaluation raises events for at most this many of a family's newest thresholds. The count and the bonus are exact
// whatever it is: only the notices are capped, so a save holding a counter of 1e9000000000000000 cannot make a load raise
// millions of them (security.md, untrusted input).
export const MAX_EVENTS_PER_FAMILY = 64

// Counted from 0 (owner decision OD2): the first threshold is `base`.
export const thresholdOf = (family: Family, n: number): Big =>
  mul(fromNumber(family.base), pow(fromNumber(family.step), n))

export const generatedId = (family: Family, n: number): string => `family:${family.id}:${n}`

export const generatedName = (family: Family, n: number): string => {
  const size = family.names.length
  const lap = Math.floor(n / size)
  const name = family.names[n % size]!
  return lap === 0 ? name : `${name} ${lap + 1}`
}

// The logarithm is only an estimate (float error), so exact compares against `thresholdOf` settle it and a value exactly
// on a threshold counts it. The loops stop at the largest safe integer: past it `reached++` changes nothing, and a count
// above it would not fit the save.
export const crossedBy = (family: Family, value: Big): number => {
  if (!isFinite(value) || lt(value, thresholdOf(family, 0))) return 0
  const estimate = Math.floor((log10(value) - Math.log10(family.base)) / Math.log10(family.step)) + 1
  let reached = Math.min(Math.max(1, estimate), Number.MAX_SAFE_INTEGER)
  while (reached > 0 && lt(value, thresholdOf(family, reached - 1))) reached--
  while (reached < Number.MAX_SAFE_INTEGER && gte(value, thresholdOf(family, reached))) reached++
  return Math.min(reached, Number.MAX_SAFE_INTEGER)
}
