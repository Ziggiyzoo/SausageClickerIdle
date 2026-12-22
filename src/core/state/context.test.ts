// Epic 2 retro F3 and Story 6.5: one entitlement context reaches every derive call the core makes, so the win check,
// a purchase's price, a rival event's duration and an offline credit cannot disagree with what the UI shows.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { fromNumber, sub, toNumber } from '../big/index.ts'
import { tinyConfig } from '../config/fixture.ts'
import { createCore } from '../index.ts'
import type { GameState } from '../index.ts'
import { createEvents } from '../rival/events.ts'
import { createSettle } from '../offline/settle.ts'
import { restoreRng } from '../rng/index.ts'
import { createApply } from './apply.ts'
import { EMPTY_ENTITLEMENTS } from './context.ts'
import type { Action } from './apply.ts'
import { createDerive } from './derive.ts'
import { deepFreeze } from './freeze.ts'
import { createMoveOn } from './moveon.ts'
import { initialState } from './state.ts'
import { createStep } from './step.ts'
import type { Conquered, Derived, DeriveContext } from './types.ts'

const base = tinyConfig()
// Three locations, so there is a location to move on to and a conquered one to pay a dividend.
const config = {
  ...base,
  regions: [
    {
      ...base.regions[0]!,
      locations: ['a', 'b', 'c'].map((id) => ({
        id,
        name: id,
        rivalName: `Batterside ${id}`,
        rivalGrowthScale: 1,
      })),
    },
  ],
}
const live = new Set(['sku-test'])

const spied = () => {
  const real = createDerive(config)
  const seen: ReadonlySet<string>[] = []
  const derive = (state: GameState, ctx: DeriveContext): Derived => {
    seen.push(ctx.entitlements)
    return real(state, ctx)
  }
  return { derive, seen }
}
const context = (): DeriveContext => ({ entitlements: live })
const noConquest = (): Conquered => ({
  region: 0,
  location: 0,
  peakShare: 0.96,
  secondsHeld: 0,
  dominance: 0,
  startDividendPct: 0.02,
  dominanceBonus: 0,
})
const rich = (patch: Partial<GameState> = {}): GameState =>
  deepFreeze({ ...initialState(config, 3), cash: fromNumber(1e9), owned: { 'bun-tray': 30 }, ...patch })

describe('createCore takes the entitlement set once and exposes the context', () => {
  it('defaults to an empty set, and the same context object while the set is the same', () => {
    const core = createCore(config)
    expect(core.context().entitlements.size).toBe(0)
    expect(core.context()).toBe(core.context())
  })

  it('serves the supplier’s set, and a replaced set is a new context', () => {
    let set: ReadonlySet<string> = new Set(['a'])
    const core = createCore(config, {}, {}, () => set)
    const first = core.context()
    expect(first.entitlements).toBe(set)
    set = new Set(['a', 'b'])
    expect(core.context().entitlements).toBe(set)
    expect(core.context()).not.toBe(first)
  })

  it('refuses a supplier that does not return a Set', () => {
    const core = createCore(config, {}, {}, () => ['a'] as never)
    expect(() => core.context()).toThrow(/entitlements/)
  })
})

describe('the default entitlement set', () => {
  it('cannot be changed by a caller, so one shell cannot grant every other test an entitlement', () => {
    expect(() => (EMPTY_ENTITLEMENTS as Set<string>).add('sku-x')).toThrow(TypeError)
    expect(() => (EMPTY_ENTITLEMENTS as Set<string>).delete('sku-x')).toThrow(TypeError)
    expect(() => (EMPTY_ENTITLEMENTS as Set<string>).clear()).toThrow(TypeError)
    expect(EMPTY_ENTITLEMENTS.size).toBe(0)
    expect(createCore(config).context().entitlements.size).toBe(0)
  })

  it('is still a Set, which the context source requires of a supplier', () => {
    expect(EMPTY_ENTITLEMENTS).toBeInstanceOf(Set)
    expect(createCore(config, {}, {}, () => EMPTY_ENTITLEMENTS).context().entitlements).toBe(EMPTY_ENTITLEMENTS)
  })
})

