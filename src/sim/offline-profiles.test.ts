// Story 6.6: the `mixed` and `longAbsence` profiles. They take real absences through the offline settle, so they are
// where the x2 claim and the before-you-go boost (Stories 6.3, 6.4) and the Night Shift (6.5) first meet a harness run.
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { decodeBig, encodeBig, fromNumber, toNumber } from '../core/big/index.ts'
import { applyOverrides, createCore, restoreRng } from '../core/index.ts'
import type { GameState } from '../core/index.ts'
import { config } from '../data/index.ts'
import { createDriver } from './driver.ts'
import { holdingEverything } from './held.testing.ts'
import { PROFILES, findProfile, withoutBand } from './profiles.ts'
import type { Profile } from './profiles.ts'
import { createRecorder } from './recorder.ts'
import { buildReport, toMarkdown } from './report.ts'
import { runOne } from './run.ts'
import type { RunResult } from './run.ts'

vi.setConfig({ testTimeout: 120_000 })

const core = createCore(config)
const { MINIGAME_REWARD_CAP, OFFLINE_RATE, BEFORE_YOU_GO_RATE, OFFLINE_CAP_HOURS } = config.balance
const DAY = 86_400
const num = (encoded: string): number => toNumber(decodeBig(encoded))
const report = (profile: Profile, result: RunResult, seed = 1) =>
  buildReport({
    core,
    profile,
    seed,
    phase: 1,
    result,
    gameVersion: '0.0.0',
    nodeVersion: 'test',
    phaseExit: false,
    maxSimDays: 14,
  })

const record = () => ({
  region: 0,
  location: 0,
  peakShare: 0.96,
  secondsHeld: 0,
  dominance: 0,
  startDividendPct: 0.05,
  dominanceBonus: 0,
})

// A state that earns from the first second, so an absence at time 0 has something to credit.
const earning = (): GameState => {
  const s = core.apply(core.initialState(1), { type: 'setAttention', on: true })
  return { ...s, owned: { 'bun-tray': 30 }, revision: s.revision + 1 }
}
const atOnce = (patch: Partial<NonNullable<Profile['absence']>> = {}): Profile => ({
  ...PROFILES.active!,
  name: 'atOnce',
  absence: { sessionSeconds: 0, awaySeconds: 6 * 3600, repeat: false, ...patch },
})

describe('the profile definitions (AC 1)', () => {
  it('defines mixed as active play for a session, an absence, repeated, with the lengths as data', () => {
    const mixed = findProfile('mixed')!
    expect(mixed.clicksPerSecond).toBe(PROFILES.active!.clicksPerSecond)
    expect(mixed.absence).toEqual({ sessionSeconds: 20 * 60, awaySeconds: 8 * 3600, repeat: true })
  })

  it('defines longAbsence as active play until the first win, then three days away, once, then active again', () => {
    const long = findProfile('longAbsence')!
    expect(long.clicksPerSecond).toBe(PROFILES.active!.clicksPerSecond)
    expect(long.absence!.awaySeconds).toBe(3 * DAY)
    expect(long.absence!.repeat).toBe(false)
    expect(long.absence!.atFirstWin).toBe(true)
  })

  it('leaves mixed on the clock, not on a win', () => {
    expect(findProfile('mixed')!.absence!.atFirstWin).not.toBe(true)
  })

  it('scripts the x2 band and the boost band for both, as active does (owner decision OD1)', () => {
    for (const name of ['mixed', 'longAbsence']) {
      const profile = findProfile(name)!
      expect(profile.miniGameBand, name).toBe(PROFILES.active!.miniGameBand)
      expect(profile.beforeYouGoBand, name).toBe(PROFILES.active!.beforeYouGoBand)
    }
  })

  it('gives no other profile an absence', () => {
    for (const [name, profile] of Object.entries(PROFILES))
      if (name !== 'mixed' && name !== 'longAbsence') expect(profile.absence, name).toBeUndefined()
  })

  it('refuses an absence the harness cannot take, rather than spinning', () => {
    const live = { state: core.initialState(1) }
    const make = (absence: NonNullable<Profile['absence']>) =>
      createDriver(
        core,
        live,
        restoreRng(live.state.rng),
        { ...PROFILES.active!, absence },
        createRecorder(core, live, 0),
        0,
      )
    expect(() => make({ sessionSeconds: 0, awaySeconds: 3600, repeat: true })).toThrow(/repeat/)
    expect(() => make({ sessionSeconds: 60, awaySeconds: 0, repeat: false })).toThrow(/away/)
    expect(() => make({ sessionSeconds: 60, awaySeconds: Infinity, repeat: false })).toThrow(/away/)
    expect(() => make({ sessionSeconds: -1, awaySeconds: 60, repeat: false })).toThrow(/session/)
    expect(() => make({ sessionSeconds: 0, awaySeconds: 60, repeat: false })).not.toThrow()
    expect(() => make({ sessionSeconds: 0, awaySeconds: 60, repeat: false, atFirstWin: true })).not.toThrow()
    expect(() => make({ sessionSeconds: 0, awaySeconds: 60, repeat: true, atFirstWin: true })).toThrow(
      /first win.*cannot repeat/,
    )
  })
})

