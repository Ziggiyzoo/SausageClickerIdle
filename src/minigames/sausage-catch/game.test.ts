// Story 9.4: Sausage Catch as a pure game, driven only through the 9.3 host (fixed 50 ms slices) so the replay, limit and
// Relaxed timing checks are the real ones. The oracle bot reads the dealt sausages from the state; a player cannot, which is
// why the "perfect" check proves a top-band score is reachable, not that it is easy.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import * as fc from 'fast-check'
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
  MIN_SPAWN_MS,
  SAUSAGE_CATCH_ID,
  catchView,
  createSausageCatch,
  sausageCatchParams,
  scoreAfter,
} from './game.ts'
import type { CatchState, Dealt } from './game.ts'
import { MAX_STEP_MS } from '../host.ts'

const params = sausageCatchParams(balance)
const game = createSausageCatch(params)
const asGame = (g: MiniGame<CatchState>) => g as MiniGame
// Measured: seeds 1-100 with the oracle, on the shipped numbers. A change to the deal or the timing moves it on purpose.
const REACHED_OF_100 = 100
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

const play = (session: Session<CatchState>, script: (frame: number, s: CatchState) => GameInput[]) => {
  for (let frame = 0; session.status() === 'playing'; frame++) {
    if (frame > 10_000) throw new Error('the run never finished')
    session.advance(50, script(frame, session.gameState()))
  }
  return session
}

