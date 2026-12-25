import { ACTION_NAMES } from './types.ts'
import type { GameInput, MiniGame } from './types.ts'

export type Rewards = 'claim' | 'none'
export type SessionStatus = 'idle' | 'playing' | 'paused' | 'finished'

// What the host hands over when a session ends in `claim` mode: a game and a score, never a payment. The caller turns it into
// a band and a core action (Stories 9.5 and 9.6); this module holds nothing that could send one, and a test scans for that.
export type Claim = { readonly gameId: string; readonly score: number }
export type SessionResult = {
  readonly gameId: string
  readonly score: number
  readonly finishedBy: 'game' | 'limit'
  readonly claim: Claim | null
}

export type SessionDeps<S> = {
  readonly game: MiniGame<S>
  // An integer in [0, 2^32). Drawn from the `minigame` stream by the caller (the stream is saved state, so drawing it is a
  // core action: Story 9.5); tests pass a literal.
  readonly seed: number
  // Read once by the caller and fixed for the session. At least 1: Relaxed timing never shortens a game.
  readonly timeScale: number
  readonly rewards: Rewards
}

export type Session<S> = {
  readonly rewards: Rewards
  status(): SessionStatus
  start(): void
  // The only way time moves. Ignored unless playing, so a paused session loses nothing and gains nothing.
  advance(dtMs: number, inputs?: readonly GameInput[]): void
  pause(): void
  resume(): void
  elapsedMs(): number
  limitMs(): number
  score(): number
  gameState(): S
  result(): SessionResult | null
}

// The host steps a game in fixed slices of this length, carrying the remainder to the next `advance`, so a slow frame cannot
// make a falling object skip through the catcher and the same input script gives the same result at any frame rate. An input
// waits for the next slice that runs; only the last slice before the limit is shorter.
export const MAX_STEP_MS = 50
export const MAX_WAITING_INPUTS = 64

const SEED_LIMIT = 2 ** 32

// Input comes from the DOM through the input layer, so it is checked again here (ASVS 2.2.1) and a bad one is dropped.
const isValid = (input: unknown): input is GameInput => {
  if (input === null || typeof input !== 'object') return false
  const i = input as { kind?: unknown; name?: unknown; index?: unknown; x?: unknown; y?: unknown }
  if (i.kind === 'action') return (ACTION_NAMES as readonly unknown[]).includes(i.name)
  if (i.kind === 'select') return typeof i.index === 'number' && Number.isInteger(i.index) && i.index >= 0
  if (i.kind === 'point') {
    const inside = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1
    return inside(i.x) && inside(i.y)
  }
  return false
}

export const createSession = <S>({ game, seed, timeScale, rewards }: SessionDeps<S>): Session<S> => {
  if (!Number.isInteger(seed) || seed < 0 || seed >= SEED_LIMIT)
    throw new RangeError(`seed must be an integer in [0, 2^32), got ${String(seed)}`)
  if (!Number.isFinite(game.maxDurationMs) || game.maxDurationMs <= 0)
    throw new RangeError(`maxDurationMs must be a finite number above 0, got ${String(game.maxDurationMs)}`)
  if (!Number.isFinite(timeScale) || timeScale < 1)
    throw new RangeError(`timeScale must be a finite number of at least 1, got ${String(timeScale)}`)
  const limit = game.maxDurationMs * timeScale
  let state = game.init(seed, { timeScale })
  let status: SessionStatus = 'idle'
  let elapsed = 0
  let carry = 0
  let waiting: readonly GameInput[] = []
  let finishedBy: 'game' | 'limit' | null = null

  // The score is what a band is resolved from, and `resolveBand` refuses anything that is not finite and at least 0.
  const score = () => {
    const raw = game.score(state)
    return Number.isFinite(raw) && raw > 0 ? raw : 0
  }
  const finish = (by: 'game' | 'limit') => {
    status = 'finished'
    finishedBy = by
  }

  return {
    rewards,
    status: () => status,
    start: () => {
      if (status !== 'idle') throw new Error('the session has already started')
      status = 'playing'
      if (game.isFinished(state)) finish('game')
    },
    advance: (dtMs, inputs = []) => {
      if (!Number.isFinite(dtMs) || dtMs < 0)
        throw new RangeError(`dtMs must be a finite number >= 0, got ${String(dtMs)}`)
      if (status !== 'playing') return
      waiting = [...waiting, ...inputs.filter(isValid)].slice(0, MAX_WAITING_INPUTS)
      carry += dtMs
      // Each pass spends a whole slice of `carry`, so the loop ends.
      while (status === 'playing') {
        const slice = Math.min(MAX_STEP_MS, limit - elapsed)
        if (carry < slice) break
        state = game.step(state, slice, waiting)
        waiting = []
        carry -= slice
        // Whole slices keep `elapsed` exact, and the last slice is `limit - elapsed`, so this lands on the limit itself.
        elapsed += slice
        if (game.isFinished(state)) finish('game')
        else if (elapsed >= limit) finish('limit')
      }
    },
    pause: () => {
      if (status === 'playing') status = 'paused'
    },
    resume: () => {
      if (status === 'paused') status = 'playing'
    },
    elapsedMs: () => elapsed,
    limitMs: () => limit,
    score,
    gameState: () => state,
    result: () =>
      status === 'finished' && finishedBy !== null
        ? {
            gameId: game.id,
            score: score(),
            finishedBy,
            claim: rewards === 'claim' ? { gameId: game.id, score: score() } : null,
          }
        : null,
  }
}