describe('leaving at the first win (driver)', () => {
  const winning = () => ({ ...earning(), owned: { 'bun-tray': 400, 'condiment-station': 400 } })
  const driverOn = (
    absence: NonNullable<Profile['absence']> = {
      sessionSeconds: 0,
      awaySeconds: 3600,
      repeat: false,
      atFirstWin: true,
    },
  ) => {
    const live = { state: winning() }
    const profile = { ...PROFILES.active!, absence }
    const driver = createDriver(core, live, restoreRng(live.state.rng), profile, createRecorder(core, live, 0), 0)
    return { live, driver }
  }

  it('stops a long advance where the win is held, and does not move on before the player leaves', () => {
    const { live, driver } = driverOn()
    const start = live.state.time
    expect(driver.nextAbsenceAt()).toBe(Infinity)
    // Several click slices: a win in the first would be moved on from in the second without the stop.
    driver.advance(250_000)
    expect(live.state.win).not.toBeNull()
    expect(live.state.location).toBe(0)
    expect(live.state.time).toBeLessThan(start + 250_000)
    expect(driver.absenceDue()).toBe(true)
    expect(driver.moveOnAt()).toBeNull()
    driver.pressMoveOn(true)
    expect(live.state.location).toBe(0)
  })

  it('holds Move on for a first-win absence only: a timed profile moves on from a held win', () => {
    const { live, driver } = driverOn({ sessionSeconds: 1200, awaySeconds: 3600, repeat: true })
    driver.advance(250_000)
    // It moved on from the win straight away and runs to its own timed departure, not to a stop at the held win.
    expect(live.state.location).toBeGreaterThan(0)
    expect(driver.absences()).toHaveLength(0)
    expect(driver.nextAbsenceAt()).toBe(1200)
  })

  it('takes the absence once, then moves on and never leaves again', () => {
    const { live, driver } = driverOn()
    driver.advance(250_000)
    expect(driver.takeAbsence()).toBeNull()
    expect(driver.absences()).toHaveLength(1)
    expect(driver.nextAbsenceAt()).toBe(Infinity)
    expect(driver.moveOnAt()).not.toBeNull()
    driver.pressMoveOn(true)
    expect(live.state.location).toBe(1)
  })
})