describe('every derive call the core makes carries the live context', () => {
  const actions: readonly [string, Action, Partial<GameState>][] = [
    ['buy', { type: 'buy', item: 'bun-tray' }, {}],
    ['click', { type: 'click' }, {}],
    ['buyNightShift', { type: 'buyNightShift' }, {}],
    ['buyFranchise', { type: 'buyFranchise', id: 'franchise-handbook' }, { shares: fromNumber(1e9) }],
    ['buyDividend', { type: 'buyDividend', region: 0, location: 0 }, { location: 1, conquered: [noConquest()] }],
  ]

  it.each(actions)('apply %s derives with the context it was given', (_name, action, patch) => {
    const { derive, seen } = spied()
    const { applyResult } = createApply(
      config,
      derive,
      (state, ctx) => {
        seen.push(ctx.entitlements)
        return state
      },
      undefined,
      context,
    )
    const out = applyResult(rich(patch), action)
    expect(out.result).toBe('ok')
    expect(seen.length).toBeGreaterThan(0)
    for (const set of seen) expect(set).toBe(live)
  })

  it('Move on prices Float in the Till with the context', () => {
    const { derive, seen } = spied()
    const moveOn = createMoveOn(config, noConquest, derive, context)
    const state = rich({
      win: { heldSince: 1, peakShare: 0.96 },
      franchiseLevels: { 'float-in-the-till': 1 },
    })
    expect(moveOn(state).result).toBe('ok')
    expect(seen.length).toBe(1)
    expect(seen[0]).toBe(live)
  })

  it('step derives its segments, and its win check runs, with the context', () => {
    const { derive, seen } = spied()
    const events = createEvents(config, derive, context)
    const wins: ReadonlySet<string>[] = []
    const step = createStep(
      config,
      derive,
      { ...events.handlers, tick: (s) => s },
      (state, ctx) => {
        wins.push(ctx.entitlements)
        return state
      },
      events.prepare,
      context,
    )
    const open = deepFreeze({
      ...rich({ attention: true }),
      boundaries: [{ at: 5, kind: 'tick' }],
    })
    const stepped = step(open, 10, restoreRng(open.rng))
    expect(stepped.time).toBe(10)
    expect(seen.length).toBeGreaterThan(0)
    for (const set of seen) expect(set).toBe(live)
    expect(wins.length).toBeGreaterThan(0)
    for (const set of wins) expect(set).toBe(live)
  })

  it('a rival event start derives its duration and impact with the context', () => {
    const { derive, seen } = spied()
    const events = createEvents(config, derive, context)
    const base = rich({ attention: true })
    const rng = restoreRng(base.rng)
    const started = events.handlers.eventStart!(base, { at: 0, kind: 'eventStart' }, rng)
    expect(started.activeEvent).not.toBeNull()
    expect(seen).toEqual([live])
  })

  it('a settle derives and measures the rival share with the context', () => {
    const { derive, seen } = spied()
    const shares: ReadonlySet<string>[] = []
    const settle = createSettle(
      config,
      derive,
      {
        share: (_state, ctx) => {
          shares.push(ctx.entitlements)
          return 0.5
        },
      },
      context,
    )
    settle(rich(), 7200)
    expect(seen.length).toBeGreaterThan(0)
    for (const set of [...seen, ...shares]) expect(set).toBe(live)
    expect(shares.length).toBe(2)
  })
})

