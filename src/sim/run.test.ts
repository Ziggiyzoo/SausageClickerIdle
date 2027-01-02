import { describe, expect, it, vi } from 'vitest'
import { ZERO, decodeBig, encodeBig, fromNumber, fromString, gt, toNumber } from '../core/big/index.ts'
import { applyOverrides, createCore } from '../core/index.ts'
import { config } from '../data/index.ts'
import { withMoveOn } from './pair.ts'
import { PROFILES } from './profiles.ts'
import { buildReport } from './report.ts'
import { EVENT_SLICE_SECONDS } from './driver.ts'
import { PHASE_1, PHASES } from './phases.ts'
import { achievementStats, findFault, jumpLength, runOne } from './run.ts'
import type { Core, GameState } from '../core/index.ts'

// A harness run is a whole region of 5 s hops while events are possible: about a second here, several times that on a hosted runner.
vi.setConfig({ testTimeout: 30_000 })

const core = createCore(config)

// A core whose derive returns a poisoned field, to prove the harness stops instead of carrying on.
const withDerive = (base: Core, patch: Partial<ReturnType<Core['derive']>>): Core => ({
  ...base,
  derive: (state, ctx) => ({ ...base.derive(state, ctx), ...patch }),
})
// A pending boundary far past the run keeps jumps capped without ever firing.
const farBoundary = (base: Core, time: number): Core => ({
  ...base,
  initialState: (seed): GameState => ({
    ...base.initialState(seed),
    time,
    boundaries: [{ at: time + 1e12, kind: 'test' } as unknown as GameState['boundaries'][number]],
  }),
})

describe('jumpLength', () => {
  it('jumps the whole wait when nothing is scheduled', () => {
    expect(jumpLength(1234, false, 5)).toBe(1234)
  })
  it('caps the jump while boundaries are pending', () => {
    expect(jumpLength(1234, true, 5)).toBe(5)
    expect(jumpLength(2, true, 5)).toBe(2)
  })
})

describe('findFault', () => {
  it('reports a non-finite cash value and passes a finite state', () => {
    const state = core.initialState(1)
    expect(findFault(core, state)).toBeNull()
    expect(findFault(core, { ...state, cash: fromString('NaN') })).toMatch(/cash/)
  })

  it('reports a non-finite click value and a non-finite click count', () => {
    const state = core.initialState(1)
    expect(findFault(withDerive(core, { clickValue: fromString('NaN') }), state)).toMatch(/click value/)
    expect(findFault(core, { ...state, clicks: Number.NaN })).toMatch(/clicks/)
  })

  it('reports a non-finite achievement counter', () => {
    const state = core.initialState(1)
    expect(findFault(core, { ...state, cashEarned: fromString('NaN') })).toMatch(/achievement counter/)
    expect(findFault(core, { ...state, highestIncome: fromString('NaN') })).toMatch(/achievement counter/)
  })
})

describe('achievementStats', () => {
  it('reads each counter from its own field', () => {
    const state = {
      ...core.initialState(1),
      achievements: ['a', 'b'],
      familyCounts: { clicks: 2, tiny: 1, stray: 9 },
      clicks: 11,
      eventsCountered: 22,
      customersServed: 33,
      conquered: [{} as never, {} as never, {} as never, {} as never],
      cashEarned: fromString('5000'),
      sharesEarned: fromString('600'),
      highestIncome: fromString('70'),
    }
    const a = achievementStats(state, 9, ['clicks', 'tiny', 'unlit'])
    expect([a.unlocked, a.total, a.ids]).toEqual([2, 9, ['a', 'b']])
    // Listed families only, zero for one with no count, and the total is theirs alone (the config lists no 'stray').
    expect(a.families).toEqual({ total: 3, byFamily: { clicks: 2, tiny: 1, unlit: 0 } })
    expect(a.counters).toEqual({
      clicks: 11,
      eventsCountered: 22,
      customersServed: 33,
      locationsConquered: 4,
      cashEarned: encodeBig(state.cashEarned),
      sharesEarned: encodeBig(state.sharesEarned),
      highestIncomePerSecond: encodeBig(state.highestIncome),
    })
  })
})

describe('runOne long waits and early stops', () => {
  const dear = createCore(
    applyOverrides(core.config, {
      START_CASH: 0,
      GRILL_MASTER_BASE_COST: 1e300,
      'items.0.baseCost': 1e300,
      'items.1.baseCost': 1e300,
      'items.2.baseCost': 1e300,
      'items.3.baseCost': 1e300,
    }),
  )

  it('splits a very long wait so click batches stay within the payload bound', () => {
    // 8 clicks per second over 2.5e5 s is 2e6 clicks, over one batch of 1e6. Events make the bot hop in
    // HARNESS_MAX_JUMP steps, so the jump is lifted to reach one long wait.
    const r = runOne(createCore(applyOverrides(dear.config, { HARNESS_MAX_JUMP: 1e9 })), PROFILES.active!, 1, {
      endTime: 2.5e5,
    })
    expect(r.fault).toBeNull()
    expect(r.stats.clicks).toBeGreaterThan(1_900_000)
  })

  it('says so when the bot stops buying early', () => {
    const r = runOne(dear, PROFILES.idle!, 1, { endTime: 100 })
    expect(r.stats.stoppedEarly).toMatch(/income is zero/)
    expect(r.stats.endTime).toBe(100)
    expect(runOne(core, PROFILES.idle!, 1, { endTime: 100 }).stats.stoppedEarly).toBeNull()
  })

  it('does not call a run that stopped early finished', () => {
    expect(runOne(dear, PROFILES.idle!, 1, { endTime: 100 }).finished).toBe(false)
    expect(runOne(core, PROFILES.idle!, 1, { endTime: 100 }).finished).toBe(true)
  })
})