describe('a mixed run (AC 1, AC 4)', () => {
  let run: RunResult
  beforeAll(() => {
    run = runOne(core, PROFILES.mixed!, 1)
  })

  it('finishes without a fault, a stall or an early stop', () => {
    expect(run.fault).toBeNull()
    expect(run.finished).toBe(true)
    expect(run.stats.stoppedEarly).toBeNull()
    expect(run.incomeFinite).toBe(true)
  })

  // Pins what docs/standards/testing.md says of the nightly profiles (Story 9.6, deferred entry from Story 8.2).
  it('unlocks Back in Business, which its 8 hour absence earns', () => {
    expect(run.stats.achievements.ids).toContain('back-in-business')
  })

  it('leaves for the same time away each session, session after session', () => {
    const { absences } = run.offline!
    expect(absences.length).toBeGreaterThanOrEqual(2)
    for (const a of absences) expect(a.awaySeconds).toBe(8 * 3600)
    for (let i = 1; i < absences.length; i++)
      expect(absences[i]!.leftAtSec - (absences[i - 1]!.leftAtSec + 8 * 3600)).toBeCloseTo(20 * 60, 6)
    expect(absences[0]!.leftAtSec).toBeCloseTo(20 * 60, 6)
  })

  it('claims the welcome-back x2 on each return with the scripted band, and reports what it paid (OD1)', () => {
    const { absences } = run.offline!
    expect(run.welcomeBackClaims).toBe(absences.length)
    for (const a of absences) {
      expect(a.welcomeBonus).not.toBeNull()
      expect(num(a.welcomeBonus!)).toBeCloseTo(
        num(a.cashEarned) * MINIGAME_REWARD_CAP * core.bands.fractionOf('good')!,
        6,
      )
    }
  })

  it('claims the before-you-go boost before each absence, and the report shows the added earnings (OD1)', () => {
    const { absences } = run.offline!
    for (const a of absences) {
      expect(a.boostBand).toBe('good')
      expect(num(a.boostCashEarned)).toBeGreaterThan(0)
      expect(num(a.boostCashEarned)).toBeLessThan(num(a.cashEarned))
    }
    const total = absences.reduce((n, a) => n + num(a.boostCashEarned), 0)
    expect(num(run.offline!.boostCashEarned)).toBeCloseTo(total, 6)
  })

  it('credits the whole 8 hours, not the plain cap alone: the boost lifted the cap and the rate', () => {
    for (const a of run.offline!.absences) {
      expect(a.creditedSeconds).toBe(8 * 3600)
      expect(a.capped).toBe(false)
    }
  })

  it('totals the away time, the Cash and the x2 from the absences, and counts the boosts', () => {
    const { absences } = run.offline!
    const sum = (pick: (a: (typeof absences)[number]) => number) => absences.reduce((n, a) => n + pick(a), 0)
    expect(run.offline!.awaySeconds).toBe(sum((a) => a.awaySeconds))
    expect(num(run.offline!.cashEarned)).toBeCloseTo(
      sum((a) => num(a.cashEarned)),
      3,
    )
    expect(num(run.offline!.welcomeBonus)).toBeCloseTo(
      sum((a) => num(a.welcomeBonus!)),
      3,
    )
    // One boost before each absence and one as the run ends; a missed claim before leaving would show as one fewer.
    expect(run.beforeYouGoClaims).toBe(absences.length + 1)
    expect(absences.every((a) => a.boostBand === 'good')).toBe(true)
  })

  it('loses share to the rival on every absence, and totals it', () => {
    const { absences } = run.offline!
    for (const a of absences) {
      expect(a.shareAfter).toBeLessThanOrEqual(a.shareBefore)
      expect(a.shareLost).toBeCloseTo(a.shareBefore - a.shareAfter, 12)
    }
    expect(run.offline!.shareLost).toBeCloseTo(
      absences.reduce((n, a) => n + a.shareLost, 0),
      12,
    )
    expect(run.offline!.shareLost).toBeGreaterThan(0)
  })

  it('completes region 1 and reports the time to it on the wall clock and on the game clock', () => {
    const region = run.stages.find((s) => s.kind === 'region')!
    const done = run.offline!.regionComplete!
    expect(done.wallSeconds).toBe(region.reachedAtSec)
    expect(done.wallSeconds).toBeGreaterThan(done.playSeconds)
    const before = run.offline!.absences.filter((a) => a.leftAtSec < done.wallSeconds)
    expect(done.wallSeconds - done.playSeconds).toBeCloseTo(
      before.reduce((n, a) => n + a.awaySeconds, 0),
      6,
    )
  })

  it('is deterministic', () => {
    expect(JSON.stringify(runOne(core, PROFILES.mixed!, 1))).toBe(JSON.stringify(run))
  })
})

