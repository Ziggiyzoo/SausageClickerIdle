// The mini-game interface (architecture 11). DOM-free: a game is a pure state machine moved only by `step`, so the host can
// pause it exactly, replay it from a seed and an input script, and cap it without trusting it.

// A game's own limit. Relaxed timing may stretch the session past it (architecture 11); the registry checks this raw number.
export const MAX_DURATION_MS = 30_000

export const ACTION_NAMES = ['primary', 'left', 'right', 'up', 'down', 'confirm', 'cancel'] as const
export type ActionName = (typeof ACTION_NAMES)[number]

// A game must be completable from `action` alone (WCAG 2.1.1). `select` is reached only through the digit keys, which follow the
// "Keyboard shortcuts" setting, so a game that needs `select` is not keyboard-completable with it off (deferred: phase 3).
export type GameInput =
  | { readonly kind: 'action'; readonly name: ActionName }
  | { readonly kind: 'select'; readonly index: number }
  // A fraction of the play area, so a game never sees pixels or the layout.
  | { readonly kind: 'point'; readonly x: number; readonly y: number }

export type MiniGame<S = unknown> = {
  readonly id: string
  readonly maxDurationMs: number
  readonly hint: { readonly primary: string; readonly keys: string }
  // `timeScale` is at least 1; a game slows its own pace by it (Relaxed timing).
  init(seed: number, opts: { readonly timeScale: number }): S
  step(s: S, dtMs: number, input: readonly GameInput[]): S
  isFinished(s: S): boolean
  // Monotone: a higher score is never worse.
  score(s: S): number
  // What a screen reader is told as the game plays (D37, WCAG 4.1.3). `diff` names what happened between two states, each name an
  // id the game knows; `say` turns the names that built up into one sentence. The host paces them (at most one a second), so a
  // game never knows the clock, and a game with no cues is silent apart from its start and its end.
  readonly cues?: {
    diff(before: S, after: S): readonly string[]
    say(ids: readonly string[]): string
  }
}
