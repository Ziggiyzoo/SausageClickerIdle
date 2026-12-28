import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { tinyConfig } from '../config/fixture.ts'
import { StateError } from '../state/error.ts'
import { createCore } from '../index.ts'

const config = tinyConfig()
const { clockGuard } = createCore(config)
const { BACKGROUND_MAX_GAP_SECONDS, WELCOME_BACK_MIN_SECONDS, CLOCK_JUMP_MAX_DAYS } = config.balance
const DAY_MS = 86_400_000
const T0 = 1_765_470_000_000

describe('clock guard: the wall gap', () => {
  it('reads the gap since highWater in seconds and moves highWater to the reading', () => {
    expect(clockGuard.read(T0, T0 + 90_000)).toEqual({ highWater: T0 + 90_000, wallGapSeconds: 90 })
  })

  it('gives 0 when the wall clock reads earlier than highWater, and does not lower it', () => {
    expect(clockGuard.read(T0, T0 - 3_600_000)).toEqual({ highWater: T0, wallGapSeconds: 0 })
  })

  it('gives 0 for a reading equal to highWater', () => {
    expect(clockGuard.read(T0, T0)).toEqual({ highWater: T0, wallGapSeconds: 0 })
  })

  it('re-anchors on a reading more than CLOCK_JUMP_MAX_DAYS past highWater, with no credit (ADR-9)', () => {
    const far = T0 + (CLOCK_JUMP_MAX_DAYS + 1) * DAY_MS
    expect(clockGuard.read(T0, far)).toEqual({ highWater: far, wallGapSeconds: 0 })
  })

  it('re-anchors on a reading more than CLOCK_JUMP_MAX_DAYS behind highWater, with no credit (ADR-9)', () => {
    const far = T0 - (CLOCK_JUMP_MAX_DAYS + 1) * DAY_MS
    expect(clockGuard.read(T0, far)).toEqual({ highWater: far, wallGapSeconds: 0 })
  })

  it('keeps highWater for a reading exactly CLOCK_JUMP_MAX_DAYS behind it', () => {
    expect(clockGuard.read(T0, T0 - CLOCK_JUMP_MAX_DAYS * DAY_MS)).toEqual({ highWater: T0, wallGapSeconds: 0 })
  })

  it('accepts a reading exactly CLOCK_JUMP_MAX_DAYS past highWater', () => {
    const edge = T0 + CLOCK_JUMP_MAX_DAYS * DAY_MS
    expect(clockGuard.read(T0, edge)).toEqual({ highWater: edge, wallGapSeconds: CLOCK_JUMP_MAX_DAYS * 86_400 })
  })

  it('has no highWater before the first reading: the first finite reading is adopted with no gap', () => {
    expect(clockGuard.read(null, T0)).toEqual({ highWater: T0, wallGapSeconds: 0 })
    // A first reading far from any save is not a jump: there is nothing to jump from.
    expect(clockGuard.read(null, -5)).toEqual({ highWater: -5, wallGapSeconds: 0 })
  })

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    'ignores a wall reading of %s (ASVS 2.2.1)',
    (reading) => {
      expect(clockGuard.read(T0, reading)).toEqual({ highWater: T0, wallGapSeconds: 0 })
      expect(clockGuard.read(null, reading)).toEqual({ highWater: null, wallGapSeconds: 0 })
    },
  )

  it('takes the seconds already stepped live off the gap, and still moves highWater (ADR-9)', () => {
    expect(clockGuard.read(T0, T0 + 3_600_000, 1000)).toEqual({ highWater: T0 + 3_600_000, wallGapSeconds: 2600 })
    expect(clockGuard.read(T0, T0 + 500_000, 1000)).toEqual({ highWater: T0 + 500_000, wallGapSeconds: 0 })
  })

  it('ignores stepped seconds when the reading is refused or re-anchors', () => {
    expect(clockGuard.read(T0, T0 - 5000, 10)).toEqual({ highWater: T0, wallGapSeconds: 0 })
    const far = T0 + (CLOCK_JUMP_MAX_DAYS + 1) * DAY_MS
    expect(clockGuard.read(T0, far, 10)).toEqual({ highWater: far, wallGapSeconds: 0 })
  })

  it.each([Number.NaN, Number.POSITIVE_INFINITY, -1])('refuses %s stepped seconds with a StateError', (stepped) => {
    expect(() => clockGuard.read(T0, T0 + 1000, stepped)).toThrow(StateError)
  })

  it.each([Number.NaN, Number.POSITIVE_INFINITY, '5' as unknown as number, undefined as unknown as number])(
    'refuses a highWater of %s with a StateError',
    (highWater) => {
      expect(() => clockGuard.read(highWater, T0)).toThrow(StateError)
    },
  )
})

