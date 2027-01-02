import type { Core, GameState } from '../core/index.ts'
import * as phase1 from '../data/targets/phase1.ts'
import * as phase2 from '../data/targets/phase2.ts'

export type Phase = { readonly finalRegion: number | 'dimensionUnlockRegion' }

type RegisteredPhase = Phase & { readonly targetData: PhaseTargetData }
export type PhaseTargetData = {
  readonly targetsFor: typeof phase1.targetsFor
  readonly profileGroups: typeof phase1.profileGroups
  readonly stageDefsFor: typeof phase2.stageDefsFor
}

const phase1Targets: PhaseTargetData = {
  targetsFor: phase1.targetsFor,
  profileGroups: phase1.profileGroups,
  stageDefsFor: () => phase1.stageDefs,
}

export const PHASE_1 = { finalRegion: 0, targetData: phase1Targets } satisfies RegisteredPhase

export const PHASES: ReadonlyMap<number, RegisteredPhase> = new Map<number, RegisteredPhase>([
  [1, PHASE_1],
  [2, { finalRegion: 'dimensionUnlockRegion', targetData: phase2 }],
])

export const phaseWinCheck = (core: Core, phase: Phase) => {
  const finalRegion =
    phase.finalRegion === 'dimensionUnlockRegion' ? core.config.dimensionUnlockRegion - 1 : phase.finalRegion
  const finalLocation = core.config.regions[finalRegion]!.locations.length - 1
  return (state: GameState): GameState['win'] =>
    state.region === finalRegion && state.location === finalLocation ? state.win : null
}
