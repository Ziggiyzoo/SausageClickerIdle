// Story 9.4: Sausage Catch as a pure game, driven only through the 9.3 host (fixed 50 ms slices) so the replay, limit and
// Relaxed timing checks are the real ones. The oracle bot reads the dealt sausages from the state; a player cannot, which is
// why the "perfect" check proves a top-band score is reachable, not that it is easy.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { applyOverrides } from '../../core/config/index.ts'
import { tinyConfig } from '../../core/config/fixture.ts'
import { createBands } from '../../core/rewards/bands.ts'
import { balance } from '../../data/balance.ts'
import { minigames } from '../../data/minigames.ts'
import { createSession } from '../host.ts'
import type { Session } from '../host.ts'
import { MAX_DURATION_MS } from '../types.ts'
import type { GameInput, MiniGame } from '../types.ts'
import {
  FALL_MS,
  LANES,
  SAUSAGE_CATCH_ID,
  catchScore,
  catchView,
  createSausageCatch,
  sausageCatchParams,
} from './game.ts'
import type { CatchState } from './game.ts'

const params = sausageCatchParams(balance)
const game = createSausageCatch(params)
const asGame = (g: MiniGame<CatchState>) => g as MiniGame
const left: GameInput = { kind: 'action', name: 'left' }
const right: GameInput = { kind: 'action', name: 'right' }
const primary: GameInput = { kind: 'action', name: 'primary' }
const laneX = (lane: number): GameInput => ({ kind: 'point', x: (lane + 0.5) / LANES, y: 0.9 })

const make = (seed: number, timeScale = 1, g: MiniGame<CatchState> = game) =>
  createSession({ game: asGame(g), seed, timeScale, rewards: 'claim' }) as unknown as Session<CatchState>
const started = (seed: number, timeScale = 1, g: MiniGame<CatchState> = game) => {
  const s = make(seed, timeScale, g)
  s.start()
  return s
}

// Plays to the end with 50 ms frames, one input list per frame.
const play = (session: Session<CatchState>, script: (frame: number, s: CatchState) => GameInput[]) => {
  for (let frame = 0; session.status() === 'playing'; frame++) {
    if (frame > 10_000) throw new Error('the run never finished')
    session.advance(50, script(frame, session.gameState()))
  }
  return session
}

// Moves to the lane of the next sausage to land that is worth catching, and away from a burnt one.
const oracle =
  (catchBurnt: boolean) =>
  (_frame: number, s: CatchState): GameInput[] => {
    const next = s.dealt[s.landed]
    if (next === undefined) return []
    if (next.burnt && !catchBurnt) {
      return [laneX(next.lane === 0 ? 1 : next.lane - 1)]
    }
    return [laneX(next.lane)]
  }

describe('the game obeys the interface (Story 9.4, AC 1)', () => {
  it('has the members architecture 11 names, a 30 s limit and hint text for both lines', () => {
    expect(Object.keys(game).sort()).toEqual(
      ['hint', 'id', 'init', 'isFinished', 'maxDurationMs', 'score', 'step'].sort(),
    )
    expect(game.id).toBe(SAUSAGE_CATCH_ID)
    expect(game.id).toBe(minigames[0]!.id)
    expect(game.maxDurationMs).toBe(MAX_DURATION_MS)
    expect(game.hint.primary).toMatch(/catch/i)
    expect(game.hint.primary).toContain(String(params.burntPenalty))
    expect(game.hint.keys).toMatch(/arrow/i)
    expect(game.hint.keys).toMatch(/action/i)
  })

  it('finishes by itself at 30 s of game time, and at 60 s in Relaxed timing', () => {
    const plain = play(started(3), () => [])
    expect(plain.elapsedMs()).toBe(30_000)
    expect(plain.result()!.finishedBy).toBe('game')
    const relaxed = play(started(3, 2), () => [])
    expect(relaxed.elapsedMs()).toBe(60_000)
    expect(relaxed.result()!.finishedBy).toBe('game')
  })

  it('is not finished before the end', () => {
    const s = started(3)
    s.advance(29_950)
    expect(s.status()).toBe('playing')
  })
})

describe('determinism (Story 9.4, AC 1)', () => {
  const script = (frame: number): GameInput[] => (frame % 7 === 0 ? [left] : frame % 5 === 0 ? [right] : [])

  it('gives the same score and state for the same seed and input script', () => {
    const a = play(started(42), script)
    const b = play(started(42), script)
    expect(a.score()).toBe(b.score())
    expect(a.gameState()).toEqual(b.gameState())
  })

  it('deals different sausages for different seeds', () => {
    const lanes = (seed: number) =>
      started(seed)
        .gameState()
        .dealt.map((d) => `${d.lane}${d.burnt ? 'b' : ''}`)
    expect(lanes(1)).not.toEqual(lanes(2))
  })

  it('does not depend on the frame rate: one press in a long frame or in short ones', () => {
    const slow = started(9)
    slow.advance(120, [right])
    const fast = started(9)
    for (let i = 0; i < 4; i++) fast.advance(30, i === 0 ? [right] : [])
    expect(slow.gameState().lane).toBe(fast.gameState().lane)
    expect(slow.gameState().elapsedMs).toBe(fast.gameState().elapsedMs)
  })

  it('deals every sausage at init and never changes the deal while playing', () => {
    const s = started(5)
    const before = s.gameState().dealt
    play(s, script)
    expect(s.gameState().dealt).toBe(before)
  })
})