describe('runOne', () => {
  it('is deterministic for a seed and profile', () => {
    const a = runOne(core, PROFILES.active!, 3, { endTime: 600 })
    const b = runOne(core, PROFILES.active!, 3, { endTime: 600 })
    expect(JSON.stringify(a)).toBe(JSON.stringify(b))
    expect(a.fault).toBeNull()
  })

  it('costs decisions, not virtual seconds', () => {
    const r = runOne(core, PROFILES.idle!, 1, { endTime: 3600 })
    expect(r.stats.endTime).toBe(3600)
    expect(r.stats.decisions).toBeLessThan(3000)
    expect(r.stages[0]?.kind).toBe('firstPurchase')
  })

  it('spends only on region 1 items and Grill Master', () => {
    const r = runOne(core, PROFILES.active!, 1, { endTime: 3600 })
    const allowed = new Set(['grill-master', 'bun-tray', 'condiment-station', 'second-griddle', 'tea-urn', 'dividend'])
    for (const id of Object.keys(r.stats.purchases)) expect(allowed.has(id)).toBe(true)
  })

  it('counts clicks through the real bucket, so 30 per second is truncated to CLICK_CAP', () => {
    const fast = { name: 'fast', clicksPerSecond: 30, moveOnDelaySeconds: 0 }
    const { CLICK_CAP, CLICK_BURST } = core.config.balance
    const r = runOne(core, fast, 1, { endTime: 600 })
    expect(r.stats.clicks).toBeLessThanOrEqual(CLICK_CAP * 600 + CLICK_BURST)
    expect(r.stats.clicks).toBeGreaterThan(CLICK_CAP * 600 * 0.9)
  })

  it('does not click when idle', () => {
    expect(runOne(core, PROFILES.idle!, 1, { endTime: 600 }).stats.clicks).toBe(0)
  })

  it('takes log-spaced samples that stay few for long runs', () => {
    // Events make the bot hop in HARNESS_MAX_JUMP steps; lifting the jump keeps this a test of the sampling.
    const r = runOne(createCore(applyOverrides(core.config, { HARNESS_MAX_JUMP: 1e9 })), PROFILES.idle!, 1, {
      endTime: 86400,
    })
    const times = r.samples.map((s) => s.t)
    expect(times).toEqual([...times].sort((x, y) => x - y))
    expect(times.length).toBeLessThan(500)
    expect(times.length).toBeGreaterThan(20)
    expect(typeof r.samples[0]!.cash).toBe('string')
  })
})

describe('runOne market share', () => {
  it('samples share in [0, 1], from 0 with no income', () => {
    for (const name of ['idle', 'active'] as const) {
      const r = runOne(core, PROFILES[name]!, 1, { endTime: 600 })
      expect(r.samples[0]!.share, name).toBe(0)
      for (const s of r.samples) expect(s.share >= 0 && s.share <= 1, `${name} ${s.t}`).toBe(true)
      expect(r.samples[r.samples.length - 1]!.share, name).toBeGreaterThan(0)
    }
  })

  it('samples the dividend share: zero until a location is conquered, then positive and below 1', () => {
    const r = runOne(core, PROFILES.active!, 1, { endTime: 4000 })
    const left = r.stats.conquered.filter((c) => c.location < core.config.regions[0]!.locations.length - 1)
    expect(left.length).toBeGreaterThanOrEqual(1)
    for (const s of r.samples) expect(s.dividendShare >= 0 && s.dividendShare < 1, `t=${s.t}`).toBe(true)
    expect(r.samples[0]!.dividendShare).toBe(0)
    const first = r.stages.find((s) => s.kind === 'location')!
    const before = r.samples.filter((s) => s.t < first.reachedAtSec)
    expect(before.every((s) => s.dividendShare === 0)).toBe(true)
    expect(r.samples[r.samples.length - 1]!.dividendShare).toBeGreaterThan(0)
    // Encoded like income, so the report stays JSON-clean.
    expect(typeof r.samples[r.samples.length - 1]!.dividendIncome).toBe('string')
  })

  it('has a held run pay more of its income as dividends than a run that leaves at the win', () => {
    // Each run is read at its own `dividend` stage, the same state in both (the dividend share when the third location is won),
    // not at a clock time: the held run reaches it later, and a clock moves with every retune of the economy.
    const stageShare = (name: 'active' | 'activeHeld', seed: number): number => {
      const r = runOne(core, PROFILES[name]!, seed, { endTime: 8000 })
      const stage = r.stages.find((s) => s.kind === 'dividend')
      expect(stage, `${name} seed ${seed}`).toBeDefined()
      return stage!.value!
    }
    for (const seed of [1, 2, 3, 4, 5])
      expect(stageShare('activeHeld', seed), `seed ${seed}`).toBeGreaterThan(stageShare('active', seed))
  }, 60_000)

  it('samples Shares over time: none until a location is conquered, then growing at the summed rate', () => {
    const r = runOne(core, PROFILES.active!, 1, { endTime: 4000 })
    const num = (x: string) => Number(x)
    expect(r.samples[0]!.shares).toBe('0e0')
    expect(r.samples[0]!.sharesPerSecond).toBe('0e0')
    const first = r.stages.find((s) => s.kind === 'location')!
    for (const s of r.samples.filter((x) => x.t < first.reachedAtSec)) expect(num(s.shares), `t=${s.t}`).toBe(0)
    // Held Shares fall when the bot spends them (Story 5.4), so the climb is read from the total earned.
    const earned = r.samples.map((s) => toNumber(decodeBig(s.sharesEarned)))
    for (let i = 1; i < earned.length; i++) expect(earned[i]!).toBeGreaterThanOrEqual(earned[i - 1]!)
    r.samples.forEach((s, i) => expect(toNumber(decodeBig(s.shares))).toBeLessThanOrEqual(earned[i]! + 1e-9))
    const last = r.samples[r.samples.length - 1]!
    expect(earned[earned.length - 1]!).toBeGreaterThan(0)
    expect(earned[earned.length - 1]!).toBeLessThanOrEqual(toNumber(decodeBig(last.sharesPerSecond)) * last.t)
  })

  it('buys a Franchise upgrade at once when Shares cover it and Cash does not: it never waits on Cash', () => {
    // 1e6 Shares and no Cash: a Shares price of 100 would take a Cash wait if the bot compared it with Cash,
    // and with no income it would stop at "unaffordable and income is zero" instead.
    const rich: Core = {
      ...core,
      initialState: (seed) => ({
        ...core.initialState(seed),
        cash: ZERO,
        shares: fromNumber(1e6),
        sharesEarned: fromNumber(1e6),
      }),
    }
    let asked = 0
    const policy = () =>
      asked++ === 0 ? { item: 'franchise-handbook', cost: fromNumber(100), franchise: 'franchise-handbook' } : null
    const r = runOne(rich, PROFILES.idle!, 1, { endTime: 5, policy })
    expect(r.fault).toBeNull()
    expect(r.stats.franchise).toEqual({ 'franchise-handbook': 1 })
    expect(r.stats.purchases.franchise).toBe(1)
    expect(r.stats.stoppedEarly).toBe('no eligible purchase')
  })

  it('records the Franchise levels the bot bought, spends Shares for them and credits no item formula', () => {
    const r = runOne(core, PROFILES.idle!, 1)
    const levels = Object.values(r.stats.franchise).reduce((a, b) => a + b, 0)
    expect(levels).toBeGreaterThan(0)
    expect(r.stats.purchases.franchise).toBe(levels)
    const last = r.samples[r.samples.length - 1]!
    expect(toNumber(decodeBig(last.sharesEarned))).toBeGreaterThan(toNumber(decodeBig(last.shares)))
    expect(r.stats.formulas.items.count).toBe(
      Object.entries(r.stats.purchases)
        .filter(([id]) => id !== 'grill-master' && id !== 'dividend' && id !== 'franchise')
        .reduce((n, [, c]) => n + c, 0),
    )
  })

  it('faults when Shares turn non-finite', () => {
    const state = core.initialState(1)
    expect(findFault(core, state)).toBeNull()
    expect(findFault(core, { ...state, shares: fromString('NaN') })).toMatch(/shares/)
    expect(findFault(core, { ...state, sharesEarned: fromString('NaN') })).toMatch(/shares/)
    expect(findFault(withDerive(core, { sharesPerSecond: fromString('NaN') }), state)).toMatch(/shares/)
  })

  // The rate is only read for the locations conquered so far, so a tier growth that
  // overflows at a later region would first show deep in a run.
  it('faults when the Shares rate would overflow at any region of the config', () => {
    const huge = createCore(applyOverrides(core.config, { SHARES_TIER_GROWTH: 1e200 }))
    expect(core.config.regions.length).toBeGreaterThan(2)
    expect(findFault(huge, huge.initialState(1))).toMatch(/Shares rate is not finite at region 3/)
    // Finite at the base (0.01 x 1e150^2 = 1e298) and over double range only with the dominance factor.
    const bonus = createCore(applyOverrides(core.config, { SHARES_TIER_GROWTH: 1e150, SHARES_DOMINANCE_MAX: 1e20 }))
    expect(findFault(bonus, bonus.initialState(1))).toMatch(/Shares rate is not finite at region 3/)
    const fine = createCore(applyOverrides(core.config, { SHARES_TIER_GROWTH: 1e100 }))
    expect(findFault(fine, fine.initialState(1))).toBeNull()
  })

  it('faults when share turns non-finite', () => {
    const broken: Core = { ...core, rival: { ...core.rival, share: () => Number.NaN } }
    expect(runOne(broken, PROFILES.active!, 1, { endTime: 60 }).fault).toMatch(/share is not finite/)
  })
})