// Reads the deal from the state, which a player cannot: it shows what a perfect player could reach, not what is easy.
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
      ['cues', 'hint', 'id', 'init', 'isFinished', 'maxDurationMs', 'score', 'step'].sort(),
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

  it('does not depend on the frame rate: the same script by game time scores the same at 16, 50 and 120 ms frames', () => {
    // One move per sausage, 300 ms before it lands, so no frame size reorders a move and a landing.
    const run = (frameMs: number) => {
      const s = started(11)
      const dealt = s.gameState().dealt
      for (let t = 0; s.status() === 'playing'; t += frameMs) {
        const inputs: GameInput[] = []
        dealt.forEach((d, k) => {
          const at = k * 800 + FALL_MS - 300
          if (at >= t && at < t + frameMs) inputs.push(laneX(d.lane))
        })
        s.advance(frameMs, inputs)
      }
      return s
    }
    const reference = run(50)
    expect(reference.score()).toBeGreaterThan(0)
    for (const frameMs of [16, 120]) {
      const other = run(frameMs)
      expect(other.score()).toBe(reference.score())
      expect(other.gameState()).toEqual(reference.gameState())
    }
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

  it('leaves the top band within reach on the measured seeds, for a player who sees the whole deal and can jump', () => {
    let reached = 0
    for (let seed = 1; seed <= 100; seed++) if (play(started(seed), oracle(false)).score() >= 22) reached++
    expect(reached).toBe(REACHED_OF_100)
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
  const fresh = (dealt: Dealt[], g: MiniGame<CatchState> = game) => ({ ...g.init(1, { timeScale: 1 }), dealt })
  // Lands the sausages one by one with the catcher in the middle lane, and returns the score after each.
  const scoresAfterEach = (dealt: Dealt[], g: MiniGame<CatchState> = game) => {
    let state = g.step(fresh(dealt, g), FALL_MS, [])
    const scores = [g.score(state)]
    for (let i = 1; i < dealt.length; i++) {
      state = g.step(state, 800, [])
      scores.push(g.score(state))
    }
    return scores
  }
  const good: Dealt = { lane: 2, burnt: false }
  const burnt: Dealt = { lane: 2, burnt: true }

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

  it.each([2, 3, 10])('lands sausage %i at its own time and not a slice before, at 1x and at 2x', (k) => {
    for (const timeScale of [1, 2]) {
      const s = started(6, timeScale)
      s.advance(50, [laneX(s.gameState().dealt[k]!.lane)])
      const due = (k * params.spawnMs + FALL_MS) * timeScale
      s.advance(due - 100)
      expect(s.gameState().landed).toBe(k)
      const before = s.gameState().caught + s.gameState().burntCaught
      s.advance(50)
      expect(s.gameState().landed).toBe(k + 1)
      expect(s.gameState().caught + s.gameState().burntCaught).toBe(before + 1)
    }
  })

  it('does not land a sausage early', () => {
    const s = started(6)
    s.advance(FALL_MS - 50)
    expect(s.gameState().landed).toBe(0)
  })

  it('raises the score by the points for every sausage caught, even after a burnt one has held it at 0', () => {
    expect(scoresAfterEach([good, good, good])).toEqual([1, 2, 3])
    expect(scoresAfterEach([burnt, good])).toEqual([0, params.points])
    expect(scoresAfterEach([burnt, burnt, good, good])).toEqual([0, 0, 1, 2])
    expect(scoresAfterEach([good, burnt, good])).toEqual([1, 0, 1])
  })

  it('lowers the score by the penalty for a burnt one, never below 0', () => {
    const g = createSausageCatch({ ...params, points: 3, burntPenalty: 5 })
    expect(scoresAfterEach([good, good, burnt], g)).toEqual([3, 6, 1])
    expect(scoresAfterEach([good, burnt, burnt, good], g)).toEqual([3, 0, 0, 3])
  })

  it('reads the score from the running state, so the game and the session agree', () => {
    const s = play(started(2), oracle(true))
    expect(game.score(s.gameState())).toBe(s.score())
    const dealt = s.gameState().dealt
    let fold = 0
    for (const d of dealt) fold = scoreAfter(params, fold, d.burnt)
    expect(s.score()).toBe(fold)
  })

  it('floors a run that catches only burnt sausages at 0, and says it caught them', () => {
    const g = createSausageCatch({ ...params, burntShare: 1 })
    const s = play(started(2, 1, g), oracle(true))
    expect(s.gameState().burntCaught).toBeGreaterThan(5)
    expect(g.score(s.gameState())).toBe(0)
    expect(s.score()).toBe(0)
  })

  it('scores a run that avoids every burnt sausage as the sausages dealt', () => {
    const s = play(started(2), oracle(false))
    expect(s.gameState().burntCaught).toBe(0)
    expect(s.score()).toBe(s.gameState().dealt.filter((d) => !d.burnt).length)
  })

  it('scores a run that catches everything as the running total, with the floor at each burnt catch', () => {
    const s = play(started(2), oracle(true))
    const { caught, burntCaught, dealt } = s.gameState()
    expect(caught).toBe(dealt.filter((d) => !d.burnt).length)
    expect(burntCaught).toBe(dealt.filter((d) => d.burnt).length)
    expect(s.score()).toBeLessThanOrEqual(caught * params.points)
  })

  it('has a score that is never below 0 and rises by the points on each catch and falls by at most the penalty (property)', async () => {
    let catches = 0
    await fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 2 ** 32 - 1 }),
        fc.array(fc.array(fc.constantFrom(left, right, primary, laneX(0), laneX(2), laneX(4)), { maxLength: 3 }), {
          minLength: 130,
          maxLength: 130,
        }),
        (seed, frames) => {
          const s = started(seed)
          let previous = s.gameState()
          for (const inputs of frames) {
            if (s.status() !== 'playing') break
            const before = s.score()
            s.advance(250, inputs)
            const next = s.gameState()
            expect(Number.isFinite(s.score())).toBe(true)
            expect(s.score()).toBeGreaterThanOrEqual(0)
            const goodNew = next.caught - previous.caught
            const burntNew = next.burntCaught - previous.burntCaught
            expect(goodNew).toBeGreaterThanOrEqual(0)
            expect(burntNew).toBeGreaterThanOrEqual(0)
            if (goodNew > 0) catches++
            // One slice lands at most one sausage at the shipped gap.
            if (goodNew === 1 && burntNew === 0) expect(s.score()).toBe(before + params.points)
            if (burntNew === 1 && goodNew === 0) expect(s.score()).toBe(Math.max(0, before - params.burntPenalty))
            previous = next
          }
        },
      ),
      { numRuns: 60 },
    )
    expect(catches).toBeGreaterThan(0)
  })

  it('has a step that raises the score for a good catch and never goes below 0 (property)', async () => {
    await fc.assert(
      fc.property(
        fc.double({ min: 0, max: 1000, noNaN: true }),
        fc.double({ min: 0.1, max: 5, noNaN: true }),
        fc.double({ min: 0.1, max: 5, noNaN: true }),
        fc.boolean(),
        (score, points, burntPenalty, isBurnt) => {
          const p = { ...params, points, burntPenalty }
          const next = scoreAfter(p, score, isBurnt)
          expect(next).toBeGreaterThanOrEqual(0)
          if (isBurnt) expect(next).toBeLessThanOrEqual(score)
          else expect(next).toBeGreaterThan(score)
        },
      ),
    )
  })
})

describe('a spawn gap the host cannot slice (Story 9.4)', () => {
  it('refuses a gap under one host slice, because several sausages would be judged by the final lane', () => {
    expect(MIN_SPAWN_MS).toBe(MAX_STEP_MS)
    expect(() => createSausageCatch({ ...params, spawnMs: MIN_SPAWN_MS - 1 })).toThrow(RangeError)
    expect(() => createSausageCatch({ ...params, spawnMs: Number.NaN })).toThrow(RangeError)
    expect(() => createSausageCatch({ ...params, spawnMs: MIN_SPAWN_MS })).not.toThrow()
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

  it('applies the inputs of a slice in order, and centers on the primary action', () => {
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

  it('shows the first sausage at the start and nothing after the last has landed', () => {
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