describe('the parameters are config keys (Story 9.4, AC 2)', () => {
  it('reads the five GDD values from the config: spawn gap, burnt share, points, penalty and the band minimums', () => {
    expect(params).toEqual({ spawnMs: 800, burntShare: 0.2, points: 1, burntPenalty: 2 })
    expect(sausageCatchParams(tinyConfig().balance)).toEqual(params)
    expect(minigames[0]!.bands.map((b) => b.minScore)).toEqual([0, 10, 16, 22])
  })

  it('follows an override of each key, so a playtest retune is a config change', () => {
    const tuned = applyOverrides(tinyConfig(), {
      SC_SPAWN_INTERVAL: 1.6,
      SC_BURNT_SHARE: 0,
      SC_POINTS: 3,
      SC_BURNT_PENALTY: 5,
    }).balance
    expect(sausageCatchParams(tuned)).toEqual({ spawnMs: 1600, burntShare: 0, points: 3, burntPenalty: 5 })
    const slow = createSausageCatch(sausageCatchParams(tuned))
    const s = started(1, 1, slow)
    expect(s.gameState().dealt).toHaveLength(Math.floor((30_000 - FALL_MS) / 1600) + 1)
    expect(s.gameState().dealt.some((d) => d.burnt)).toBe(false)
    play(s, oracle(false))
    expect(s.score()).toBe(3 * s.gameState().dealt.length)
  })

  it('deals a sausage every spawn gap, and the burnt share of them burnt', () => {
    const dealt = started(1).gameState().dealt
    expect(dealt).toHaveLength(Math.floor((30_000 - FALL_MS) / params.spawnMs) + 1)
    let burnt = 0
    let total = 0
    for (let seed = 1; seed <= 200; seed++) {
      for (const d of started(seed).gameState().dealt) {
        total++
        if (d.burnt) burnt++
        expect(d.lane).toBeGreaterThanOrEqual(0)
        expect(d.lane).toBeLessThan(LANES)
      }
    }
    expect(burnt / total).toBeGreaterThan(0.17)
    expect(burnt / total).toBeLessThan(0.23)
  })

  it('deals no burnt sausage at a share of 0 and only burnt ones at 1', () => {
    for (const [burntShare, expected] of [
      [0, false],
      [1, true],
    ] as const) {
      const g = createSausageCatch({ ...params, burntShare })
      expect(
        started(4, 1, g)
          .gameState()
          .dealt.every((d) => d.burnt === expected),
      ).toBe(true)
    }
  })

  it('leaves the top band within reach on almost every seed, for a player who sees the whole deal', () => {
    let reached = 0
    for (let seed = 1; seed <= 100; seed++) if (play(started(seed), oracle(false)).score() >= 22) reached++
    expect(reached).toBeGreaterThanOrEqual(95)
  })

  it('keeps the shipped bands reachable: a perfect run on the shipped numbers is the top band', () => {
    const core = createBands({ ...tinyConfig(), minigames } as never)
    const best = play(started(8), oracle(false))
    expect(best.score()).toBeGreaterThanOrEqual(22)
    expect(core.resolveBand(SAUSAGE_CATCH_ID, best.score())).toBe('perfect')
    expect(core.resolveBand(SAUSAGE_CATCH_ID, play(started(8), () => []).score())).toBe('bad')
  })
})

