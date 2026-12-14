import { describe, expect, it } from 'vitest'
import { RngError, STREAM_NAMES, createRng, restoreRng } from './index.ts'
import type { RngState } from './index.ts'

const draws = (stream: { next(): number }, n: number) => Array.from({ length: n }, () => stream.next())

describe('named streams', () => {
  it('lists the five streams', () => {
    expect([...STREAM_NAMES]).toEqual(['events', 'customers', 'minigame', 'generation', 'bot'])
  })

  it('yields identical sequences for the same seed on every stream', () => {
    const a = createRng(42)
    const b = createRng(42)
    for (const name of STREAM_NAMES) {
      expect(draws(a.stream(name), 200)).toEqual(draws(b.stream(name), 200))
    }
  })

  it('gives different sequences to different streams and different seeds', () => {
    const rng = createRng(42)
    expect(draws(rng.stream('events'), 8)).not.toEqual(draws(rng.stream('customers'), 8))
    expect(draws(createRng(1).stream('bot'), 8)).not.toEqual(draws(createRng(2).stream('bot'), 8))
  })

  it('returns the same stream object for the same name', () => {
    const rng = createRng(7)
    expect(rng.stream('bot')).toBe(rng.stream('bot'))
  })

  it('leaves other streams unchanged when one stream is drawn on', () => {
    const quiet = createRng(9)
    const busy = createRng(9)
    draws(busy.stream('events'), 1000)
    expect(draws(busy.stream('customers'), 100)).toEqual(draws(quiet.stream('customers'), 100))
    expect(busy.stream('minigame').state()).toEqual(quiet.stream('minigame').state())
  })

  it('pins the first draws for seed 1 (golden vector)', () => {
    expect(draws(createRng(1).stream('events'), 3)).toMatchInlineSnapshot(`
      [
        0.7261451156809926,
        0.23639753181487322,
        0.9818744685035199,
      ]
    `)
  })
})

describe('pinned outputs', () => {
  it('pins int() and other streams and seeds', () => {
    const a = createRng(1).stream('customers')
    expect([a.int(6), a.int(6), a.int(1000), a.int(1000)]).toMatchInlineSnapshot(`
      [
        3,
        0,
        748,
        334,
      ]
    `)
    const b = createRng(2 ** 32 - 1).stream('bot')
    expect(draws(b, 3)).toMatchInlineSnapshot(`
      [
        0.5993573344312608,
        0.29288091347552836,
        0.2841916161123663,
      ]
    `)
    expect(draws(createRng(0).stream('generation'), 3)).toMatchInlineSnapshot(`
      [
        0.07329042721539736,
        0.40223406348377466,
        0.5682547183241695,
      ]
    `)
  })

  it('keeps int() unbiased when the rejection branch is hot', () => {
    // 3 * 2^30 leaves a quarter of all words rejected, so a bare modulo would skew low.
    const s = createRng(31).stream('minigame')
    const bound = 3 * 2 ** 30
    let low = 0
    const n = 20_000
    for (let i = 0; i < n; i++) if (s.int(bound) < bound / 2) low += 1
    expect(Math.abs(low / n - 0.5)).toBeLessThan(0.02)
  })

  it('accepts the largest int bound and rejects stream names outside the list', () => {
    expect(
      createRng(1)
        .stream('bot')
        .int(2 ** 32),
    ).toBeLessThan(2 ** 32)
    expect(() => createRng(1).stream('constructor' as 'bot')).toThrow(RngError)
    const hostile = {
      toString: () => {
        throw new Error('boom')
      },
    }
    expect(() => createRng(1).stream(hostile as unknown as 'bot')).toThrow(RngError)
  })

  it('freezes snapshots', () => {
    expect(Object.isFrozen(createRng(1).snapshot())).toBe(true)
  })
})