describe('a longAbsence run, bounded', () => {
  it('takes its absence within a bounded run, so a driver that never leaves fails here and not by timeout', () => {
    const bounded = runOne(core, PROFILES.longAbsence!, 1, { maxSimSeconds: 1800 })
    expect(bounded.offline!.absences).toHaveLength(1)
  })
})

describe('a longAbsence run (AC 2)', () => {
  let run: RunResult
  beforeAll(() => {
    run = runOne(core, PROFILES.longAbsence!, 1)
  })

  it('unlocks Back in Business, which its three day absence earns (docs/standards/testing.md)', () => {
    expect(run.stats.achievements.ids).toContain('back-in-business')
  })

  it('plays a session, is away three days once, and plays on to the end of the region', () => {
    expect(run.fault).toBeNull()
    expect(run.finished).toBe(true)
    expect(run.offline!.absences).toHaveLength(1)
    expect(run.offline!.absences[0]!.awaySeconds).toBe(3 * DAY)
    expect(run.stages.some((s) => s.kind === 'region')).toBe(true)
  })

  it('credits the cap, not three days, but still advances the rival for the whole absence', () => {
    const a = run.offline!.absences[0]!
    expect(a.capped).toBe(true)
    expect(a.creditedSeconds).toBeLessThan(3 * DAY)
    expect(a.creditedSeconds).toBeGreaterThanOrEqual(OFFLINE_CAP_HOURS * 3600)
  })

  it('leaves at the first win, while it is held, so the share it can lose is measurable', () => {
    const a = run.offline!.absences[0]!
    const first = run.stages.find((s) => s.kind === 'location')!
    expect(a.leftAtSec).toBeCloseTo(first.reachedAtSec, 6)
    expect(run.stages.filter((s) => s.kind === 'location' && s.reachedAtSec < a.leftAtSec)).toHaveLength(0)
    expect(a.shareBefore).toBeGreaterThanOrEqual(config.balance.WIN_THRESHOLD)
    expect(a.shareLost).toBeGreaterThan(0.02)
  })

  it('moves on only after the return: no second location is won while away', () => {
    const a = run.offline!.absences[0]!
    const second = run.stages.filter((s) => s.kind === 'location')[1]
    expect(second).toBeDefined()
    expect(second!.reachedAtSec).toBeGreaterThanOrEqual(a.leftAtSec + a.awaySeconds)
  })

  it('reports the share before and after the absence and the share it cost', () => {
    const a = run.offline!.absences[0]!
    expect(a.shareBefore).toBeGreaterThan(0)
    expect(a.shareAfter).toBeLessThan(a.shareBefore)
    expect(run.offline!.shareLost).toBeCloseTo(a.shareBefore - a.shareAfter, 12)
  })

  it('shows the cost of RIVAL_OFFLINE_RATE: a rival that does not move while away costs no share', () => {
    const still = createCore(applyOverrides(config, { RIVAL_OFFLINE_RATE: 0 }))
    const frozen = runOne(still, PROFILES.longAbsence!, 1)
    expect(frozen.fault).toBeNull()
    expect(frozen.offline!.absences[0]!.shareLost).toBe(0)
    expect(run.offline!.shareLost).toBeGreaterThan(frozen.offline!.shareLost)
  })

  it('carries its figures into the report and the Markdown', () => {
    const r = report(PROFILES.longAbsence!, run)
    expect(r.offline!.absences[0]!.shareBefore).toBe(run.offline!.absences[0]!.shareBefore)
    expect(r.offline!.absences[0]!.shareAfter).toBe(run.offline!.absences[0]!.shareAfter)
    const md = toMarkdown([r])
    expect(md).toContain('## Offline absences')
    expect(md).toContain('Share before')
    expect(md).toContain('Share after')
    expect(md).toContain('Share lost')
    expect(md).toContain('Region complete')
    expect(JSON.parse(JSON.stringify(r)).offline.regionComplete.wallSeconds).toBeGreaterThan(3 * DAY)
  })
})

