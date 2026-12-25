// Story 9.3, AC 1, 3, 4, 5, 6: the host session. It is stepped only through advance(dtMs), so every pause, limit and score
// below is exact, with no clock in sight.
import { readdirSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { createSession } from './host.ts'
import type { Session } from './host.ts'
import { tapGame, TAP_TARGET } from './fixture.testing.ts'
import type { GameInput, MiniGame } from './types.ts'

const primary: GameInput = { kind: 'action', name: 'primary' }
const make = (patch: Partial<Parameters<typeof createSession>[0]> = {}): Session<unknown> =>
  createSession({ game: tapGame as MiniGame, seed: 7, timeScale: 1, rewards: 'claim', ...patch }) as Session<unknown>
const started = (patch: Partial<Parameters<typeof createSession>[0]> = {}) => {
  const session = make(patch)
  session.start()
  return session
}
// Every non-test source under src/minigames, however deep: Sausage Catch lands in src/minigames/sausage-catch/ (Story 9.4).
const gameSources = (dir = fileURLToPath(new URL('.', import.meta.url))): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name)
    if (e.isDirectory()) return gameSources(path)
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [path] : []
  })
const taps = (n: number): GameInput[] => Array.from({ length: n }, () => primary)

describe('session states (Story 9.3, AC 3)', () => {
  it('goes idle, playing, paused, playing, finished', () => {
    const s = make()
    expect(s.status()).toBe('idle')
    s.start()
    expect(s.status()).toBe('playing')
    s.pause()
    expect(s.status()).toBe('paused')
    s.resume()
    expect(s.status()).toBe('playing')
    s.advance(tapGame.maxDurationMs)
    expect(s.status()).toBe('finished')
  })

  it('does not step before start, and starts only once', () => {
    const s = make()
    s.advance(100, taps(3))
    expect(s.elapsedMs()).toBe(0)
    expect(s.score()).toBe(0)
    s.start()
    expect(() => s.start()).toThrow(/already/)
  })

  it('treats pause and resume outside playing and paused as nothing', () => {
    const s = make()
    s.pause()
    s.resume()
    expect(s.status()).toBe('idle')
    s.start()
    s.resume()
    expect(s.status()).toBe('playing')
    s.advance(10_000)
    s.pause()
    s.resume()
    expect(s.status()).toBe('finished')
  })

  it('draws the game state from the seed it was given', () => {
    const a = started({ seed: 5 })
    const b = started({ seed: 5 })
    const c = started({ seed: 6 })
    expect(a.gameState()).toEqual(b.gameState())
    expect(a.gameState()).not.toEqual(c.gameState())
    expect(() => make({ seed: -1 })).toThrow(RangeError)
    expect(() => make({ seed: 1.5 })).toThrow(RangeError)
    expect(() => make({ seed: 2 ** 32 })).toThrow(RangeError)
  })
})

