import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { tinyConfig } from '../config/fixture.ts'
import { ConfigError } from '../config/index.ts'
import { createCore } from '../index.ts'
import { StateError } from '../state/error.ts'

const core = createCore(tinyConfig())
const { bands } = core

describe('the reward band table (Story 6.3)', () => {
  it("has the GDD's four bands and fractions, the lowest starting at score 0", () => {
    const [game] = core.config.minigames
    expect(game!.bands.map((b) => b.id)).toEqual(['bad', 'ok', 'good', 'perfect'])
    expect(game!.bands[0]!.minScore).toBe(0)
    expect(game!.bands.map((b) => b.bandFraction)).toEqual([0.4, 0.6, 0.8, 1])
  })

  it('resolves a score to the highest band reached, at and either side of each minimum', () => {
    const id = core.config.minigames[0]!.id
    expect(bands.resolveBand(id, 0)).toBe('bad')
    expect(bands.resolveBand(id, 24.9)).toBe('bad')
    expect(bands.resolveBand(id, 25)).toBe('ok')
    expect(bands.resolveBand(id, 49)).toBe('ok')
    expect(bands.resolveBand(id, 50)).toBe('good')
    expect(bands.resolveBand(id, 75)).toBe('perfect')
    expect(bands.resolveBand(id, 1e9)).toBe('perfect')
  })

  it('returns a band for every non-negative score, and never a lower band for a higher score', async () => {
    const id = core.config.minigames[0]!.id
    const order = ['bad', 'ok', 'good', 'perfect']
    await fc.assert(
      fc.property(
        fc.double({ min: 0, max: 1e6, noNaN: true }),
        fc.double({ min: 0, max: 1e6, noNaN: true }),
        (a, b) => {
          const [lo, hi] = a <= b ? [a, b] : [b, a]
          expect(order).toContain(bands.resolveBand(id, lo))
          expect(order).toContain(bands.resolveBand(id, hi))
          expect(order.indexOf(bands.resolveBand(id, hi))).toBeGreaterThanOrEqual(
            order.indexOf(bands.resolveBand(id, lo)),
          )
        },
      ),
    )
  })

  it('refuses a score that is negative or not a number, and a game it does not know', () => {
    const id = core.config.minigames[0]!.id
    for (const score of [-1, Number.NaN, Infinity, '5' as unknown as number])
      expect(() => bands.resolveBand(id, score)).toThrow(StateError)
    expect(() => bands.resolveBand('no-such-game', 10)).toThrow(StateError)
    expect(() => bands.resolveBand('__proto__', 10)).toThrow(StateError)
  })

  it('gives the fraction of a band id, and nothing for anything else', () => {
    expect(bands.fractionOf('bad')).toBe(0.4)
    expect(bands.fractionOf('perfect')).toBe(1)
    expect(bands.fractionOf('great')).toBeUndefined()
    expect(bands.fractionOf('__proto__')).toBeUndefined()
    expect(bands.fractionOf(3)).toBeUndefined()
  })
})

describe('minigames config validation', () => {
  const failure = (config: unknown): ConfigError => {
    try {
      createCore(config)
    } catch (e) {
      if (e instanceof ConfigError) return e
      throw e
    }
    throw new Error('expected createCore to throw ConfigError')
  }
  const withBands = (edit: (b: { id: string; minScore: number; bandFraction: number }[]) => void) => {
    const c = tinyConfig()
    const copy = c.minigames[0]!.bands.map((b) => ({ ...b }))
    edit(copy)
    c.minigames = [{ ...c.minigames[0]!, bands: copy as (typeof c.minigames)[0]['bands'] }]
    return c
  }

  it('needs the lowest minScore to be 0, so the lowest band is always paid', () => {
    const e = failure(withBands((b) => void (b[0]!.minScore = 1)))
    expect(e.path).toBe('minigames.0.bands.0.minScore')
  })

  it('needs minimum scores to rise strictly', () => {
    expect(failure(withBands((b) => void (b[2]!.minScore = 25))).path).toBe('minigames.0.bands.2.minScore')
  })

  it('needs the four band ids in order, and fractions that do not fall', () => {
    expect(failure(withBands((b) => void (b[1]!.id = 'good'))).path).toBe('minigames.0.bands.1.id')
    expect(failure(withBands((b) => void (b[2]!.bandFraction = 0.5))).path).toBe('minigames.0.bands.2.bandFraction')
  })

  it('keeps a band fraction in (0, 1] so a claim never pays above MINIGAME_REWARD_CAP', () => {
    expect(failure(withBands((b) => void (b[3]!.bandFraction = 1.1))).path).toBe('minigames.0.bands.3.bandFraction')
    expect(failure(withBands((b) => void (b[0]!.bandFraction = 0))).path).toBe('minigames.0.bands.0.bandFraction')
  })

  it('needs every game to agree on the fraction of a band, because a claim names the band and no game', () => {
    const c = tinyConfig()
    c.minigames = [
      c.minigames[0]!,
      {
        ...c.minigames[0]!,
        id: 'condiment-timing',
        bands: c.minigames[0]!.bands.map((b) => ({ ...b, bandFraction: b.id === 'bad' ? 0.3 : b.bandFraction })),
      },
    ]
    expect(failure(c).path).toBe('minigames.1.bands.0.bandFraction')
  })

  it('refuses a duplicate game id and an empty table', () => {
    const c = tinyConfig()
    c.minigames = [c.minigames[0]!, c.minigames[0]!]
    expect(failure(c).path).toBe('minigames.1.id')
    c.minigames = []
    expect(failure(c).path).toBe('minigames')
  })
})