describe('the report of an offline profile (AC 4, D22)', () => {
  it('judges that the run finishes and stays inside its regression bands: no design target, a verdict that passes', () => {
    const r = report(PROFILES.mixed!, runOne(core, PROFILES.mixed!, 2), 2)
    expect(r.targets.map((t) => t.id)).toEqual(['no-stall', 'regression-region-complete', 'regression-end-income'])
    expect(r.verdict).toBe('pass')
    expect(r.offline).toBeDefined()
    expect(toMarkdown([r])).toContain('## Offline absences')
  })

  it('fails the run that does not finish', () => {
    const r = report(PROFILES.mixed!, runOne(core, PROFILES.mixed!, 2, { maxSimSeconds: 600 }), 2)
    expect(r.verdict).toBe('fail')
    expect(r.targets.find((t) => t.id === 'no-stall')?.status).toBe('fail')
  })

  it('prints one row per absence with its own figures, and says when the region was not completed', () => {
    const absence = {
      leftAtSec: 1200,
      awaySeconds: 28_800,
      creditedSeconds: 28_800,
      capped: false,
      cashEarned: encodeBig(fromNumber(5000)),
      sharesEarned: encodeBig(fromNumber(0)),
      boostBand: 'good',
      boostCashEarned: encodeBig(fromNumber(1000)),
      welcomeBonus: null,
      shareBefore: 0.8,
      shareAfter: 0.6,
      shareLost: 0.2,
    }
    const base = report(PROFILES.mixed!, runOne(core, PROFILES.mixed!, 1, { endTime: 60 }))
    const forged = {
      ...base,
      offline: {
        absences: [absence],
        awaySeconds: 28_800,
        shareLost: 0.2,
        cashEarned: absence.cashEarned,
        boostCashEarned: absence.boostCashEarned,
        welcomeBonus: encodeBig(fromNumber(0)),
        regionComplete: null,
      },
    }
    const md = toMarkdown([forged])
    expect(md).toContain('| mixed | 1 | 1 | 1200 | 28800 | 28800 | 0.8000 | 0.6000 | 0.2000 | 5000 | 1000 | none |')
    expect(md).toContain('| mixed | 1 | 1 | 28800 | 0.2000 | 5000 | 1000 | 0 | not complete | not complete |')
  })

  it('leaves the reports of profiles with no absence as they were: no offline key, no section', () => {
    const r = report(PROFILES.active!, runOne(core, PROFILES.active!, 1, { endTime: 300 }))
    expect('offline' in r).toBe(false)
    expect(toMarkdown([r])).not.toContain('Offline absences')
  })

  it('passes on every nightly seed: finishing without a stall, a fault or an offline win', () => {
    for (const profile of [PROFILES.mixed!, PROFILES.longAbsence!])
      for (const seed of [1, 2, 3, 4, 5]) {
        const result = runOne(core, profile, seed)
        expect(result.fault, `${profile.name} ${seed}`).toBeNull()
        const r = report(profile, result, seed)
        expect(r.verdict, `${profile.name} ${seed}`).toBe('pass')
        expect(r.offline!.regionComplete, `${profile.name} ${seed}`).not.toBeNull()
        // A longAbsence that never reached its first win would pass with no absence at all.
        if (profile.name === 'longAbsence') {
          expect(result.offline!.absences, `${profile.name} ${seed}`).toHaveLength(1)
          expect(result.offline!.absences[0]!.shareBefore, `${profile.name} ${seed}`).toBeGreaterThanOrEqual(
            config.balance.WIN_THRESHOLD,
          )
          expect(result.offline!.shareLost, `${profile.name} ${seed}`).toBeGreaterThan(0.02)
        }
      }
  })
})