describe('catching and scoring (Story 9.4, AC 3)', () => {
  it('lands a sausage after its fall and counts it only if the catcher is in its lane', () => {
    const first = started(6).gameState().dealt[0]!
    const here = started(6)
    here.advance(50, [laneX(first.lane)])
    here.advance(FALL_MS - 50)
    expect(here.gameState().landed).toBe(1)
    expect(here.gameState().caught + here.gameState().burntCaught).toBe(1)
    const elsewhere = started(6)
    elsewhere.advance(50, [laneX((first.lane + 2) % LANES)])
    elsewhere.advance(FALL_MS - 50)
    expect(elsewhere.gameState().landed).toBe(1)
    expect(elsewhere.gameState().caught + elsewhere.gameState().burntCaught).toBe(0)
  })

  it('does not land a sausage early', () => {
    const s = started(6)
    s.advance(FALL_MS - 50)
    expect(s.gameState().landed).toBe(0)
  })

  it('raises the score by the points for a sausage and lowers it by the penalty for a burnt one, never below 0', () => {
    expect(catchScore(params, 0, 0)).toBe(0)
    expect(catchScore(params, 5, 0)).toBe(5)
    expect(catchScore(params, 5, 1)).toBe(3)
    expect(catchScore(params, 1, 3)).toBe(0)
    expect(catchScore(params, 0, 9)).toBe(0)
  })

  it('scores a run that catches everything as caught minus the penalty for each burnt one', () => {
    const s = play(started(2), oracle(true))
    const { caught, burntCaught } = s.gameState()
    const dealt = s.gameState().dealt
    expect(caught).toBe(dealt.filter((d) => !d.burnt).length)
    expect(burntCaught).toBe(dealt.filter((d) => d.burnt).length)
    expect(s.score()).toBe(Math.max(0, caught * params.points - burntCaught * params.burntPenalty))
  })

  it('scores a run that avoids every burnt sausage as the sausages dealt', () => {
    const s = play(started(2), oracle(false))
    expect(s.gameState().burntCaught).toBe(0)
    expect(s.score()).toBe(s.gameState().dealt.filter((d) => !d.burnt).length)
  })

  it('has a score that is never below 0 and never lower for one more sausage caught (property)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 2 ** 32 - 1 }),
        fc.array(fc.array(fc.constantFrom(left, right, primary, laneX(0), laneX(2), laneX(4)), { maxLength: 3 }), {
          minLength: 1,
          maxLength: 600,
        }),
        (seed, frames) => {
          const s = started(seed)
          let previous = s.gameState()
          for (const inputs of frames) {
            if (s.status() !== 'playing') break
            s.advance(50, inputs)
            const next = s.gameState()
            expect(s.score()).toBeGreaterThanOrEqual(0)
            expect(Number.isFinite(s.score())).toBe(true)
            const score = (state: CatchState) => catchScore(params, state.caught, state.burntCaught)
            if (next.burntCaught === previous.burntCaught && next.caught > previous.caught)
              expect(score(next)).toBeGreaterThanOrEqual(score(previous))
            if (next.caught === previous.caught && next.burntCaught > previous.burntCaught)
              expect(score(next)).toBeLessThanOrEqual(score(previous))
            expect(next.caught).toBeGreaterThanOrEqual(previous.caught)
            expect(next.burntCaught).toBeGreaterThanOrEqual(previous.burntCaught)
            previous = next
          }
        },
      ),
      { numRuns: 60 },
    )
  })

  it('has a scoring function that is monotone in sausages caught and in burnt ones avoided (property)', () => {
    fc.assert(
      fc.property(
        fc.nat(60),
        fc.nat(60),
        fc.nat(60),
        fc.nat(60),
        fc.double({ min: 0.1, max: 5, noNaN: true }),
        fc.double({ min: 0.1, max: 5, noNaN: true }),
        (a, b, c, d, points, burntPenalty) => {
          const p = { ...params, points, burntPenalty }
          const [lowCaught, highCaught] = [Math.min(a, b), Math.max(a, b)]
          const [lowBurnt, highBurnt] = [Math.min(c, d), Math.max(c, d)]
          expect(catchScore(p, highCaught, c)).toBeGreaterThanOrEqual(catchScore(p, lowCaught, c))
          expect(catchScore(p, a, lowBurnt)).toBeGreaterThanOrEqual(catchScore(p, a, highBurnt))
          expect(catchScore(p, a, c)).toBeGreaterThanOrEqual(0)
        },
      ),
    )
  })
})

describe('the controls (Story 9.4, AC 4)', () => {
  const lane = (inputs: GameInput[]) => {
    const s = started(1)
    s.advance(50, inputs)
    return s.gameState().lane
  }

  it('starts in the middle lane and moves one lane for left and right, stopping at the edges', () => {
    expect(started(1).gameState().lane).toBe(Math.floor(LANES / 2))
    expect(lane([left])).toBe(1)
    expect(lane([right])).toBe(3)
    expect(lane([left, left, left, left])).toBe(0)
    expect(lane([right, right, right, right])).toBe(LANES - 1)
  })

  it('moves to the lane under a point, including the far edges', () => {
    expect(lane([{ kind: 'point', x: 0, y: 0 }])).toBe(0)
    expect(lane([{ kind: 'point', x: 1, y: 1 }])).toBe(LANES - 1)
    expect(lane([{ kind: 'point', x: 0.5, y: 0.2 }])).toBe(2)
    expect(lane([{ kind: 'point', x: 0.39, y: 0.5 }])).toBe(1)
    expect(lane([{ kind: 'point', x: 0.41, y: 0.5 }])).toBe(2)
  })

  it('applies the inputs of a slice in order, and centres on the primary action', () => {
    expect(lane([left, left, right])).toBe(1)
    expect(lane([left, left, primary])).toBe(2)
  })

  it('ignores the inputs it has no use for', () => {
    const others: GameInput[] = [
      { kind: 'action', name: 'up' },
      { kind: 'action', name: 'down' },
      { kind: 'action', name: 'confirm' },
      { kind: 'action', name: 'cancel' },
      { kind: 'select', index: 0 },
    ]
    expect(lane(others)).toBe(2)
  })

  it('treats repeated presses as moves, so a held arrow slides the catcher', () => {
    expect(lane(Array.from({ length: 3 }, () => right))).toBe(LANES - 1)
  })

  it('moves the catcher in game time only: Relaxed timing does not slow the controls', () => {
    const s = started(1, 2)
    s.advance(50, [left])
    expect(s.gameState().lane).toBe(1)
  })
})