describe('the duration limit (Story 9.3, AC 3)', () => {
  it('finishes at maxDurationMs whatever isFinished says', () => {
    const s = started()
    s.advance(tapGame.maxDurationMs - 1)
    expect(s.status()).toBe('playing')
    s.advance(1)
    expect(s.status()).toBe('finished')
    expect(s.result()?.finishedBy).toBe('limit')
    expect(s.elapsedMs()).toBe(tapGame.maxDurationMs)
  })

  it('stretches the limit by timeScale, past 30 s in Relaxed timing', () => {
    const long = { ...tapGame, maxDurationMs: 30_000 } as MiniGame
    const s = started({ game: long, timeScale: 2 })
    expect(s.limitMs()).toBe(60_000)
    s.advance(59_999)
    expect(s.status()).toBe('playing')
    s.advance(1)
    expect(s.status()).toBe('finished')
  })

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])('refuses a game limit of %s', (maxDurationMs) => {
    expect(() => make({ game: { ...tapGame, maxDurationMs } as MiniGame })).toThrow(RangeError)
  })

  it('reports finishedBy game when the game finishes on the slice that reaches the limit', () => {
    const edge = {
      ...tapGame,
      isFinished: (s: { elapsedMs: number }) => s.elapsedMs >= tapGame.maxDurationMs,
    } as MiniGame
    const s = started({ game: edge })
    s.advance(tapGame.maxDurationMs)
    expect(s.result()?.finishedBy).toBe('game')
  })

  it.each([0.5, 0, -1, Number.NaN, Number.POSITIVE_INFINITY])('refuses a timeScale of %s', (timeScale) => {
    expect(() => make({ timeScale })).toThrow(RangeError)
  })

  it('hands the game its timeScale', () => {
    expect((started({ timeScale: 2 }).gameState() as { timeScale: number }).timeScale).toBe(2)
  })

  it('steps the game only for the time left when one advance runs far past the limit', () => {
    const s = started()
    s.advance(10 * tapGame.maxDurationMs)
    expect(s.elapsedMs()).toBe(tapGame.maxDurationMs)
    expect((s.gameState() as { elapsedMs: number }).elapsedMs).toBe(tapGame.maxDurationMs)
  })

  it('finishes at once when the game says it is finished, before the limit', () => {
    const s = started()
    s.advance(100, taps(TAP_TARGET))
    expect(s.status()).toBe('finished')
    expect(s.result()?.finishedBy).toBe('game')
    expect(s.elapsedMs()).toBeLessThan(tapGame.maxDurationMs)
  })

  it('ignores advance once finished', () => {
    const s = started()
    s.advance(100, taps(TAP_TARGET))
    const before = s.result()
    s.advance(500, taps(3))
    expect(s.result()).toEqual(before)
  })

  it('gives the same result whatever the frame rate: one press in a 120 ms frame or in four 30 ms frames', () => {
    const run = (frames: readonly number[]) => {
      const s = started({ seed: 3 })
      frames.forEach((dt, i) => s.advance(dt, i === 0 ? [primary] : []))
      return { elapsed: s.elapsedMs(), score: s.score(), state: s.gameState() }
    }
    const coarse = run([120])
    const fine = run([30, 30, 30, 30])
    expect(coarse.elapsed).toBe(100)
    expect(fine).toEqual(coarse)
  })

  it('carries the time under one slice into the next advance', () => {
    const s = started()
    s.advance(30)
    expect(s.elapsedMs()).toBe(0)
    s.advance(30)
    expect(s.elapsedMs()).toBe(50)
    s.advance(40)
    expect(s.elapsedMs()).toBe(100)
  })

  it('holds an input until a slice runs, so advance(0) loses none', () => {
    const s = started()
    s.advance(0, taps(2))
    expect(s.score()).toBe(0)
    s.advance(50)
    expect(s.score()).toBe(2)
  })

  it('reaches the limit exactly with fractional frames', () => {
    const s = started()
    for (let i = 0; i < 1000 && s.status() === 'playing'; i++) s.advance(33.3)
    expect(s.result()?.finishedBy).toBe('limit')
    expect(s.elapsedMs()).toBe(s.limitMs())
  })

  it('feeds the game fixed slices of 50 ms, and a shorter one only for the time left to the limit', () => {
    const seen: number[] = []
    const probe: MiniGame<number> = {
      ...tapGame,
      maxDurationMs: 130,
      init: () => 0,
      step: (s, dt) => {
        seen.push(dt)
        return s + 1
      },
      isFinished: () => false,
      score: () => 0,
    } as MiniGame<number>
    const s = createSession({ game: probe, seed: 1, timeScale: 1, rewards: 'none' })
    s.start()
    s.advance(120)
    expect(seen).toEqual([50, 50])
    s.advance(40)
    expect(seen).toEqual([50, 50, 30])
    expect(s.status()).toBe('finished')
  })

  it('delivers the inputs with the first slice that runs, and only once', () => {
    const batches: number[] = []
    const probe: MiniGame<number> = {
      ...tapGame,
      init: () => 0,
      step: (s, _dt, input) => {
        batches.push(input.length)
        return s
      },
      isFinished: () => false,
      score: () => 0,
    } as MiniGame<number>
    const s = createSession({ game: probe, seed: 1, timeScale: 1, rewards: 'none' })
    s.start()
    s.advance(120, taps(2))
    expect(batches).toEqual([2, 0])
  })
})

describe('pausing loses no time (Story 9.3, AC 4)', () => {
  it('does not step while paused, however long the pause, and carries on from the same moment', () => {
    const s = started()
    s.advance(1000, taps(2))
    s.pause()
    s.advance(50_000, taps(10))
    expect(s.elapsedMs()).toBe(1000)
    expect(s.score()).toBe(2)
    s.resume()
    s.advance(500)
    expect(s.elapsedMs()).toBe(1500)
    expect(s.status()).toBe('playing')
  })

  it('does not count inputs sent while paused', () => {
    const s = started()
    s.pause()
    s.advance(50, taps(4))
    s.resume()
    s.advance(50)
    expect(s.score()).toBe(0)
  })
})

