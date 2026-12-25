// The mini-game interface (architecture 11). DOM-free: a game is a pure state machine moved only by `step`, so the host can
// pause it exactly, replay it from a seed and an input script, and cap it without trusting it.

// A game's own limit. Relaxed timing may stretch the session past it (architecture 11); the registry checks this raw number.
export const MAX_DURATION_MS = 30_000

export const ACTION_NAMES = ['primary', 'left', 'right', 'up', 'down', 'confirm', 'cancel'] as const
export type ActionName = (typeof ACTION_NAMES)[number]

// Every game is playable from `action` and `select` alone, which is what makes it keyboard-completable (WCAG 2.1.1).
export type GameInput =
  | { readonly kind: 'action'; readonly name: ActionName }
  | { readonly kind: 'select'; readonly index: number }
  // A fraction of the play area, so a game never sees pixels or the layout.
  | { readonly kind: 'point'; readonly x: number; readonly y: number }

export type MiniGame<S = unknown> = {
  readonly id: string
  readonly maxDurationMs: number
  // Text for the accessible instructions: what to do, and which keys do it.
  readonly hint: { readonly primary: string; readonly keys: string }
  // `timeScale` is at least 1; a game slows its own pace by it (Relaxed timing).
  init(seed: number, opts: { readonly timeScale: number }): S
  step(s: S, dtMs: number, input: readonly GameInput[]): S
  isFinished(s: S): boolean
  // Monotone: a higher score is never worse.
  score(s: S): number
}
