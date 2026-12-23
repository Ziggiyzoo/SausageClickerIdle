import { describe, expect, it } from 'vitest'
import { UsageError, parseCompareArgs, parseRunArgs, parseSeeds } from './args.ts'

describe('parseSeeds', () => {
  it('reads singles, ranges and lists, once each', () => {
    expect(parseSeeds('7')).toEqual([7])
    expect(parseSeeds('1-3')).toEqual([1, 2, 3])
    expect(parseSeeds('1,3-4,3')).toEqual([1, 3, 4])
  })

  it('refuses seeds at or above 2^32', () => {
    expect(parseSeeds('4294967295')).toEqual([4294967295])
    expect(() => parseSeeds('4294967296')).toThrow(UsageError)
    expect(() => parseSeeds('1-4294967296')).toThrow(UsageError)
  })

  it('caps the number of seeds at 1000', () => {
    expect(parseSeeds('1-1000')).toHaveLength(1000)
    expect(() => parseSeeds('1-1001')).toThrow(UsageError)
    expect(() => parseSeeds('1-600,1001-1600')).toThrow(UsageError)
  })

  it.each(['1,', ',1', '', 'x', '1-', '-1', '5-1', '1.5', '1e3', '0', '01', '1-05', '9007199254740993'])(
    'refuses "%s"',
    (text) => {
      expect(() => parseSeeds(text)).toThrow(UsageError)
    },
  )
})

describe('parseRunArgs', () => {
  it('defaults to idle and active, seeds 1-5, phase 1', () => {
    const a = parseRunArgs([])
    expect(a.profiles).toEqual(['idle', 'active'])
    expect(a.seeds).toEqual([1, 2, 3, 4, 5])
    expect(a.phase).toBe(1)
  })

  it('keeps an empty --profile empty so the CLI can refuse it', () => {
    expect(parseRunArgs(['--profile', '']).profiles).toEqual([])
  })

  it.each(['01', '0', '-1', '1.5', '', 'x', '9007199254740993', '99999999999999999999'])(
    'refuses --phase "%s"',
    (phase) => {
      expect(() => parseRunArgs(['--phase', phase])).toThrow(UsageError)
    },
  )

  it('refuses an unknown flag and a positional', () => {
    expect(() => parseRunArgs(['--nope'])).toThrow(UsageError)
    expect(() => parseRunArgs(['extra'])).toThrow(UsageError)
  })
})

describe('--auto-counter (Story 8.5)', () => {
  it('is off unless asked for, so the per-PR runs never use it', () => {
    expect(parseRunArgs([]).autoCounter).toBe(false)
    expect(parseRunArgs(['--auto-counter']).autoCounter).toBe(true)
  })
})

describe('--max-sim-days and --phase-exit', () => {
  it('defaults to 14 days and no exit run', () => {
    expect(parseRunArgs([]).maxSimDays).toBe(14)
    expect(parseRunArgs([]).phaseExit).toBe(false)
  })
  it('reads a positive number of days and the exit flag', () => {
    expect(parseRunArgs(['--max-sim-days', '0.5', '--phase-exit'])).toMatchObject({ maxSimDays: 0.5, phaseExit: true })
  })
  it('refuses a cap whose seconds are not finite or beyond a century', () => {
    expect(() => parseRunArgs(['--max-sim-days', `1${'0'.repeat(300)}`])).toThrow(UsageError)
    expect(() => parseRunArgs(['--max-sim-days', `1${'0'.repeat(306)}`])).toThrow(UsageError)
    expect(() => parseRunArgs(['--max-sim-days', '36501'])).toThrow(UsageError)
    expect(parseRunArgs(['--max-sim-days', '36500']).maxSimDays).toBe(36500)
  })
  it.each(['0', '-1', 'x', '', 'Infinity', 'NaN', '1e999', '0x10'])('refuses --max-sim-days "%s"', (v) => {
    expect(() => parseRunArgs(['--max-sim-days', v])).toThrow(UsageError)
  })
})

describe('parseCompareArgs', () => {
  it('needs exactly two files', () => {
    expect(parseCompareArgs(['a.json', 'b.json'])).toEqual({ a: 'a.json', b: 'b.json' })
    expect(() => parseCompareArgs(['a.json'])).toThrow(UsageError)
    expect(() => parseCompareArgs(['a', 'b', 'c'])).toThrow(UsageError)
    expect(() => parseCompareArgs(['a', 'b', '--x'])).toThrow(UsageError)
  })
})