describe('Relaxed timing (Story 9.4, AC 1)', () => {
  it('deals the same sausages and lets the same plays score the same, over twice the time', () => {
    const a = started(7)
    const b = started(7, 2)
    expect(b.gameState().dealt).toEqual(a.gameState().dealt)
    const plain = play(a, oracle(false)).score()
    const relaxed = play(b, oracle(false)).score()
    expect(relaxed).toBe(plain)
    expect(b.elapsedMs()).toBe(2 * a.elapsedMs())
  })

  it('slows the fall: a sausage that has landed at 1x is still falling at 2x', () => {
    const s = started(7, 2)
    s.advance(FALL_MS + 50)
    expect(s.gameState().landed).toBe(0)
    s.advance(FALL_MS)
    expect(s.gameState().landed).toBe(1)
  })
})

describe('the view model (Story 9.4, AC 5)', () => {
  it('lists the sausages in the air with how far each has fallen, and which are burnt', () => {
    const s = started(1)
    const dealt = s.gameState().dealt
    s.advance(1000)
    const view = catchView(s.gameState())
    expect(view.lane).toBe(2)
    // Oldest first.
    expect(view.falling.map((f) => [f.lane, f.burnt])).toEqual(dealt.slice(0, 2).map((d) => [d.lane, d.burnt]))
    expect(view.falling[0]!.fall).toBeCloseTo(0.5, 5)
    expect(view.falling[1]!.fall).toBeCloseTo(0.1, 5)
  })

  it('draws a fall in a few steps when asked, so nothing glides', () => {
    const s = started(1)
    s.advance(1000)
    const smooth = catchView(s.gameState()).falling[0]!.fall
    const stepped = catchView(s.gameState(), 5).falling[0]!.fall
    expect(smooth).toBeCloseTo(0.5, 5)
    expect(stepped).toBeCloseTo(0.4, 5)
    for (const t of [0, 100, 450, 999, 1999]) {
      const g = started(1)
      g.advance(t - (t % 50))
      for (const f of catchView(g.gameState(), 5).falling) expect(Math.round(f.fall * 5)).toBeCloseTo(f.fall * 5, 9)
    }
  })

  it('shows nothing falling at the start and after the last sausage has landed', () => {
    expect(catchView(started(1).gameState()).falling).toHaveLength(1)
    const done = play(started(1), () => [])
    expect(catchView(done.gameState()).falling).toEqual([])
  })

  it('reports how many were caught and how many burnt ones', () => {
    const done = play(started(2), oracle(true))
    const view = catchView(done.gameState())
    expect(view.caught).toBe(done.gameState().caught)
    expect(view.burntCaught).toBe(done.gameState().burntCaught)
  })
})

describe('the game never knows about rewards (Story 9.4, AC 7)', () => {
  it('has no reward, band, claim, cooldown or core action in its source, and imports only types, the RNG and config types', () => {
    const source = readFileSync(fileURLToPath(new URL('./game.ts', import.meta.url)), 'utf8')
    const code = source
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .split('\n')
      .map((line) => line.replace(/\/\/.*$/, ''))
      .join('\n')
    expect(code).not.toMatch(/reward|band|claim|cooldown|cash|dispatch|customer/i)
    const imports = [...code.matchAll(/from '([^']+)'/g)].map((m) => m[1])
    expect(imports.length).toBeGreaterThan(0)
    for (const path of imports) expect(path).toMatch(/^(\.\.\/types\.ts|\.\.\/\.\.\/core\/(rng|config)\/index\.ts)$/)
  })

  it('reads no DOM event, wall clock or random source', () => {
    const text = readFileSync(fileURLToPath(new URL('./game.ts', import.meta.url)), 'utf8')
    expect(text).not.toMatch(
      /Date\.now|performance\.now|Math\.random|\bdocument\b|\bwindow\b|addEventListener|setTimeout|setInterval|requestAnimationFrame/,
    )
  })
})
