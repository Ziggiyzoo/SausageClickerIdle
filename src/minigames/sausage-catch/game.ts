import type { BalanceConfig } from '../../core/config/index.ts'
import { createRng } from '../../core/rng/index.ts'
import { MAX_DURATION_MS } from '../types.ts'
import type { GameInput, MiniGame } from '../types.ts'

export const SAUSAGE_CATCH_ID = 'sausage-catch'
export const LANES = 5
// Not a config key: the GDD fixes only the spawn gap, burnt share, points and penalty. How long a sausage takes to fall is
// part of the game's feel and is tuned by playtest with them.
export const FALL_MS = 2000
// The host slices time at 50 ms (`MAX_STEP_MS`, which `minigames/` games may not import). A smaller gap would land several
// sausages in one slice, all judged by the final lane, and deal a huge list.
export const MIN_SPAWN_MS = 50

// Float slack for comparing game time that came from a division by `timeScale`.
const SLACK = 1e-6
const CENTER = Math.floor(LANES / 2)

// The GDD's placeholders (`SC_*` in the balance config, "Mini-games"), in the units the game uses.
export type SausageCatchParams = {
  readonly spawnMs: number
  readonly burntShare: number
  readonly points: number
  readonly burntPenalty: number
}

export const sausageCatchParams = (
  balance: Pick<BalanceConfig, 'SC_SPAWN_INTERVAL' | 'SC_BURNT_SHARE' | 'SC_POINTS' | 'SC_BURNT_PENALTY'>,
): SausageCatchParams => ({
  spawnMs: balance.SC_SPAWN_INTERVAL * 1000,
  burntShare: balance.SC_BURNT_SHARE,
  points: balance.SC_POINTS,
  burntPenalty: balance.SC_BURNT_PENALTY,
})

export type Dealt = { readonly lane: number; readonly burnt: boolean }

// Sausage k appears at k x spawnMs and lands FALL_MS later, both in game time (the session's time over `timeScale`). Every
// sausage is dealt from the seed at `init`, so a run is a pure function of the seed and the inputs.
export type CatchState = {
  readonly params: SausageCatchParams
  readonly timeScale: number
  readonly elapsedMs: number
  readonly lane: number
  readonly dealt: readonly Dealt[]
  readonly landed: number
  readonly caught: number
  readonly burntCaught: number
  // Clamped at 0 at every catch, in order, so a good catch always raises it (AC 3) and a burnt one cannot take it below 0.
  readonly score: number
}

export const scoreAfter = (params: SausageCatchParams, score: number, burnt: boolean): number =>
  Math.max(0, burnt ? score - params.burntPenalty : score + params.points)

const limitOf = (s: CatchState) => MAX_DURATION_MS * s.timeScale

