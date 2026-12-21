import type { Stage } from './types.ts'

// A ratio under 1 means waiting finished sooner.
export const moveOnStage = (held: { stages: readonly Stage[] }, quick: { stages: readonly Stage[] }): Stage | null => {
  const a = held.stages.find((s) => s.kind === 'region')
  const b = quick.stages.find((s) => s.kind === 'region')
  if (a === undefined || b === undefined || a.id !== b.id) return null
  if (!(a.durationSec > 0) || !Number.isFinite(a.durationSec)) return null
  if (!(b.durationSec > 0) || !Number.isFinite(b.durationSec)) return null
  return {
    kind: 'moveOn',
    id: a.id,
    reachedAtSec: a.reachedAtSec,
    durationSec: a.durationSec,
    ratioToPrevious: null,
    value: a.durationSec / b.durationSec,
  }
}

// The held run with its pair's move-on stage added, as the CLI and the golden report both build it.
export const withMoveOn = <R extends { stages: readonly Stage[] }>(
  result: R,
  partner: { stages: readonly Stage[] } | null,
): R => {
  const paired = partner === null ? null : moveOnStage(result, partner)
  return paired === null ? result : { ...result, stages: [...result.stages, paired] }
}