describe('runOne non-finite state', () => {
  it('faults when the click value turns non-finite, instead of stopping early', () => {
    const r = runOne(withDerive(core, { clickValue: fromString('NaN') }), PROFILES.active!, 1, { endTime: 60 })
    expect(r.fault).toMatch(/not finite/)
    expect(r.stats.stoppedEarly).toBeNull()
  })

  it('throws when a purchase gain is not a number, instead of skipping the item', () => {
    const poisoned: Core = {
      ...core,
      derive: (state, ctx) => {
        const d = core.derive(state, ctx)
        const nan = fromString('NaN')
        return state.owned['bun-tray'] === 1 ? { ...d, incomePerSecond: nan, incomeBeforeEvents: nan } : d
      },
    }
    expect(() => runOne(poisoned, PROFILES.idle!, 1, { endTime: 600 })).toThrow(/gain/)
  })
})

describe('runOne below clock resolution', () => {
  const tiny = (base: Core) => createCore(applyOverrides(base.config, { HARNESS_MAX_JUMP: 1e-12 }))

  it('records the stop when a capped jump cannot move the clock, mid-run', () => {
    const r = runOne(farBoundary(tiny(core), 1e6), PROFILES.active!, 1, { endTime: 1e6 + 10 })
    expect(r.fault).toBeNull()
    expect(r.stats.stoppedEarly).toBe('jump below clock resolution')
    expect(r.stats.endTime).toBe(1e6 + 10)
  })

  it('still reaches endTime in the closing loop', () => {
    const dear = createCore(
      applyOverrides(tiny(core).config, {
        START_CASH: 0,
        GRILL_MASTER_BASE_COST: 1e300,
        'items.0.baseCost': 1e300,
        'items.1.baseCost': 1e300,
        'items.2.baseCost': 1e300,
        'items.3.baseCost': 1e300,
      }),
    )
    const r = runOne(farBoundary(dear, 1e6), PROFILES.idle!, 1, { endTime: 1e6 + 10 })
    // The first reason stays; the closing loop must still reach endTime despite the tiny cap.
    expect(r.stats.stoppedEarly).toMatch(/income is zero/)
    expect(r.stats.endTime).toBe(1e6 + 10)
  })

  it('checks for faults after the final advance', () => {
    const base = farBoundary(tiny(core), 1e6)
    const poisoned: Core = { ...base, step: (state, dt, rng) => ({ ...base.step(state, dt, rng), clicks: Number.NaN }) }
    expect(runOne(poisoned, PROFILES.active!, 1, { endTime: 1e6 + 10 }).fault).toMatch(/clicks/)
  })
})

