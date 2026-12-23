import { fromNumber, gte, isFinite, log10, lt, mul, pow } from '../big/index.ts'
import type { Big } from '../big/index.ts'
import type { GameConfig } from '../config/index.ts'

export type Family = GameConfig['families'][number]

// One evaluation raises events for at most this many of a family's newest thresholds. The count and the bonus are exact
// whatever it is: only the notices are capped, so a save holding a counter of 1e9000000000000000 cannot make a load raise
// millions of them (security.md, untrusted input).
export const MAX_EVENTS_PER_FAMILY = 64

// Threshold `n`, counted from 0 (owner decision OD2): `base * step^n`.
export const thresholdOf = (family: Family, n: number): Big =>
  mul(fromNumber(family.base), pow(fromNumber(family.step), n))

export const generatedId = (family: Family, n: number): string => `family:${family.id}:${n}`

// The name pool in order, then again with the lap number: the first lap carries none.
export const generatedName = (family: Family, n: number): string => {
  const size = family.names.length
  const lap = Math.floor(n / size)
  const name = family.names[n % size]!
  return lap === 0 ? name : `${name} ${lap + 1}`
}

// How many thresholds `value` has reached. Found from the logarithm and then corrected by exact compares against
// `thresholdOf`, so the work does not grow with the count, and a value exactly on a threshold counts it. A counter that is
// not a finite number reaches none.
export const crossedBy = (family: Family, value: Big): number => {
  if (!isFinite(value) || lt(value, thresholdOf(family, 0))) return 0
  let reached = Math.max(1, Math.floor((log10(value) - Math.log10(family.base)) / Math.log10(family.step)) + 1)
  while (reached > 0 && lt(value, thresholdOf(family, reached - 1))) reached--
  while (gte(value, thresholdOf(family, reached))) reached++
  return reached
}
