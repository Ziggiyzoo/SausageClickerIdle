// Story 9.3, AC 2 (and OD7): the registry asserts every game's limit and unlock rule, and a game over the limit fails.
import { describe, expect, it } from 'vitest'
import { tinyConfig } from '../core/config/fixture.ts'
import { minigames as shipped } from '../data/minigames.ts'
import { createSession } from './host.ts'
import { balance } from '../data/balance.ts'
import { createGames, createRegistry } from './registry.ts'
import { tapGame, tapGameConfig } from './fixture.testing.ts'
import type { MiniGame } from './types.ts'
import { MAX_DURATION_MS } from './types.ts'

// Only the test game: a config game with no implementation now fails, so the shipped game is not listed here.
const config = [tapGameConfig]
const GAMES = createGames(balance)
const over = (patch: Partial<MiniGame>): MiniGame => ({ ...tapGame, ...patch }) as MiniGame

describe('the mini-game registry (Story 9.3, AC 2)', () => {
  it('lists a game with its name and the unlock rule from config', () => {
    const registry = createRegistry([tapGame], config)
    expect(registry.list().map((e) => [e.game.id, e.name, e.unlock])).toEqual([
      ['tap-test', 'Tap test', { kind: 'start' }],
    ])
    expect(registry.get('tap-test')?.game).toBe(tapGame)
    expect(registry.get('nope')).toBeUndefined()
  })

  it('accepts a game of exactly the limit, 30000 ms', () => {
    expect(MAX_DURATION_MS).toBe(30_000)
    expect(() => createRegistry([over({ maxDurationMs: 30_000 })], config)).not.toThrow()
  })

  it('fails a game over the limit, naming it', () => {
    expect(() => createRegistry([over({ maxDurationMs: 30_001 })], config)).toThrow(/tap-test.*30000/)
  })

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])('fails a limit of %s', (maxDurationMs) => {
    expect(() => createRegistry([over({ maxDurationMs })], config)).toThrow(/maxDurationMs/)
  })

  it('fails a game with no config entry, and a config entry with no unlock rule', () => {
    expect(() => createRegistry([over({ id: 'unlisted' })], config)).toThrow(/unlisted.*config/)
    const stripped = [{ ...tapGameConfig, unlock: undefined }] as unknown as typeof config
    expect(() => createRegistry([tapGame], stripped)).toThrow(/tap-test.*unlock/)
    const odd = [{ ...tapGameConfig, unlock: { kind: 'whenever' } }] as unknown as typeof config
    expect(() => createRegistry([tapGame], odd)).toThrow(/tap-test.*unlock/)
    const fractional = [{ ...tapGameConfig, unlock: { kind: 'dimension', dimension: 2.5 } }] as unknown as typeof config
    expect(() => createRegistry([tapGame], fractional)).toThrow(/tap-test.*unlock/)
  })

  it('fails a duplicate id and a game with no hint text', () => {
    expect(() => createRegistry([tapGame, tapGame], config)).toThrow(/twice/)
    expect(() => createRegistry([over({ hint: { primary: '', keys: 'x' } })], config)).toThrow(/hint/)
  })

  it('unlocks a game from the start, and a dimension game only at its dimension', () => {
    const later = { ...tapGameConfig, id: 'later', unlock: { kind: 'dimension', dimension: 2 } } as const
    const registry = createRegistry([tapGame, over({ id: 'later' })], [...config, later])
    expect(registry.unlocked({ dimension: 1 }).map((e) => e.game.id)).toEqual(['tap-test'])
    expect(registry.unlocked({ dimension: 2 }).map((e) => e.game.id)).toEqual(['tap-test', 'later'])
  })

  it('has one unlock rule on every shipped game, and every registered release game is in the data', () => {
    for (const game of shipped) expect(game.unlock).toEqual({ kind: 'start' })
    const registry = createRegistry(GAMES, shipped)
    expect(registry.list().map((e) => e.game.id)).toEqual(GAMES.map((g) => g.id))
  })

  it('ships no test game in the release registry', () => {
    expect(GAMES.map((g) => g.id)).not.toContain('tap-test')
  })

  it('registers Sausage Catch, so every GAMES check covers a real game (Story 9.4)', () => {
    expect(GAMES.map((g) => g.id)).toEqual(['sausage-catch'])
    expect(
      createRegistry(GAMES, shipped)
        .unlocked({ dimension: 1 })
        .map((e) => e.name),
    ).toEqual(['Sausage Catch'])
    expect(createRegistry(GAMES, tinyConfig().minigames).get('sausage-catch')?.game).toBe(GAMES[0])
  })

  it('fails a config game that has no implementation, naming it (Story 9.4)', () => {
    expect(() => createRegistry([tapGame], [tapGameConfig, ...shipped])).toThrow(/sausage-catch.*no implementation/)
    expect(() => createRegistry([], shipped)).toThrow(/sausage-catch/)
  })

  it('builds every game from the config it is given', () => {
    const slower = { ...balance, SC_SPAWN_INTERVAL: 1.6 }
    const dealt = (g: MiniGame) => (g.init(1, { timeScale: 1 }) as { dealt: unknown[] }).dealt.length
    expect(dealt(createGames(slower)[0]!)).toBeLessThan(dealt(GAMES[0]!))
  })

  it('passes the burnt share, points and penalty through to the game and its hint', () => {
    const tuned = createGames({ ...balance, SC_BURNT_SHARE: 1, SC_POINTS: 3, SC_BURNT_PENALTY: 5 })[0]!
    const state = tuned.init(1, { timeScale: 1 }) as { dealt: { burnt: boolean }[] }
    expect(state.dealt.every((d) => d.burnt)).toBe(true)
    expect(tuned.hint.primary).toContain('3 points')
    expect(tuned.hint.primary).toContain('5 points')
  })

  it('lets Relaxed timing stretch a registered game past 30 s: only the raw limit is asserted', () => {
    const game = over({ maxDurationMs: 30_000 })
    expect(() => createRegistry([game], config)).not.toThrow()
    expect(createSession({ game, seed: 1, timeScale: 2, rewards: 'none' }).limitMs()).toBe(60_000)
  })
})