describe('runOne refused clicks', () => {
  it('counts click applies the core refused', () => {
    const refusing: Core = {
      ...core,
      apply: (state, action, rng) => (action.type === 'clickBatch' ? state : core.apply(state, action, rng)),
    }
    const r = runOne(refusing, PROFILES.active!, 1, { endTime: 30 })
    expect(r.stats.refusedClicks).toBeGreaterThan(0)
    expect(runOne(core, PROFILES.active!, 1, { endTime: 30 }).stats.refusedClicks).toBe(0)
  })
})

describe('runOne facts for the targets (Story 3.2)', () => {
  it('records the income-curve stage at the end and counts the Epic 2 formulas it plays', () => {
    const r = runOne(core, PROFILES.active!, 1, { endTime: 600 })
    // The shipped rival may be beaten inside 600 s; location stages are asserted below.
    expect(r.stages.map((s) => s.kind).filter((k) => k !== 'location')).toEqual(['firstPurchase', 'incomeCurve'])
    expect(r.stages.at(-1)!.reachedAtSec).toBe(600)
    expect(r.finished).toBe(true)
    expect(r.incomeFinite).toBe(true)
    expect(r.incomeNonDecreasing).toBe(true)
    expect(r.stats.formulas.items!.count).toBeGreaterThan(0)
    expect(r.stats.formulas.grillMaster!.count).toBeGreaterThan(0)
    expect(r.stats.formulas.milestones!.count).toBeGreaterThan(0)
  })

  it('stops at --max-sim-days and reports the run unfinished, with no income-curve stage', () => {
    const r = runOne(core, PROFILES.idle!, 1, { endTime: 3600, maxSimSeconds: 100 })
    expect(r.finished).toBe(false)
    expect(r.stats.endTime).toBeLessThanOrEqual(100)
    expect(r.stages.map((s) => s.kind)).toEqual(['firstPurchase'])
  })

  it('notices income that falls', () => {
    const falling: Core = {
      ...core,
      derive: (state, ctx) => {
        const d = core.derive(state, ctx)
        const low = fromString('1e-30')
        return state.time > 50 ? { ...d, incomePerSecond: low, incomeBeforeEvents: low } : d
      },
    }
    expect(runOne(falling, PROFILES.idle!, 1, { endTime: 200 }).incomeNonDecreasing).toBe(false)
  })

  it('does not carry on with income that is not finite', () => {
    const blown: Core = {
      ...core,
      derive: (state, ctx) => {
        const d = core.derive(state, ctx)
        return state.time > 50 ? { ...d, incomePerSecond: fromString('NaN') } : d
      },
    }
    // A non-finite income cannot be sampled (encodeBig refuses it), so the run throws and the CLI exits 3.
    expect(() => runOne(blown, PROFILES.idle!, 1, { endTime: 200 })).toThrow(/not finite/)
  })

  it('takes a replacement policy, and a policy that never buys leaves no first purchase', () => {
    const r = runOne(core, PROFILES.idle!, 1, { endTime: 100, policy: () => null })
    expect(r.stages).toEqual([
      { kind: 'incomeCurve', id: 'income-curve', reachedAtSec: 100, durationSec: 100, ratioToPrevious: null },
    ])
    expect(r.stats.stoppedEarly).toMatch(/no eligible/)
  })

  it('bounds the closing loop by decisions too', () => {
    const slow = farBoundary(createCore(applyOverrides(core.config, { HARNESS_MAX_JUMP: 1e-6, START_CASH: 0 })), 0)
    const r = runOne(slow, PROFILES.idle!, 1, { endTime: 50, maxDecisions: 200, policy: () => null })
    expect(r.fault).toMatch(/decision limit/)
  })
})

// A gentle rival so several locations fall inside a short run, whatever the shipped placeholders are.
const gentle = createCore(
  applyOverrides(core.config, {
    RIVAL_REGION_BASE: 2,
    RIVAL_LOCATION_STEP: 2,
    RIVAL_LIMIT_RATIO: 5,
    RIVAL_GROWTH: 0.001,
  }),
)
const locationsOf = (r: ReturnType<typeof runOne>) => r.stages.filter((s) => s.kind === 'location')

describe('runOne locations (Story 4.2)', () => {
  it('records a location stage at each win, with the time since arriving', () => {
    const r = runOne(gentle, PROFILES.active!, 1, { endTime: 1500 })
    const stages = locationsOf(r)
    expect(r.fault).toBeNull()
    expect(stages.length).toBeGreaterThanOrEqual(2)
    expect(stages.map((s) => s.id)).toEqual(['1.1', '1.2', '1.3', '1.4'].slice(0, stages.length))
    expect(stages[0]!.durationSec).toBe(stages[0]!.reachedAtSec)
    expect(stages[0]!.reachedAtSec).toBeGreaterThan(0)
    for (const s of stages) expect(s.ratioToPrevious).toBeNull()
  })

  it('presses Move on at the win when the profile has no delay, so the next arrival is the win time', () => {
    const [a, b] = locationsOf(runOne(gentle, PROFILES.active!, 1, { endTime: 1500 }))
    expect(b!.reachedAtSec - b!.durationSec).toBeCloseTo(a!.reachedAtSec, 6)
  })

  it('waits moveOnDelaySeconds after the win before it moves on', () => {
    const slow = { ...PROFILES.active!, name: 'slow', moveOnDelaySeconds: 100 }
    const [a, b] = locationsOf(runOne(gentle, slow, 1, { endTime: 1500 }))
    expect(b!.reachedAtSec - b!.durationSec).toBeCloseTo(a!.reachedAtSec + 100, 6)
  })

  it('starts the next location against a fresh rival: share falls once the bot moves on', () => {
    const r = runOne(gentle, PROFILES.active!, 1, { endTime: 1500 })
    const [a] = locationsOf(r)
    const before = r.samples.filter((s) => s.t <= a!.reachedAtSec).at(-1)!
    const after = r.samples.find((s) => s.t > a!.reachedAtSec)!
    expect(before.share).toBeGreaterThan(0.5)
    expect(after.share).toBeLessThan(before.share)
  })

  it('keeps counting clicks across Move on (a counter, not location state)', () => {
    const r = runOne(gentle, PROFILES.active!, 1, { endTime: 1500 })
    expect(locationsOf(r).length).toBeGreaterThanOrEqual(2)
    // 8 per second over a 1,500 s run, so a counter that reset at Move on would fall far short.
    expect(r.stats.clicks).toBeGreaterThan(8 * 1000)
  })

  it('judges the income curve per location: the drop at Move on is not a decrease (D25)', () => {
    const r = runOne(gentle, PROFILES.idle!, 1, { endTime: 4000 })
    expect(locationsOf(r).length).toBeGreaterThanOrEqual(2)
    expect(r.incomeNonDecreasing).toBe(true)
  })

  it('still notices income that falls within a location', () => {
    const falling: Core = {
      ...gentle,
      derive: (state, ctx) => {
        const d = gentle.derive(state, ctx)
        const low = fromString('1e-30')
        return state.time > 50 ? { ...d, incomePerSecond: low, incomeBeforeEvents: low } : d
      },
    }
    expect(runOne(falling, PROFILES.idle!, 1, { endTime: 200 }).incomeNonDecreasing).toBe(false)
  })

  it('stays in the final location of the region and finishes the run', () => {
    const two = createCore({
      ...gentle.config,
      regions: gentle.config.regions.map((r, i) => (i === 0 ? { ...r, locations: r.locations.slice(0, 2) } : r)),
    })
    const r = runOne(two, PROFILES.active!, 1, { endTime: 1500 })
    expect(r.fault).toBeNull()
    expect(r.finished).toBe(true)
    expect(locationsOf(r)).toHaveLength(2)
    expect(r.stages.filter((s) => s.kind === 'region')).toHaveLength(1)
  })
})