describe('no location is won while away (AC 3, regression)', () => {
  it('holds on every absence of a real run: the place, the win and the records are as they were', () => {
    const seen: { before: GameState; after: GameState }[] = []
    const spied = {
      ...core,
      settleOffline: (state: GameState, away: number) => {
        const settled = core.settleOffline(state, away)
        seen.push({ before: state, after: settled.state })
        return settled
      },
    } as typeof core
    const run = runOne(spied, PROFILES.mixed!, 3)
    expect(run.fault).toBeNull()
    expect(seen.length).toBeGreaterThanOrEqual(2)
    for (const { before, after } of seen) {
      expect(after.region).toBe(before.region)
      expect(after.location).toBe(before.location)
      expect(after.conquered).toEqual(before.conquered)
      expect(after.win === null).toBe(before.win === null)
      expect(after.endOfSlice).toBe(before.endOfSlice)
    }
  })

  it('puts no stage inside an absence on the wall clock', () => {
    const run = runOne(core, PROFILES.mixed!, 3)
    for (const stage of run.stages.filter((s) => s.kind === 'location' || s.kind === 'region'))
      for (const a of run.offline!.absences)
        expect(stage.reachedAtSec <= a.leftAtSec || stage.reachedAtSec >= a.leftAtSec + a.awaySeconds).toBe(true)
  })

  it.each([
    ['moves to another location', (s: GameState) => ({ ...s, location: s.location + 1 })],
    ['moves to another region', (s: GameState) => ({ ...s, region: s.region + 1 })],
    ['adds a conquered record', (s: GameState) => ({ ...s, conquered: [...s.conquered, s.conquered[0] ?? record()] })],
    ['ends the slice', (s: GameState) => ({ ...s, endOfSlice: true })],
  ])('stops the run as a fault when a settle %s without a win', (_name, forge) => {
    const start = earning()
    const cheat = {
      ...core,
      settleOffline: (state: GameState, away: number) => {
        const settled = core.settleOffline(state, away)
        return { ...settled, state: forge(settled.state) }
      },
    } as typeof core
    const run = runOne(cheat, atOnce(), 1, { start, endTime: start.time + 60 })
    expect(run.fault).toMatch(/changed the place or the win while away/)
  })

  it('stops the run as a fault when a settle clears the win a player was holding', () => {
    const start = { ...earning(), win: { heldSince: 0, peakShare: 0.9 } }
    const cheat = {
      ...core,
      settleOffline: (state: GameState, away: number) => {
        const settled = core.settleOffline(state, away)
        return { ...settled, state: { ...settled.state, win: null } }
      },
    } as typeof core
    expect(runOne(core, atOnce(), 1, { start, endTime: start.time + 60 }).fault).toBeNull()
    const run = runOne(cheat, atOnce(), 1, { start, endTime: start.time + 60 })
    expect(run.fault).toMatch(/changed the place or the win while away/)
  })

  it('stops the run as a fault when a settle wins a location', () => {
    // A state far past the win threshold that no win check has seen yet: only a settle that checks wins could win it.
    // Every unlock is held already: one found by the run's first action runs the win check (Story 8.1), which would
    // record the win before the settle and leave nothing for a cheating settle to win.
    const start = holdingEverything(core, {
      ...earning(),
      owned: { 'bun-tray': 400, 'condiment-station': 400 },
    })
    expect(start.win).toBeNull()
    const cheat = {
      ...core,
      settleOffline: (state: GameState, away: number) => {
        const settled = core.settleOffline(state, away)
        return { ...settled, state: core.checkWin(settled.state) }
      },
    } as typeof core
    const honest = runOne(core, atOnce(), 1, { start, endTime: start.time + 60 })
    expect(honest.fault).toBeNull()
    const run = runOne(cheat, atOnce(), 1, { start, endTime: start.time + 60 })
    expect(run.fault).toMatch(/changed the place or the win while away/)
  })
})