// The wiring in createCore: each path reads the supplier, so none keeps a context of its own.
describe('createCore hands the supplier to every path', () => {
  const won = (c: ReturnType<typeof createCore>): GameState =>
    deepFreeze({
      ...c.initialState(3),
      owned: { 'bun-tray': 30 },
      attention: true,
      win: { heldSince: 1, peakShare: 0.96 },
    })
  const reads = (run: (core: ReturnType<typeof createCore>) => void): number => {
    let calls = 0
    const core = createCore(config, {}, {}, () => {
      calls++
      return live
    })
    run(core)
    return calls
  }

  it.each([
    ['apply buy', (c: ReturnType<typeof createCore>) => c.apply(won(c), { type: 'buy', item: 'bun-tray' })],
    ['apply buyNightShift', (c: ReturnType<typeof createCore>) => c.apply(won(c), { type: 'buyNightShift' })],
    [
      'apply moveOn (Float in the Till)',
      (c: ReturnType<typeof createCore>) =>
        c.apply(deepFreeze({ ...won(c), franchiseLevels: { 'float-in-the-till': 1 } }), { type: 'moveOn' }),
    ],
    ['step', (c: ReturnType<typeof createCore>) => c.step(won(c), 5, restoreRng(won(c).rng))],
    ['checkWin', (c: ReturnType<typeof createCore>) => c.checkWin(won(c))],
    ['settleOffline', (c: ReturnType<typeof createCore>) => c.settleOffline(won(c), 7200)],
  ])('%s reads the supplier', (_name, run) => {
    expect(reads((c) => void run(c))).toBeGreaterThan(0)
  })

  // The event handler is the only difference between the two runs: with an event already running it returns before it
  // derives, so any extra read is the start's own.
  it('a rival event start reads the supplier itself', () => {
    const open = (c: ReturnType<typeof createCore>, running: boolean): GameState => {
      const s = c.apply(c.initialState(3), { type: 'setAttention', on: true })
      const event = {
        id: 'rain-shower',
        target: 'yours' as const,
        multiplier: 0.5,
        counterFactor: 0.3,
        counter: fromNumber(0),
        startedAt: 0,
        endsAt: 1e9,
      }
      return deepFreeze({ ...s, activeEvent: running ? event : null, boundaries: [{ at: 5, kind: 'eventStart' }] })
    }
    const starting = reads((c) => void c.step(open(c, false), 10, restoreRng(open(c, false).rng)))
    const running = reads((c) => void c.step(open(c, true), 10, restoreRng(open(c, true).rng)))
    expect(starting).toBeGreaterThan(running)
  })
})

describe('apply and derive agree on cost', () => {
  const core = createCore(config, {}, {}, () => live)
  const ctx = core.context()

  const paid = (before: GameState, action: Action): number => {
    const after = core.apply(before, action)
    expect(after).not.toBe(before)
    return toNumber(sub(before.cash, after.cash))
  }

  it('an item costs what derive says', () => {
    const state = rich()
    const price = core.derive(state, ctx).itemCosts['bun-tray']!
    expect(paid(state, { type: 'buy', item: 'bun-tray' })).toBeCloseTo(toNumber(price), 3)
  })

  it('Grill Master costs what derive says', () => {
    const state = rich({ grillMaster: 4 })
    const price = core.derive(state, ctx).itemCosts['grill-master']!
    expect(paid(state, { type: 'buy', item: 'grill-master' })).toBeCloseTo(toNumber(price), 3)
  })

  it('Night Shift costs what derive says', () => {
    const state = rich()
    expect(paid(state, { type: 'buyNightShift' })).toBeCloseTo(toNumber(core.derive(state, ctx).nightShift.cost), 3)
  })

  it('a dividend upgrade costs what derive says', () => {
    const state = rich({ location: 1, conquered: [noConquest()] })
    const line = core.derive(state, ctx).dividends[0]!
    expect(toNumber(line.upgradeCost)).toBeGreaterThan(0)
    expect(paid(state, { type: 'buyDividend', region: 0, location: 0 })).toBeCloseTo(toNumber(line.upgradeCost), 3)
  })

  it('a Franchise upgrade costs what derive says, in Shares', () => {
    const state = rich({ shares: fromNumber(1e9) })
    const line = core.derive(state, ctx).franchise.find((l) => l.id === 'franchise-handbook')!
    const after = core.apply(state, { type: 'buyFranchise', id: 'franchise-handbook' })
    expect(toNumber(sub(state.shares, after.shares))).toBeCloseTo(toNumber(line.cost), 2)
    expect(after.cash).toBe(state.cash)
  })
})

// The F3 trap was three private empty contexts that nothing kept in step. A new one would bring it back.
describe('no module builds a context of its own', () => {
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const path = join(dir, name)
      if (statSync(path).isDirectory()) return walk(path)
      return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : []
    })
  const sources = ['src/core', 'src/runtime', 'src/sim', 'src/app', 'src/ui', 'src/debug']
    .flatMap(walk)
    // Paths use the platform's separator, so normalize before comparing.
    .filter((path) => !/core\/state\/context\.ts$/.test(path.replaceAll('\\', '/')))

  it('no source under src/ that handles entitlements builds a Set of its own', () => {
    const offenders = sources.filter((path) => {
      const text = readFileSync(path, 'utf8')
      return /entitlements/i.test(text) && /new Set\b/.test(text)
    })
    expect(offenders).toEqual([])
  })
})