describe('runOne region', () => {
  const regionOf = (r: ReturnType<typeof runOne>) => r.stages.filter((s) => s.kind === 'region')
  const shortHorizon = createCore(applyOverrides(gentle.config, { INCOME_CURVE_HORIZON_S: 100 }))

  it('runs until the region is complete when no window is given, and records one region stage', () => {
    const r = runOne(shortHorizon, PROFILES.active!, 1)
    const [region] = regionOf(r)
    expect(r.fault).toBeNull()
    expect(r.finished).toBe(true)
    expect(regionOf(r)).toHaveLength(1)
    expect(locationsOf(r)).toHaveLength(4)
    expect(region!.id).toBe('1')
    expect(region!.reachedAtSec).toBe(locationsOf(r).at(-1)!.reachedAtSec)
    expect(region!.durationSec).toBe(region!.reachedAtSec)
    expect(region!.reachedAtSec).toBeGreaterThan(100)
    expect(r.stats.endTime).toBeCloseTo(region!.reachedAtSec, 6)
  })

  it('records the final location as conquered at the win, and never moves on from it', () => {
    const r = runOne(shortHorizon, PROFILES.active!, 1)
    expect(r.stats.conquered.map((c) => c.location)).toEqual([0, 1, 2, 3])
    expect(r.stats.conquered.at(-1)!.secondsHeld).toBe(0)
  })

  it('runs on to the income-curve horizon when the region completes sooner', () => {
    const r = runOne(gentle, PROFILES.active!, 1)
    expect(regionOf(r)[0]!.reachedAtSec).toBeLessThan(gentle.config.balance.INCOME_CURVE_HORIZON_S)
    expect(r.stats.endTime).toBe(gentle.config.balance.INCOME_CURVE_HORIZON_S)
    expect(r.finished).toBe(true)
    expect(r.stages.some((s) => s.kind === 'incomeCurve')).toBe(true)
  })

  it('holds the Phase 1 win for the whole explicit window while the core can tier up', () => {
    const endTime = 2000
    const r = runOne(gentle, PROFILES.active!, 1, { endTime })
    expect(r.fault).toBeNull()
    expect(r.finished).toBe(true)
    expect(r.stats.endTime).toBe(endTime)
    expect(locationsOf(r).map((stage) => stage.id)).toEqual(['1.1', '1.2', '1.3', '1.4'])
    expect(regionOf(r)).toEqual([
      expect.objectContaining({ id: '1', reachedAtSec: locationsOf(r).at(-1)!.reachedAtSec }),
    ])
    expect(r.finalState).toMatchObject({ region: 0, location: 3, endOfSlice: false })
    expect(gentle.applyResult(r.finalState, { type: 'moveOn' }).state).toMatchObject({ region: 1, location: 0 })
  })

  it('finishes the shipped Phase 1 run at the later of the Fête win or the income horizon', () => {
    const r = runOne(core, PROFILES.active!, 1, { phase: PHASE_1 })
    expect(r.finished).toBe(true)
    expect(r.fault).toBeNull()
    const finalLocation = locationsOf(r).at(-1)!
    expect(finalLocation.id).toBe('1.4')
    expect(regionOf(r)).toEqual([expect.objectContaining({ id: '1', reachedAtSec: finalLocation.reachedAtSec })])
    expect(r.finalState.win).not.toBeNull()
    expect(r.stats.endTime).toBe(Math.max(r.finalState.win!.heldSince, core.config.balance.INCOME_CURVE_HORIZON_S))
    expect(r.finalState).toMatchObject({ region: 0, location: 3, endOfSlice: false })
  })

  it('does not finish, and has no region stage, when the cap comes first', () => {
    const r = runOne(shortHorizon, PROFILES.active!, 1, { maxSimSeconds: 300 })
    expect(r.finished).toBe(false)
    expect(r.stats.endTime).toBeLessThanOrEqual(300)
    expect(regionOf(r)).toEqual([])
  })

  it('does not finish when the region is complete but the cap ends the run before the horizon', () => {
    const r = runOne(gentle, PROFILES.active!, 1, { maxSimSeconds: 1000 })
    expect(regionOf(r)).toHaveLength(1)
    expect(r.finished).toBe(false)
  })

  it('has a cap of its own, so a run that can never complete cannot run for ever', () => {
    const r = runOne(gentle, PROFILES.idle!, 1, { policy: () => null })
    expect(r.finished).toBe(false)
    expect(r.stats.stoppedEarly).not.toBeNull()
    expect(r.stats.endTime).toBe(14 * 86_400)
    // Fourteen days in 5 s hops, with events: a few seconds on a fast machine.
  }, 60_000)

  it('lets an explicit endTime past 14 days stand when no cap is given', () => {
    const endTime = 15 * 86_400
    const r = runOne(gentle, PROFILES.idle!, 1, { policy: () => null, endTime })
    expect(r.stats.endTime).toBe(endTime)
  }, 60_000)

  it('still caps an explicit endTime when maxSimSeconds is given', () => {
    const r = runOne(gentle, PROFILES.idle!, 1, { policy: () => null, endTime: 5000, maxSimSeconds: 1000 })
    expect(r.stats.endTime).toBe(1000)
    expect(r.finished).toBe(false)
  })

  it('buys whatever buy accepts: it takes every item of the region and nothing of another', () => {
    const r = runOne(core, PROFILES.active!, 1)
    const regionItems = new Set([...core.config.regions[0]!.itemIds, 'grill-master', 'dividend'])
    expect(Object.keys(r.stats.purchases).length).toBeGreaterThan(1)
    for (const id of Object.keys(r.stats.purchases)) expect(regionItems.has(id), id).toBe(true)
  })
})