describe('save and restore', () => {
  it('continues exactly as if never saved', () => {
    const control = createRng(5)
    const saved = createRng(5)
    for (const name of STREAM_NAMES) {
      draws(control.stream(name), 50)
      draws(saved.stream(name), 50)
    }
    const snapshot = JSON.parse(JSON.stringify(saved.snapshot())) as Record<string, RngState>
    const restored = restoreRng(snapshot)
    for (const name of STREAM_NAMES) {
      expect(draws(restored.stream(name), 50)).toEqual(draws(control.stream(name), 50))
    }
  })

  it('returns four-word states that do not alias the generator', () => {
    const s = createRng(3).stream('bot')
    const before = s.state()
    expect(before).toHaveLength(4)
    s.next()
    expect(s.state()).not.toEqual(before)
    expect(Object.isFrozen(before)).toBe(true)
  })

  it('rejects malformed states', () => {
    const good = createRng(1).snapshot()
    const bad = [
      { ...good, events: [1, 2, 3] },
      { ...good, events: [1, 2, 3, -1] },
      { ...good, events: [1, 2, 3, 1.5] },
      { ...good, events: [1, 2, 3, 2 ** 32] },
      { ...good, events: [1, 2, 3, Number.NaN] },
      { ...good, events: 'x' },
      // eslint-disable-next-line no-sparse-arrays
      { ...good, events: [1, , 3, 4] },
      { ...good, bot: undefined },
      null,
    ]
    for (const input of bad) {
      expect(() => restoreRng(input)).toThrow(RngError)
    }
  })

  it('does not echo untrusted snapshot keys into the error message', () => {
    const evil = 'x\nFORGED LOG LINE'
    expect(() => restoreRng({ ...createRng(1).snapshot(), [evil]: [1, 2, 3, 4] })).toThrow(/^(?!.*FORGED)/s)
  })

  it('rejects unknown stream names in a snapshot', () => {
    expect(() => restoreRng({ ...createRng(1).snapshot(), extra: [1, 2, 3, 4] })).toThrow(RngError)
  })
})

describe('seed and argument validation', () => {
  it.each([-1, 1.5, Number.NaN, 2 ** 32, Number.POSITIVE_INFINITY, '1' as unknown as number])(
    'rejects seed %s',
    (seed) => {
      expect(() => createRng(seed)).toThrow(RngError)
    },
  )

  it('accepts the seed range limits', () => {
    expect(() => createRng(0)).not.toThrow()
    expect(() => createRng(2 ** 32 - 1)).not.toThrow()
  })

  it('draws floats in [0, 1)', () => {
    const s = createRng(11).stream('generation')
    for (const x of draws(s, 5000)) {
      expect(x).toBeGreaterThanOrEqual(0)
      expect(x).toBeLessThan(1)
    }
  })

  it('int(n) stays in [0, n) and reaches both ends', () => {
    const s = createRng(12).stream('customers')
    const seen = new Set<number>()
    for (let i = 0; i < 2000; i++) seen.add(s.int(6))
    expect([...seen].sort((x, y) => x - y)).toEqual([0, 1, 2, 3, 4, 5])
    expect(s.int(1)).toBe(0)
  })

  it.each([0, -1, 1.5, Number.NaN, 2 ** 32 + 1, Number.POSITIVE_INFINITY])('int rejects %s', (n) => {
    expect(() => createRng(1).stream('bot').int(n)).toThrow(RngError)
  })
})

describe('uniformity', () => {
  it('passes a chi-squared check over 100000 draws in 100 bins', () => {
    const s = createRng(2026).stream('events')
    const bins = new Array<number>(100).fill(0)
    const n = 100_000
    for (let i = 0; i < n; i++) bins[Math.floor(s.next() * 100)]! += 1
    const expected = n / 100
    const chi = bins.reduce((sum, o) => sum + (o - expected) ** 2 / expected, 0)
    // 99 degrees of freedom: the 0.1% critical value is 148.2, so a sound generator fails here once in a thousand seeds.
    expect(chi).toBeLessThan(148.2)
    expect(chi).toBeGreaterThan(55)
  })

  it('has a mean near 0.5 on every stream', () => {
    const rng = createRng(77)
    for (const name of STREAM_NAMES) {
      const xs = draws(rng.stream(name), 20_000)
      const mean = xs.reduce((a, b) => a + b, 0) / xs.length
      expect(Math.abs(mean - 0.5)).toBeLessThan(0.01)
    }
  })
})