const move = (lane: number, input: GameInput): number => {
  if (input.kind === 'point') return Math.min(LANES - 1, Math.floor(input.x * LANES))
  if (input.kind !== 'action') return lane
  if (input.name === 'left') return Math.max(0, lane - 1)
  if (input.name === 'right') return Math.min(LANES - 1, lane + 1)
  if (input.name === 'primary') return CENTER
  return lane
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

export const createSausageCatch = (params: SausageCatchParams): MiniGame<CatchState> => {
  if (!(params.spawnMs >= MIN_SPAWN_MS))
    throw new RangeError(`Sausage Catch needs a spawn gap of at least ${MIN_SPAWN_MS} ms`)
  return {
    id: SAUSAGE_CATCH_ID,
    maxDurationMs: MAX_DURATION_MS,
    hint: {
      primary: `Catch the falling sausages with the catcher: each is worth ${plural(params.points, 'point')}. A burnt sausage costs you ${plural(params.burntPenalty, 'point')}, so let it fall.`,
      keys: 'The left and right arrow keys move the catcher (A and D too, when keyboard shortcuts are on). Press or drag in the play area to move it there. Space or the Action button centers it.',
    },
    init: (seed, { timeScale }) => {
      const stream = createRng(seed).stream('minigame')
      const count = Math.floor((MAX_DURATION_MS - FALL_MS + SLACK) / params.spawnMs) + 1
      const dealt: Dealt[] = []
      for (let k = 0; k < count; k++) dealt.push({ lane: stream.int(LANES), burnt: stream.next() < params.burntShare })
      return { params, timeScale, elapsedMs: 0, lane: CENTER, dealt, landed: 0, caught: 0, burntCaught: 0, score: 0 }
    },
    step: (s, dtMs, input) => {
      if (s.elapsedMs + SLACK >= limitOf(s)) return s
      let lane = s.lane
      // Moves are read before landings, so a move in the same 50 ms slice as a landing counts.
      for (const i of input) lane = move(lane, i)
      const elapsedMs = Math.min(s.elapsedMs + dtMs, limitOf(s))
      const t = elapsedMs / s.timeScale
      let { landed, caught, burntCaught, score } = s
      while (landed < s.dealt.length && landed * s.params.spawnMs + FALL_MS <= t + SLACK) {
        const sausage = s.dealt[landed]!
        if (sausage.lane === lane) {
          if (sausage.burnt) burntCaught++
          else caught++
          score = scoreAfter(s.params, score, sausage.burnt)
        }
        landed++
      }
      return { ...s, elapsedMs, lane, landed, caught, burntCaught, score }
    },
    isFinished: (s) => s.elapsedMs + SLACK >= limitOf(s),
    score: (s) => s.score,
    cues: {
      // A landing is a catch or a burnt catch when the catcher's lane took it, a miss when a good sausage fell past, and nothing
      // when a burnt one did (it was dodged). The counts say which; the deal says what landed.
      diff: (before, after) => {
        const out: string[] = []
        let goodLanded = 0
        for (let k = before.landed; k < after.landed; k++) if (!after.dealt[k]!.burnt) goodLanded++
        for (let i = before.caught; i < after.caught; i++) out.push('caught')
        for (let i = before.burntCaught; i < after.burntCaught; i++) out.push('burnt')
        for (let i = 0; i < goodLanded - (after.caught - before.caught); i++) out.push('missed')
        return out
      },
      say: (ids) => {
        const count = (id: string) => ids.filter((x) => x === id).length
        const parts: string[] = []
        if (count('caught') > 0) parts.push(`Caught ${plural(count('caught'), 'sausage')}.`)
        if (count('burnt') > 0) parts.push(`Caught ${plural(count('burnt'), 'burnt sausage')}.`)
        if (count('missed') > 0) parts.push(`Missed ${plural(count('missed'), 'sausage')}.`)
        return parts.join(' ')
      },
    },
  }
}

// `index` is the sausage's place in the deal, which stays the same while it falls (a stable key for the view).
export type FallingView = {
  readonly index: number
  readonly lane: number
  readonly burnt: boolean
  readonly fall: number
}
export type CatchView = {
  readonly lanes: number
  readonly lane: number
  readonly caught: number
  readonly burntCaught: number
  readonly burntPenalty: number
  // Oldest first; `fall` runs from 0 (just appeared) to just under 1 (about to land).
  readonly falling: readonly FallingView[]
}

export const catchView = (s: CatchState, steps?: number): CatchView => {
  const t = s.elapsedMs / s.timeScale
  const falling: FallingView[] = []
  for (let k = s.landed; k < s.dealt.length; k++) {
    const age = t - k * s.params.spawnMs
    if (age < 0) break
    const fall = Math.min(1 - Number.EPSILON, age / FALL_MS)
    falling.push({
      index: k,
      lane: s.dealt[k]!.lane,
      burnt: s.dealt[k]!.burnt,
      fall: steps === undefined ? fall : Math.floor(fall * steps) / steps,
    })
  }
  return {
    lanes: LANES,
    lane: s.lane,
    caught: s.caught,
    burntCaught: s.burntCaught,
    burntPenalty: s.params.burntPenalty,
    falling,
  }
}