describe('runOne Phase 2 stop', () => {
  const phase = PHASES.get(2)!
  const horizon = 30_000
  const overridden = createCore(
    applyOverrides(gentle.config, { dimensionUnlockRegion: 2, INCOME_CURVE_HORIZON_S: horizon }),
  )
  const wins = ['1.1', '1.2', '1.3', '1.4', '2.1', '2.2', '2.3', '2.4']

  it('tiers up after region 1 and stops on the unlock win before the income-curve floor', () => {
    const r = runOne(overridden, PROFILES.active!, 1, { phase, maxSimSeconds: horizon })
    const locations = locationsOf(r)
    expect(r.fault).toBeNull()
    expect(locations.map((s) => s.id)).toEqual(wins)
    expect(r.finished).toBe(true)
    expect(r.finalState).toMatchObject({ region: 1, location: 3, endOfSlice: true })
    expect(r.stats.endTime).toBe(locations.at(-1)!.reachedAtSec)
    expect(r.stats.endTime).toBeLessThan(horizon)
  })

  it('keeps an explicit Phase 2 window after the unlock win', () => {
    const endTime = 6000
    const r = runOne(overridden, PROFILES.active!, 1, { phase, endTime })
    const locations = locationsOf(r)
    expect(r.fault).toBeNull()
    expect(locations.map((s) => s.id)).toEqual(wins)
    expect(r.finished).toBe(true)
    expect(locations.at(-1)!.reachedAtSec).toBeLessThan(endTime)
    expect(r.stats.endTime).toBe(endTime)
  })
})

