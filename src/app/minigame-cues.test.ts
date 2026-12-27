// Story 10.6, AC 9 (D37, WCAG 4.1.3): the host announces a game's cues through its polite region, coalesced to at most one
// announcement a second. A fake game with cues, a fake clock and frame scheduler: time moves only when a test moves it.
import { describe, expect, it, vi } from 'vitest'
import type { RegistryEntry } from '../minigames/registry.ts'
import type { MiniGame } from '../minigames/types.ts'
import { createFakeClock, createFakeLifecycle, createManualFrameScheduler } from '../platform/memory/index.ts'
import { createMiniGameController } from './minigame-controller.ts'

type S = { readonly elapsedMs: number; readonly hits: number; readonly misses: number }
// Every 100 ms is a hit, and every 300 ms a miss too; the cues are the new hits and misses.
const game: MiniGame<S> = {
  id: 'cue-test',
  maxDurationMs: 30_000,
  hint: { primary: 'Hit.', keys: 'None.' },
  init: () => ({ elapsedMs: 0, hits: 0, misses: 0 }),
  step: (s, dt) => {
    const elapsedMs = s.elapsedMs + dt
    return { elapsedMs, hits: Math.floor(elapsedMs / 100), misses: Math.floor(elapsedMs / 300) }
  },
  isFinished: (s) => s.elapsedMs >= 30_000,
  score: (s) => s.hits,
  cues: {
    diff: (before, after) => [
      ...Array.from({ length: after.hits - before.hits }, () => 'hit'),
      ...Array.from({ length: after.misses - before.misses }, () => 'miss'),
    ],
    say: (ids) => `${ids.filter((id) => id === 'hit').length} hit, ${ids.filter((id) => id === 'miss').length} miss`,
  },
}
const entry: RegistryEntry = { game: game as unknown as MiniGame, name: 'Cue test', unlock: { kind: 'start' } }

const setup = () => {
  const clock = createFakeClock()
  const frames = createManualFrameScheduler()
  const lifecycle = createFakeLifecycle({ hidden: false })
  const controller = createMiniGameController({
    frames,
    clock,
    lifecycle,
    onBlur: () => () => undefined,
    timeScale: () => 1,
    characterKeys: () => true,
    redraw: vi.fn(),
    focus: vi.fn(),
  })
  const frame = (ms: number) => {
    clock.advance(ms)
    frames.tick(clock.monotonicNow())
  }
  const said = () => controller.props()!.announcement
  return { controller, frame, lifecycle, said, seq: () => controller.props()!.announcementSeq! }
}

describe('announcing a game as it plays, at most once a second (Story 10.6, AC 9)', () => {
  it('announces the first cues at once, not before the game has done anything', () => {
    const { controller, frame, said } = setup()
    controller.open(entry, { seed: 1, rewards: 'none' })
    expect(said()).toBe('Cue test started.')
    frame(100)
    expect(said()).toBe('1 hit, 0 miss')
  })

  it('holds the cues that arrive within a second of the last announcement and says them together afterwards', () => {
    const { controller, frame, said, seq } = setup()
    controller.open(entry, { seed: 1, rewards: 'none' })
    frame(100)
    const first = seq()
    expect(said()).toBe('1 hit, 0 miss')
    for (let i = 0; i < 9; i++) frame(100)
    // 900 ms after the first announcement: still the first, and no new announcement.
    expect(said()).toBe('1 hit, 0 miss')
    expect(seq()).toBe(first)
    frame(100)
    expect(seq()).toBeGreaterThan(first)
    expect(said()).toBe('10 hit, 3 miss')
  })

  it('never announces more than once in any second of a whole game', () => {
    const { controller, frame, seq } = setup()
    controller.open(entry, { seed: 1, rewards: 'none' })
    const seqs: number[] = []
    for (let i = 0; i < 100; i++) {
      frame(50)
      seqs.push(seq())
    }
    // Five seconds in frames of 50 ms: any 950 ms window holds at most one announcement.
    for (let from = 0; from + 19 < seqs.length; from++) expect(seqs[from + 19]! - seqs[from]!).toBeLessThanOrEqual(1)
    expect(seqs.at(-1)! - seqs[0]!).toBeGreaterThanOrEqual(3)
  })

  it('says nothing for a game with no cues', () => {
    const { controller, frame, said } = setup()
    const plain: RegistryEntry = {
      game: { ...game, cues: undefined } as unknown as MiniGame,
      name: 'Plain',
      unlock: { kind: 'start' },
    }
    controller.open(plain, { seed: 1, rewards: 'none' })
    frame(500)
    expect(said()).toBe('Plain started.')
  })

  it('does not speak what happened before a pause as if it had just happened after Resume', () => {
    const { controller, frame, lifecycle, said } = setup()
    controller.open(entry, { seed: 1, rewards: 'none' })
    frame(100)
    frame(100)
    frame(100)
    lifecycle.hide()
    controller.props()!.onResume()
    frame(1000)
    // The 3 hits and 1 miss before the pause are not in it: 10 hits and 3 misses are what the second since Resume held.
    expect(said()).toBe('10 hit, 3 miss')
  })

  it('says a pause that arrives inside the second after a cue once that second is up, and no sooner', () => {
    const { controller, frame, lifecycle, said, seq } = setup()
    controller.open(entry, { seed: 1, rewards: 'none' })
    frame(100)
    const first = seq()
    lifecycle.hide()
    expect(seq()).toBe(first)
    expect(said()).toBe('1 hit, 0 miss')
    frame(950)
    expect(said()).toBe('1 hit, 0 miss')
    frame(50)
    expect(said()).toMatch(/^Paused/)
    expect(seq()).toBe(first + 1)
  })

  it('never makes two announcements within a second, the finish included', () => {
    const { controller, frame, seq, said } = setup()
    controller.open(entry, { seed: 1, rewards: 'none' })
    const seqs: number[] = []
    // To the end of the game and two seconds beyond, in frames of 50 ms.
    for (let t = 0; t < 32_000; t += 50) {
      frame(50)
      seqs.push(seq())
    }
    for (let from = 0; from + 19 < seqs.length; from++) expect(seqs[from + 19]! - seqs[from]!).toBeLessThanOrEqual(1)
    expect(said()).toBe('Finished. Your score is 300.')
  })

  it('holds what it cannot place in time when the clock gives a reading that is not a number', () => {
    let now = 0
    const frames = createManualFrameScheduler()
    const controller = createMiniGameController({
      frames,
      clock: { monotonicNow: () => now },
      lifecycle: createFakeLifecycle({ hidden: false }),
      onBlur: () => () => undefined,
      timeScale: () => 1,
      characterKeys: () => true,
      redraw: vi.fn(),
      focus: vi.fn(),
    })
    controller.open(entry, { seed: 1, rewards: 'none' })
    now = 100
    frames.tick(now)
    expect(controller.props()!.announcement).toBe('1 hit, 0 miss')
    now = Number.NaN
    frames.tick(now)
    now = 200
    frames.tick(now)
    // Two announcements 100 ms apart would break the rule; the bad reading must not have opened the gate.
    expect(controller.props()!.announcement).toBe('1 hit, 0 miss')
  })
})