describe('a run that stops early or cannot leave (review hardening)', () => {
  it('closes an offline run out to the end of its window after an early stop, not just to its first absence', () => {
    const run = runOne(core, PROFILES.mixed!, 1, { endTime: 3000, policy: () => null })
    expect(run.stats.stoppedEarly).not.toBeNull()
    expect(run.stats.endTime).toBe(3000)
    expect(run.offline!.absences).toHaveLength(0)
  })

  it('measures the time to region complete from where the run started, not from time 0', () => {
    const location = core.config.regions[0]!.locations.length - 1
    const start = {
      ...earning(),
      location,
      time: 500,
      win: { heldSince: 500, peakShare: 0.9 },
      conquered: [{ ...record(), location }],
      endOfSlice: false,
    }
    const run = runOne(core, atOnce(), 1, { start, endTime: 560 })
    expect(run.fault).toBeNull()
    expect(run.offline!.regionComplete).toEqual({ wallSeconds: 0, playSeconds: 0 })
  })

  it('faults a repeating session too short for the clock to move, rather than looping at the same time', () => {
    let settles = 0
    const counting = {
      ...core,
      settleOffline: (state: GameState, away: number) => {
        if (++settles > 50) throw new Error('runaway absences')
        return core.settleOffline(state, away)
      },
    } as typeof core
    const tiny: Profile = {
      ...PROFILES.active!,
      name: 'tiny',
      absence: { sessionSeconds: 1e-20, awaySeconds: 3600, repeat: true },
    }
    const start = { ...earning(), time: 1000 }
    const run = runOne(counting, tiny, 1, { start, endTime: 5000 })
    expect(run.fault).toMatch(/session.*too short/)
    expect(settles).toBeLessThanOrEqual(2)
  })
})

describe('the claims around an absence, on a state with nothing else going on (AC 1)', () => {
  const start = earning()

  it('claims the boost before leaving, and the absence earns more for it by the boost rate', () => {
    const boosted = runOne(core, atOnce(), 1, { start, endTime: 120 })
    const plain = runOne(core, { ...atOnce(), beforeYouGoBand: undefined } as Profile, 1, { start, endTime: 120 })
    const a = boosted.offline!.absences[0]!
    const p = plain.offline!.absences[0]!
    expect(a.boostBand).toBe('good')
    expect(p.boostBand).toBeNull()
    expect(num(p.boostCashEarned)).toBe(0)
    const raise = BEFORE_YOU_GO_RATE * MINIGAME_REWARD_CAP * core.bands.fractionOf('good')!
    expect(num(a.cashEarned) / num(p.cashEarned)).toBeCloseTo((OFFLINE_RATE + raise) / OFFLINE_RATE, 9)
    expect(num(a.boostCashEarned)).toBeCloseTo(num(a.cashEarned) - num(p.cashEarned), 6)
  })

  it('claims the x2 once on return, and not at all for a profile with no band', () => {
    const claimed = runOne(core, atOnce(), 1, { start, endTime: 120 })
    expect(claimed.welcomeBackClaims).toBe(1)
    const a = claimed.offline!.absences[0]!
    expect(num(a.welcomeBonus!)).toBeCloseTo(
      num(a.cashEarned) * MINIGAME_REWARD_CAP * core.bands.fractionOf('good')!,
      6,
    )
    const bandless = runOne(core, withoutBand(atOnce()), 1, { start, endTime: 120 })
    expect(bandless.welcomeBackClaims).toBe(0)
    expect(bandless.offline!.absences[0]!.welcomeBonus).toBeNull()
  })

  it('claims the x2 on return although the boost claimed just before leaving started the shared cooldown', () => {
    const run = runOne(core, atOnce(), 1, { start, endTime: 120 })
    expect(run.offline!.absences[0]!.boostBand).toBe('good')
    expect(run.welcomeBackClaims).toBe(1)
  })
})