describe('what the host accepts (Story 9.3, edge cases)', () => {
  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY])('throws on a dt of %s', (dt) => {
    expect(() => started().advance(dt)).toThrow(RangeError)
  })

  it('drops a malformed input and keeps the rest', () => {
    const bad = [
      { kind: 'point', x: 2, y: 0.5 },
      { kind: 'point', x: Number.NaN, y: 0.5 },
      { kind: 'select', index: -1 },
      { kind: 'select', index: 1.5 },
      { kind: 'action', name: 'dance' },
      { kind: 'mystery' },
      null,
    ] as unknown as GameInput[]
    const seen: GameInput[] = []
    const probe: MiniGame<number> = {
      ...tapGame,
      init: () => 0,
      step: (s, _dt, input) => {
        seen.push(...input)
        return s
      },
      isFinished: () => false,
      score: () => 0,
    } as MiniGame<number>
    const s = createSession({ game: probe, seed: 1, timeScale: 1, rewards: 'none' })
    s.start()
    const good: GameInput[] = [primary, { kind: 'point', x: 0, y: 1 }, { kind: 'select', index: 0 }]
    s.advance(50, [...bad, ...good])
    expect(seen).toEqual(good)
  })

  it('keeps at most 64 inputs waiting for a slice', () => {
    const s = started()
    s.advance(0, taps(500))
    s.advance(0, taps(500))
    s.advance(50)
    expect(s.score()).toBe(64)
  })

  it('reports a finite score of at least 0, even from a game that does not', () => {
    for (const odd of [Number.NaN, -3, Number.POSITIVE_INFINITY]) {
      const probe = { ...tapGame, score: () => odd } as MiniGame
      const s = createSession({ game: probe, seed: 1, timeScale: 1, rewards: 'claim' })
      s.start()
      s.advance(probe.maxDurationMs)
      expect(s.result()?.score).toBe(0)
    }
  })
})

describe('rewards (Story 9.3, AC 6)', () => {
  it('hands over the game and score in claim mode, and has no result before the end', () => {
    const s = started()
    expect(s.result()).toBeNull()
    s.advance(100, taps(TAP_TARGET))
    expect(s.result()).toEqual({
      gameId: 'tap-test',
      score: TAP_TARGET,
      finishedBy: 'game',
      claim: { gameId: 'tap-test', score: TAP_TARGET },
    })
  })

  it('offers no claim at all in none mode', () => {
    const s = started({ rewards: 'none' })
    s.advance(100, taps(TAP_TARGET))
    expect(s.result()).toMatchObject({ gameId: 'tap-test', score: TAP_TARGET, claim: null })
    expect(s.rewards).toBe('none')
  })

  it('cannot pay: nothing in src/minigames imports a core action or holds a dispatch', () => {
    const dir = new URL('.', import.meta.url)
    const sources = gameSources()
    expect(sources.map((f) => basename(f))).toEqual(expect.arrayContaining(['host.ts', 'registry.ts', 'types.ts']))
    // The controller and the component are what a session runs through, so they are held to the same rule.
    const files = [
      ...sources,
      fileURLToPath(new URL('../app/minigame-controller.ts', dir)),
      fileURLToPath(new URL('../ui/MiniGameHost.tsx', dir)),
    ]
    for (const file of files) {
      const text = readFileSync(file, 'utf8')
      expect(text, file).not.toMatch(/\bdispatch\b|\bapply\b|state\/apply|\bserveCustomer\b|\bclaim[A-Z]\w*\(/)
      expect(text, file).not.toMatch(/from '(\.\.\/)+core\/(?!config|rng|ports)/)
      expect(text, file).not.toMatch(/from '(\.\.\/)+runtime/)
    }
    // The game folder itself reaches only types, the RNG and config types (architecture 5.1), however deep a game sits.
    for (const file of sources) {
      expect(readFileSync(file, 'utf8'), file).not.toMatch(/from '(\.\.\/)+(runtime|ui|app|platform|data)\//)
    }
  })

  it('has a surface with nothing that could pay, and results that are plain data', () => {
    const s = started()
    expect(Object.keys(s).sort()).toEqual(
      [
        'advance',
        'elapsedMs',
        'gameState',
        'limitMs',
        'pause',
        'result',
        'resume',
        'rewards',
        'score',
        'start',
        'status',
      ].sort(),
    )
    s.advance(100, taps(TAP_TARGET))
    expect(JSON.parse(JSON.stringify(s.result()))).toEqual(s.result())
  })
})

describe('the fixture game obeys the interface (Story 9.3, AC 1)', () => {
  it('has the members architecture 11 names and a limit under 30 s', () => {
    expect(Object.keys(tapGame).sort()).toEqual(
      ['hint', 'id', 'init', 'isFinished', 'maxDurationMs', 'score', 'step'].sort(),
    )
    expect(tapGame.maxDurationMs).toBeLessThanOrEqual(30_000)
  })

  it('reads no DOM event, wall clock or random source', () => {
    // The fixture is exempt from the lint rule (a testing file) and is in this list, so it is scanned too.
    const files = gameSources()
    expect(files.length).toBeGreaterThan(3)
    for (const file of files) {
      const text = readFileSync(file, 'utf8')
      expect(text, file).not.toMatch(
        /Date\.now|performance\.now|Math\.random|\bdocument\b|\bwindow\b|addEventListener|setTimeout|setInterval|requestAnimationFrame/,
      )
    }
  })

  it('has a monotone score: more play is never worse', () => {
    const s = started()
    let last = 0
    for (let i = 0; i < 20; i++) {
      s.advance(30, i % 3 === 0 ? [primary] : [])
      expect(s.score()).toBeGreaterThanOrEqual(last)
      last = s.score()
    }
  })
})