describe('runOne dominance', () => {
  // The locations the bot left; the region's last is conquered at its win and never left.
  const last = gentle.config.regions[0]!.locations.length - 1
  const conqueredOf = (r: ReturnType<typeof runOne>) => r.stats.conquered.filter((c) => c.location < last)
  const cap = gentle.config.balance.DOMINANCE_TIME_CAP

  it('records a conquered location for each one left, with no hold when the bot leaves at the win', () => {
    const r = runOne(gentle, PROFILES.active!, 1, { endTime: 500 })
    // Leaving at the win, so each location won is left; the run ends before the region does.
    expect(r.stages.some((s) => s.kind === 'region')).toBe(false)
    expect(locationsOf(r).length).toBeGreaterThanOrEqual(2)
    expect(conqueredOf(r)).toHaveLength(locationsOf(r).length)
    expect(conqueredOf(r).map((c) => c.location)).toEqual([0, 1, 2].slice(0, locationsOf(r).length))
    for (const c of conqueredOf(r)) {
      expect(c.secondsHeld).toBe(0)
      expect(c.dominance).toBeGreaterThanOrEqual(0)
      expect(c.startDividendPct).toBeGreaterThanOrEqual(gentle.config.balance.DIVIDEND_MIN)
    }
  })

  it('has the held profile wait DOMINANCE_TIME_CAP at each win, and score more dominance for it', () => {
    const quick = runOne(gentle, PROFILES.active!, 1, { endTime: 4000 })
    const held = runOne(gentle, PROFILES.activeHeld!, 1, { endTime: 4000 })
    expect(held.fault).toBeNull()
    expect(conqueredOf(held).length).toBeGreaterThanOrEqual(1)
    for (const c of conqueredOf(held)) expect(c.secondsHeld).toBeCloseTo(cap, 6)
    expect(conqueredOf(held)[0]!.dominance).toBeGreaterThan(conqueredOf(quick)[0]!.dominance)
    // Holding keeps the bot buying, so it can only raise the peak.
    expect(conqueredOf(held)[0]!.peakShare).toBeGreaterThanOrEqual(conqueredOf(quick)[0]!.peakShare)
  })

  it('passes every target for both ends of the delay on the shipped config, holding the cap at each win', () => {
    const quick = runOne(core, PROFILES.active!, 1)
    for (const profile of [PROFILES.active!, PROFILES.activeHeld!]) {
      // The held run is judged on its move-on ratio, so it brings its pair, as the CLI gives it.
      const result = profile.pairedWith === undefined ? quick : withMoveOn(runOne(core, profile, 1), quick)
      const r = buildReport({
        core,
        profile,
        seed: 1,
        phase: 1,
        result,
        gameVersion: '0.0.0',
        nodeVersion: process.version,
        phaseExit: false,
        maxSimDays: 14,
      })
      expect(r.verdict, profile.name).toBe('pass')
      expect(r.failures, profile.name).toEqual([])
      if (profile.pairedWith !== undefined) expect(r.targets.find((t) => t.id === 'move-on-delay')!.status).toBe('pass')
      expect(r.stats.conquered.length, profile.name).toBeGreaterThanOrEqual(1)
      const held = profile === PROFILES.activeHeld ? core.config.balance.DOMINANCE_TIME_CAP : 0
      const left = r.stats.conquered.filter((c) => c.location < core.config.regions[0]!.locations.length - 1)
      expect(left.length, profile.name).toBe(3)
      // A Move on lands in the step after the win, so a bot that waits nothing still holds for up to the finest step (an
      // event slice); the held bot waits the cap. Before the post-Epic-9 balance fix seed 1 held exactly 0 (to 5e-7).
      for (const c of left) {
        if (held === 0) {
          expect(c.secondsHeld, profile.name).toBeGreaterThanOrEqual(0)
          expect(c.secondsHeld, profile.name).toBeLessThanOrEqual(EVENT_SLICE_SECONDS)
        } else expect(c.secondsHeld, profile.name).toBeCloseTo(held, 6)
      }
    }
  })

  // Story 5.2: the dividend stage is the dividend share over locations 2 and 3 of region 1 (D21).
  it('records one dividend stage per region with a share inside 0 to 1, from the second location to the last', () => {
    for (const profile of [PROFILES.idle!, PROFILES.active!, PROFILES.activeHeld!]) {
      const r = runOne(core, profile, 1)
      const stages = r.stages.filter((s) => s.kind === 'dividend')
      expect(stages, profile.name).toHaveLength(1)
      const [stage] = stages
      const wins = r.stages.filter((s) => s.kind === 'location')
      expect(stage!.value!, profile.name).toBeGreaterThan(0)
      expect(stage!.value!, profile.name).toBeLessThan(1)
      // From arrival at location 2 (the first win's Move on) to the Move on after location 3's win.
      expect(stage!.reachedAtSec, profile.name).toBeGreaterThanOrEqual(wins[2]!.reachedAtSec)
      // A hair of slack: the difference of two sums of seconds can land an ulp under the win time it equals.
      expect(stage!.reachedAtSec - stage!.durationSec, profile.name).toBeGreaterThanOrEqual(
        wins[0]!.reachedAtSec - 1e-9,
      )
      // Equal only when the last location is won on arrival (Float in the Till): the Move on and the win share an instant.
      if (wins[3]!.durationSec === 0)
        expect(stage!.reachedAtSec, profile.name).toBeLessThanOrEqual(wins[3]!.reachedAtSec)
      else expect(stage!.reachedAtSec, profile.name).toBeLessThan(wins[3]!.reachedAtSec)
    }
  })

  it('records a location stage for every location, even when a counter click wins it and Move on follows between steps', () => {
    const r = runOne(core, PROFILES.active!, 1)
    expect(r.stages.filter((s) => s.kind === 'location').map((s) => s.id)).toEqual(['1.1', '1.2', '1.3', '1.4'])
  })

  it('reads the held delay from DOMINANCE_TIME_CAP, so an override moves it', () => {
    const short = createCore(applyOverrides(gentle.config, { DOMINANCE_TIME_CAP: 40 }))
    const r = runOne(short, PROFILES.activeHeld!, 1, { endTime: 3000 })
    expect(conqueredOf(r).length).toBeGreaterThanOrEqual(1)
    for (const c of conqueredOf(r)) expect(c.secondsHeld).toBeCloseTo(40, 6)
  })

  it('records nothing before any location is left', () => {
    const r = runOne(gentle, PROFILES.idle!, 1, { endTime: 5 })
    expect(conqueredOf(r)).toEqual([])
  })

  it('does not press Move on when the delay ends exactly at the end of the run', () => {
    const waits = { ...PROFILES.active!, moveOnDelaySeconds: 100 }
    const probe = runOne(gentle, waits, 1, { endTime: 4000 })
    const won = probe.stages.find((s) => s.kind === 'location')!.reachedAtSec
    // The last sample and the report must read the won location, not the one Move on resets.
    const exact = runOne(gentle, waits, 1, { endTime: won + 100 })
    expect(exact.stats.endTime).toBe(won + 100)
    expect(exact.stats.conquered).toEqual([])
    const after = runOne(gentle, waits, 1, { endTime: won + 101 })
    expect(conqueredOf(after).map((c) => c.location)).toEqual([0])
  })
})

