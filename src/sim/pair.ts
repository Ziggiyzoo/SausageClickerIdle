import type { Stage } from './types.ts'

// The move-on delay measurement (Story 5.2, owner decision OD3): the held run's region 1 time over
// the same seed's quick run, so a ratio under 1 means waiting finished the region sooner. It rides
// on the held run, which the `move-on-delay` target judges; null when either run has no region
// stage (it did not finish) or the quick run took no time.
export const moveOnStage = (held: { stages: readonly Stage[] }, quick: { stages: readonly Stage[] }): Stage | null => {
  const a = held.stages.find((s) => s.kind === 'region')
  const b = quick.stages.find((s) => s.kind === 'region')
  if (a === undefined || b === undefined || !(b.durationSec > 0)) return null
  return {
    kind: 'moveOn',
    id: a.id,
    reachedAtSec: a.reachedAtSec,
    durationSec: a.durationSec,
    ratioToPrevious: null,
    value: a.durationSec / b.durationSec,
  }
}
