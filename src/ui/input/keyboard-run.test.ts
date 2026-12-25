// Story 9.3, AC 7: a scripted keyboard-only run completes any registered game. The script is real key events through the
// input layer into the host, and the loop is over every game the registry knows plus the test game, so Story 9.4's
// Sausage Catch is held to it the moment it is registered.
import { describe, expect, it } from 'vitest'
import { createSession } from '../../minigames/host.ts'
import { tapGame } from '../../minigames/fixture.testing.ts'
import { GAMES } from '../../minigames/registry.ts'
import type { MiniGame } from '../../minigames/types.ts'
import { keyToInput } from './keys.ts'

const KEYS = [' ', 'ArrowLeft', 'ArrowRight', ' ', 'ArrowUp', 'ArrowDown', 'Enter', ' ', '1', '2', '3', 'Escape']

const run = (game: MiniGame, characterKeys: boolean, timeScale: number) => {
  const session = createSession({ game, seed: 11, timeScale, rewards: 'claim' })
  session.start()
  let n = 0
  // 16 ms frames, each with one key: nothing but keyboard events reach the game.
  while (session.status() === 'playing') {
    const input = keyToInput({ key: KEYS[n++ % KEYS.length]! }, { characterKeys })
    session.advance(16, input === null ? [] : [input])
    if (n > 20_000) throw new Error('the run never finished')
  }
  return session
}

describe('a keyboard-only run (Story 9.3, AC 7)', () => {
  const games = [...GAMES, tapGame] as MiniGame[]

  it.each(games.map((g) => [g.id, g]))('completes %s with character keys on and off', (_id, game) => {
    for (const characterKeys of [true, false]) {
      const s = run(game, characterKeys, 1)
      expect(s.status()).toBe('finished')
      expect(Number.isFinite(s.result()!.score)).toBe(true)
      expect(s.elapsedMs()).toBeLessThanOrEqual(game.maxDurationMs)
    }
  })

  it('completes in Relaxed timing, inside the stretched limit', () => {
    const s = run(tapGame as MiniGame, true, 2)
    expect(s.status()).toBe('finished')
    expect(s.elapsedMs()).toBeLessThanOrEqual(2 * tapGame.maxDurationMs)
  })

  it('reaches the game by keyboard alone: the test game ends itself, which only its own input can do', () => {
    for (const characterKeys of [true, false]) {
      const result = run(tapGame as MiniGame, characterKeys, 1).result()!
      expect(result.finishedBy).toBe('game')
      expect(result.score).toBeGreaterThanOrEqual(5)
    }
  })
})