describe('clock guard: away and the welcome-back offer', () => {
  it('is away only above BACKGROUND_MAX_GAP_SECONDS', () => {
    expect(clockGuard.isAway(BACKGROUND_MAX_GAP_SECONDS)).toBe(false)
    expect(clockGuard.isAway(BACKGROUND_MAX_GAP_SECONDS + 0.001)).toBe(true)
    expect(clockGuard.isAway(0)).toBe(false)
  })

  it('offers a summary from WELCOME_BACK_MIN_SECONDS credited, not before', () => {
    expect(clockGuard.offersWelcomeBack(WELCOME_BACK_MIN_SECONDS - 0.001)).toBe(false)
    expect(clockGuard.offersWelcomeBack(WELCOME_BACK_MIN_SECONDS)).toBe(true)
    expect(clockGuard.offersWelcomeBack(0)).toBe(false)
  })

  it('offers nothing for 0 credited seconds even when the minimum is 0', () => {
    const lax = createCore({ ...config, balance: { ...config.balance, WELCOME_BACK_MIN_SECONDS: 0 } }).clockGuard
    expect(lax.offersWelcomeBack(0)).toBe(false)
    expect(lax.offersWelcomeBack(0.5)).toBe(true)
  })
})

describe('clock guard: highWater only falls by a re-anchor (P0-23, R-05)', () => {
  const reading = fc.oneof(
    fc.integer({ min: -1e13, max: 1e13 }),
    fc.double({ noNaN: false }),
    fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, T0),
  )

  // Narrowed by ADR-9 (owner, 2026-12-22): the one way down is a re-anchor to a reading more than
  // CLOCK_JUMP_MAX_DAYS behind, which credits nothing.
  it('never decreases except by a far backward re-anchor, and the gap is never negative or non-finite', async () => {
    const maxJumpMs = CLOCK_JUMP_MAX_DAYS * DAY_MS
    await fc.assert(
      fc.property(fc.option(fc.integer({ min: 0, max: 2e12 }), { nil: null }), fc.array(reading), (start, readings) => {
        let highWater = start
        for (const wall of readings) {
          const next = clockGuard.read(highWater, wall)
          if (highWater !== null && next.highWater! < highWater) {
            expect(highWater - wall).toBeGreaterThan(maxJumpMs)
            expect(next).toEqual({ highWater: wall, wallGapSeconds: 0 })
          }
          expect(Number.isFinite(next.wallGapSeconds)).toBe(true)
          expect(next.wallGapSeconds).toBeGreaterThanOrEqual(0)
          highWater = next.highWater
        }
      }),
      { numRuns: 500 },
    )
  })

  it('stepped seconds only ever shrink the gap, never below 0, and never change highWater', async () => {
    const span = 2 * CLOCK_JUMP_MAX_DAYS * DAY_MS
    // Readings near highWater, so most land inside the bound where the subtraction applies.
    const near = fc.oneof(fc.integer({ min: -span, max: span }), fc.integer({ min: -1e6, max: 1e7 }))
    await fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 2e12 }),
        near,
        fc.double({ min: 0, max: 1e5, noNaN: true }),
        (start, offset, stepped) => {
          const wall = start + offset
          const plain = clockGuard.read(start, wall)
          const less = clockGuard.read(start, wall, stepped)
          expect(less.highWater).toBe(plain.highWater)
          expect(Number.isFinite(less.wallGapSeconds)).toBe(true)
          expect(less.wallGapSeconds).toBeGreaterThanOrEqual(0)
          expect(less.wallGapSeconds).toBeCloseTo(Math.max(0, plain.wallGapSeconds - stepped), 6)
        },
      ),
      { numRuns: 500 },
    )
  })

  it('never credits more than CLOCK_JUMP_MAX_DAYS in one reading', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 0, max: 2e12 }), reading, (start, wall) => {
        expect(clockGuard.read(start, wall).wallGapSeconds).toBeLessThanOrEqual(CLOCK_JUMP_MAX_DAYS * 86_400)
      }),
      { numRuns: 500 },
    )
  })
})
