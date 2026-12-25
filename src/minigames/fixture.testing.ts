// A game for driving the host, the registry and the input layer before Sausage Catch exists (Story 9.3). It is imported by
// tests and by the debug build's "Mini-game host check", never by the release registry.
import type { GameConfig } from '../core/config/index.ts'
import type { GameInput, MiniGame } from './types.ts'

export const TAP_TARGET = 5

// scripts/check-release-bundle.mjs fails a production build that contains this, which proves the test game was left out.
// It sits in the game's state so that it stays wherever the game does.
export const TEST_GAME_MARKER = '__SC_TEST_GAME__'

type TapState = {
  readonly seed: number
  readonly timeScale: number
  readonly elapsedMs: number
  readonly taps: number
  readonly marker: string
}

const isTap = (input: GameInput) => (input.kind === 'action' ? input.name === 'primary' : true)

// Every route a player has reaches it: Space or Action (`primary`), a number key or option (`select`) and a pointer press
// (`point`). It never finishes by itself without TAP_TARGET taps, so a session left alone ends at its limit.
export const tapGame: MiniGame<TapState> = {
  id: 'tap-test',
  maxDurationMs: 3000,
  hint: { primary: 'Tap as fast as you can.', keys: 'Space taps. A number key or a press also taps.' },
  init: (seed, { timeScale }) => ({ seed, timeScale, elapsedMs: 0, taps: 0, marker: TEST_GAME_MARKER }),
  step: (s, dtMs, input) => ({ ...s, elapsedMs: s.elapsedMs + dtMs, taps: s.taps + input.filter(isTap).length }),
  isFinished: (s) => s.taps >= TAP_TARGET,
  score: (s) => s.taps,
}

export const tapGameConfig: GameConfig['minigames'][number] = {
  id: 'tap-test',
  name: 'Tap test',
  unlock: { kind: 'start' },
  bands: [
    { id: 'bad', minScore: 0, bandFraction: 0.4 },
    { id: 'ok', minScore: 2, bandFraction: 0.6 },
    { id: 'good', minScore: 3, bandFraction: 0.8 },
    { id: 'perfect', minScore: 5, bandFraction: 1 },
  ],
}
