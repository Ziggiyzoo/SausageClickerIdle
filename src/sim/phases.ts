import type { Core, GameState } from '../core/index.ts'

export type Phase = { readonly finalRegion: number }

export const PHASE_1 = { finalRegion: 0 } satisfies Phase
export const PHASES: ReadonlyMap<number, Phase> = new Map([[1, PHASE_1]])

export const phaseWinCheck = (core: Core, phase: Phase) => {
  const finalLocation = core.config.regions[phase.finalRegion]!.locations.length - 1
  return (state: GameState): GameState['win'] =>
    state.region === phase.finalRegion && (state.location === finalLocation || state.endOfSlice) ? state.win : null
}