describe('runOne with rival events', () => {
  const eventful = (set: Record<string, number> = {}) => createCore(applyOverrides(core.config, set))
  const startedOf = (r: ReturnType<typeof runOne>) => r.stats.events.started

  it('plays with the game open, so events start, and counts them by type', () => {
    const r = runOne(core, PROFILES.idle!, 1, { endTime: 3000 })
    expect(startedOf(r)).toBeGreaterThan(3)
    expect(Object.values(r.stats.events.byId).reduce((a, b) => a + b, 0)).toBe(startedOf(r))
    expect(Object.keys(r.stats.events.byId).every((id) => core.config.events.some((e) => e.id === id))).toBe(true)
  })

  it('counters events through the real click bucket when the profile clicks, and never when it does not', () => {
    const idle = runOne(core, PROFILES.idle!, 1, { endTime: 3000 })
    expect(idle.stats.events.countered).toBe(0)
    const active = runOne(core, PROFILES.active!, 1, { endTime: 3000 })
    expect(startedOf(active)).toBeGreaterThan(3)
    expect(active.stats.events.countered).toBeGreaterThan(0)
    expect(active.stats.events.countered).toBeLessThanOrEqual(startedOf(active))
    expect(active.fault).toBeNull()
  })

  it('measures seconds from an event start to its counter, per type, for the events clicks ended', () => {
    const idle = runOne(core, PROFILES.idle!, 1, { endTime: 3000 }).stats.events.counterSeconds
    expect(idle).toEqual({ mean: null, max: null, byId: {} })

    const { events } = runOne(core, PROFILES.active!, 1, { endTime: 3000 }).stats
    const { counterSeconds } = events
    const typed = Object.entries(counterSeconds.byId)
    expect(typed.length).toBeGreaterThan(0)
    expect(typed.reduce((n, [, t]) => n + t.count, 0)).toBe(events.countered)
    for (const [id, t] of typed) {
      const def = core.config.events.find((e) => e.id === id)!
      expect(t.count).toBeGreaterThan(0)
      expect(t.mean).toBeGreaterThan(0)
      expect(t.mean).toBeLessThanOrEqual(t.max)
      // A counter ends the event early, so it cannot take longer than the event lasts.
      expect(t.max).toBeLessThanOrEqual(def.durationSeconds)
    }
    expect(counterSeconds.max).toBe(Math.max(...typed.map(([, t]) => t.max)))
    const total = typed.reduce((n, [, t]) => n + t.mean * t.count, 0)
    expect(counterSeconds.mean).toBeCloseTo(total / events.countered, 9)
  })

  // The 2026-12-18 test that a clicking player takes at least half of each event's duration to counter it
  // is retired by owner decision 2026-12-21: it was a proxy for larger counterFactors and the cost band
  // replaces it. The seconds-to-counter figures stay in the report (the test above reads them).

  it('steps finely while an event runs and stops at an event start, so counter seconds are not hop-sized', () => {
    let tooLong = 0
    let crossing = 0
    let fine = 0
    const watching: Core = {
      ...core,
      step: (state, dt, rng) => {
        if (dt > 0 && state.activeEvent !== null) {
          fine++
          if (dt > EVENT_SLICE_SECONDS + 1e-9) tooLong++
        }
        const start = state.boundaries.find((b) => b.kind === 'eventStart')
        if (dt > 0 && start !== undefined && start.at > state.time + 1e-9 && state.time + dt > start.at + 1e-9)
          crossing++
        return core.step(state, dt, rng)
      },
    }
    const r = runOne(watching, PROFILES.active!, 1, { endTime: 3000 })
    expect(r.stats.events.countered).toBeGreaterThan(0)
    expect(fine).toBeGreaterThan(0)
    expect(tooLong).toBe(0)
    expect(crossing).toBe(0)
  })

  it('does not slice for a profile that never clicks: there is nothing to count', () => {
    let longest = 0
    const watching: Core = {
      ...core,
      step: (state, dt, rng) => {
        if (state.activeEvent !== null) longest = Math.max(longest, dt)
        return core.step(state, dt, rng)
      },
    }
    runOne(watching, PROFILES.idle!, 1, { endTime: 1500 })
    expect(longest).toBeGreaterThan(EVENT_SLICE_SECONDS)
  })

  it('gives each seed its own events, and the same seed the same run', () => {
    const run = (seed: number) => JSON.stringify(runOne(core, PROFILES.idle!, seed, { endTime: 3000 }).stats.events)
    expect(run(2)).toBe(run(2))
    expect(new Set([1, 2, 3, 4, 5].map(run)).size).toBe(5)
  })

  it('reads income before timed effects: an event cutting income is not a decrease (D25)', () => {
    let cut = 0
    const watching: Core = {
      ...core,
      derive: (state, ctx) => {
        const d = core.derive(state, ctx)
        if (
          state.activeEvent !== null &&
          state.activeEvent.target === 'yours' &&
          gt(d.incomeBeforeEvents, d.incomePerSecond)
        )
          cut++
        return d
      },
    }
    const r = runOne(watching, PROFILES.idle!, 1, { endTime: 3000 })
    expect(cut).toBeGreaterThan(0)
    expect(r.incomeNonDecreasing).toBe(true)
    expect(r.fault).toBeNull()
  })

  it('meets every apply with no carried time, as dispatch does (the step loop and the per-action settle both guard it)', () => {
    // One boundary per step call and events every fraction of a second leave pending time after nearly every step.
    const crowded = eventful({
      MAX_BOUNDARIES_PER_STEP: 1,
      EVENT_INTERVAL: 0.2,
      'events.0.durationSeconds': 0.01,
      'events.1.durationSeconds': 0.01,
      'events.2.durationSeconds': 0.01,
    })
    let carried = 0
    let appliedWhileCarried = 0
    const spying: Core = {
      ...crowded,
      step: (state, dt, rng) => {
        const next = crowded.step(state, dt, rng)
        if (next.pending > 0) carried++
        return next
      },
      apply: (state, action, rng) => {
        if (state.pending > 0) appliedWhileCarried++
        return crowded.apply(state, action, rng)
      },
      applyResult: (state, action, rng) => {
        if (state.pending > 0) appliedWhileCarried++
        return crowded.applyResult(state, action, rng)
      },
    }
    const r = runOne(spying, PROFILES.active!, 1, { endTime: 120 })
    expect(r.fault).toBeNull()
    expect(carried).toBeGreaterThan(0)
    expect(appliedWhileCarried).toBe(0)
  })

  it('meets Move on with no carried time too (the per-action settle is defence in depth; advance already clears it)', () => {
    const crowded = createCore(
      applyOverrides(gentle.config, {
        MAX_BOUNDARIES_PER_STEP: 1,
        EVENT_INTERVAL: 0.2,
        'events.0.durationSeconds': 0.01,
        'events.1.durationSeconds': 0.01,
        'events.2.durationSeconds': 0.01,
      }),
    )
    let moves = 0
    let movedWhileCarried = 0
    const spying: Core = {
      ...crowded,
      applyResult: (state, action) => {
        if (action.type === 'moveOn') {
          moves++
          if (state.pending > 0) movedWhileCarried++
        }
        return crowded.applyResult(state, action)
      },
    }
    const r = runOne(spying, PROFILES.active!, 1, { endTime: 900 })
    expect(r.fault).toBeNull()
    expect(moves).toBeGreaterThan(0)
    expect(movedWhileCarried).toBe(0)
  })

  it('throws when carried time does not clear, rather than looping', () => {
    const stuck: Core = { ...core, step: (state, dt, rng) => ({ ...core.step(state, dt, rng), pending: 1 }) }
    expect(() => runOne(stuck, PROFILES.idle!, 1, { endTime: 100 })).toThrow(/pending time did not clear/)
  })

  it('throws in the closing loop when the core stops advancing time', () => {
    const frozen: Core = { ...core, step: (state) => state }
    expect(() => runOne(frozen, PROFILES.idle!, 1, { endTime: 100, policy: () => null })).toThrow(/did not advance/)
  })
})
