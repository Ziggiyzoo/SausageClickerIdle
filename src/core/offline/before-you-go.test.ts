// Story 6.4: the before-you-go boost. The band is a test input here, as in Story 6.3.
import { describe, expect, it } from 'vitest'
import { ZERO, add, eq, fromNumber, gt, mul, toNumber } from '../big/index.ts'
import { tinyConfig } from '../config/fixture.ts'
import { createCore } from '../index.ts'
import type { GameState } from '../index.ts'
import { deepFreeze } from '../state/freeze.ts'
import { serializeState } from '../state/state.ts'

const config = tinyConfig()
const core = createCore(config)
const {
  BEFORE_YOU_GO_CAP_HOURS,
  BEFORE_YOU_GO_RATE,
  MINIGAME_COOLDOWN,
  MINIGAME_REWARD_CAP,
  OFFLINE_CAP_HOURS,
  OFFLINE_RATE,
  WELCOME_BACK_MIN_SECONDS,
} = config.balance

const playing = (patch: Partial<GameState> = {}): GameState => {
  const s = core.initialState(7)
  return deepFreeze({ ...s, time: 400, owned: { 'bun-tray': 50 }, revision: s.revision + 1, ...patch })
}
const boost = (state: GameState, band: unknown) =>
  core.applyResult(state, { type: 'claimBeforeYouGo', band: band as never })
const claimX2 = (state: GameState, band: unknown) =>
  core.applyResult(state, { type: 'claimWelcomeBack', band: band as never })
const boosted = (band = 'perfect', patch: Partial<GameState> = {}): GameState => boost(playing(patch), band).state
const HOUR = 3600

describe('the config keys (AC 1)', () => {
  it('ships the cap increase and the rate increase at the GDD placeholders', () => {
    expect(BEFORE_YOU_GO_CAP_HOURS).toBe(4)
    expect(BEFORE_YOU_GO_RATE).toBe(0.25)
  })

  it.each(['BEFORE_YOU_GO_CAP_HOURS', 'BEFORE_YOU_GO_RATE'])('rejects a negative or missing %s', (key) => {
    const bad = (value: unknown) => () => createCore({ ...config, balance: { ...config.balance, [key]: value } })
    expect(bad(-1)).toThrow()
    expect(bad(undefined)).toThrow()
    expect(bad(Number.NaN)).toThrow()
  })
})

describe('apply claimBeforeYouGo (AC 2)', () => {
  it('stores the boost, starts the shared cooldown and bumps the revision', () => {
    const before = playing()
    const { state, result } = boost(before, 'good')
    expect(result).toBe('ok')
    expect(state.beforeYouGo).toEqual({ band: 'good', fraction: 0.8 })
    expect(state.minigameReadyAt).toBe(before.time + MINIGAME_COOLDOWN)
    expect(state.revision).toBe(before.revision + 1)
  })

  it('starts with no boost', () => {
    expect(core.initialState(1).beforeYouGo).toBeNull()
  })

  it.each([
    ['bad', 0.4],
    ['ok', 0.6],
    ['good', 0.8],
    ['perfect', 1],
  ])('raises the cap and the rate by CAP * the %s fraction %s (D18)', (band, fraction) => {
    const d = core.derive(boosted(band), { entitlements: new Set() })
    const strength = MINIGAME_REWARD_CAP * fraction
    expect(d.offlineCapSeconds).toBeCloseTo((OFFLINE_CAP_HOURS + BEFORE_YOU_GO_CAP_HOURS * strength) * HOUR, 6)
    expect(d.offlineRate).toBeCloseTo(OFFLINE_RATE + BEFORE_YOU_GO_RATE * strength, 12)
  })

  it('leaves the base cap and rate with no boost', () => {
    const d = core.derive(playing(), { entitlements: new Set() })
    expect(d.offlineCapSeconds).toBe(OFFLINE_CAP_HOURS * HOUR)
    expect(d.offlineRate).toBe(OFFLINE_RATE)
  })

  it('pays the lowest band always: bad still raises the cap and the rate', () => {
    const base = core.derive(playing(), { entitlements: new Set() })
    const d = core.derive(boosted('bad'), { entitlements: new Set() })
    expect(d.offlineCapSeconds).toBeGreaterThan(base.offlineCapSeconds)
    expect(d.offlineRate).toBeGreaterThan(base.offlineRate)
  })

  it('changes no Cash and no welcome-back offer at the claim: the boost only shows on the next absence', () => {
    const before = playing()
    const after = boost(before, 'perfect').state
    expect(eq(after.cash, before.cash)).toBe(true)
    expect(after.welcomeBack).toBe(before.welcomeBack)
  })

  it('rejects a claim during the cooldown with the state unchanged, and allows it exactly when it ends', () => {
    const waiting = playing({ minigameReadyAt: 1000 })
    const early = boost(waiting, 'good')
    expect(early.result).toBe('cooldown')
    expect(early.state).toBe(waiting)
    expect(boost(deepFreeze({ ...waiting, time: 999.95 }), 'good').result).toBe('cooldown')
    expect(boost(deepFreeze({ ...waiting, time: 1000 }), 'good').result).toBe('ok')
  })

  it.each(['great', '', 'toString', '__proto__', 3, null, undefined, { id: 'bad' }])(
    'rejects the band %j as unknown with the state unchanged (ASVS 2.2.1)',
    (band) => {
      const s = playing()
      const r = boost(s, band)
      expect(r.result).toBe('unknown')
      expect(r.state).toBe(s)
    },
  )

  it('is deterministic: the band is the only input', () => {
    const s = playing()
    expect(boost(s, 'ok').state).toEqual(boost(s, 'ok').state)
  })
})

describe('a second claim before leaving (AC 4)', () => {
  it('is rejected with the state unchanged, whatever the band', () => {
    const once = boosted('ok')
    const again = boost(once, 'perfect')
    expect(again.result).toBe('claimed')
    expect(again.state).toBe(once)
  })

  it('stays rejected after the cooldown has passed, because the boost is still waiting', () => {
    const once = boosted('ok')
    const later = deepFreeze({ ...once, time: once.time + MINIGAME_COOLDOWN * 10 })
    expect(boost(later, 'perfect').result).toBe('claimed')
    expect(boost(later, 'perfect').state).toBe(later)
  })

  it('reports an unknown band before a repeat', () => {
    expect(boost(boosted(), 'great').result).toBe('unknown')
  })
})

describe('the next settle (AC 3)', () => {
  it('credits with the raised cap and rate once, and clears the boost on return', () => {
    const state = boosted('perfect')
    const plain = core.settleOffline(playing(), 20 * HOUR)
    const lifted = core.settleOffline(state, 20 * HOUR)
    expect(lifted.state.beforeYouGo).toBeNull()
    const d = core.derive(state, { entitlements: new Set() })
    expect(lifted.summary.creditedSeconds).toBe(d.offlineCapSeconds)
    expect(lifted.summary.creditedSeconds).toBe(
      (OFFLINE_CAP_HOURS + BEFORE_YOU_GO_CAP_HOURS * MINIGAME_REWARD_CAP) * HOUR,
    )
    expect(lifted.summary.rate).toBeCloseTo(OFFLINE_RATE + BEFORE_YOU_GO_RATE * MINIGAME_REWARD_CAP, 12)
    expect(lifted.summary.capped).toBe(true)
    expect(gt(lifted.summary.cashEarned, plain.summary.cashEarned)).toBe(true)
    const next = core.settleOffline(lifted.state, 20 * HOUR)
    expect(next.summary.creditedSeconds).toBe(OFFLINE_CAP_HOURS * HOUR)
    expect(next.summary.rate).toBe(OFFLINE_RATE)
    expect(eq(next.summary.boostCashEarned, ZERO)).toBe(true)
  })

  it('credits income * rate * seconds, so the added earnings are exactly the boost', () => {
    const state = boosted('good')
    const away = 6 * HOUR
    const lifted = core.settleOffline(state, away)
    const plain = core.settleOffline(playing(), away)
    const strength = MINIGAME_REWARD_CAP * 0.8
    expect(toNumber(lifted.summary.cashEarned) / toNumber(plain.summary.cashEarned)).toBeCloseTo(
      (OFFLINE_RATE + BEFORE_YOU_GO_RATE * strength) / OFFLINE_RATE,
      9,
    )
    const boostedRate = OFFLINE_RATE + BEFORE_YOU_GO_RATE * strength
    expect(toNumber(lifted.summary.boostCashEarned) / toNumber(lifted.summary.cashEarned)).toBeCloseTo(
      (boostedRate - OFFLINE_RATE) / boostedRate,
      9,
    )
    const added = toNumber(lifted.summary.cashEarned) - toNumber(plain.summary.cashEarned)
    expect(toNumber(lifted.summary.boostCashEarned)).toBeCloseTo(added, 3)
  })

  it('shows the cap gain beyond the base cap in the added earnings', () => {
    const lifted = core.settleOffline(boosted('perfect'), 20 * HOUR)
    const plain = core.settleOffline(playing(), 20 * HOUR)
    const added = toNumber(lifted.summary.cashEarned) - toNumber(plain.summary.cashEarned)
    expect(added).toBeGreaterThan(0)
    expect(toNumber(lifted.summary.boostCashEarned) / added).toBeCloseTo(1, 9)
  })

  it('also lifts the Shares credited, by the same rate ratio', () => {
    const record = (location: number) => ({
      region: 0,
      location,
      peakShare: 0.97,
      secondsHeld: 30,
      dominance: 0.4,
      startDividendPct: 0.05,
      dominanceBonus: 0.2,
    })
    const s = playing({ conquered: [record(1), record(2)] })
    const lifted = core.settleOffline(boost(s, 'perfect').state, HOUR)
    const plain = core.settleOffline(s, HOUR)
    expect(gt(plain.summary.sharesEarned, ZERO)).toBe(true)
    expect(toNumber(lifted.summary.sharesEarned) / toNumber(plain.summary.sharesEarned)).toBeCloseTo(
      (OFFLINE_RATE + BEFORE_YOU_GO_RATE * MINIGAME_REWARD_CAP) / OFFLINE_RATE,
      9,
    )
  })

  describe('with a running event on your income', () => {
    // The event segment is clipped to each figure's own credited seconds, so the plain and boosted ends differ.
    const eventOf = (endsAt: number) => ({
      id: 'rain-shower',
      target: 'yours' as const,
      multiplier: 0.5,
      counterFactor: 0.15,
      counter: ZERO,
      startedAt: 390,
      endsAt,
    })
    const running = (endsAt: number, patch: Partial<GameState> = {}): GameState =>
      deepFreeze({ ...playing(patch), activeEvent: eventOf(endsAt) })
    const incomeOf = (state: GameState) =>
      toNumber(core.derive(deepFreeze({ ...state, activeEvent: null }), { entitlements: new Set() }).incomePerSecond)
    const strength = MINIGAME_REWARD_CAP
    const boostedRate = OFFLINE_RATE + BEFORE_YOU_GO_RATE * strength
    const boostedCap = (OFFLINE_CAP_HOURS + BEFORE_YOU_GO_CAP_HOURS * strength) * HOUR

    it('credits the event inside a short absence and adds exactly the rate gain', () => {
      const base = running(430)
      const lifted = core.settleOffline(boost(base, 'perfect').state, 100)
      const per = incomeOf(base)
      const effective = 30 * 0.5 + 70
      expect(toNumber(lifted.summary.cashEarned)).toBeCloseTo(per * boostedRate * effective, 6)
      expect(toNumber(lifted.summary.boostCashEarned)).toBeCloseTo(per * (boostedRate - OFFLINE_RATE) * effective, 6)
    })

    it('adds the cap gain when the event ends between the plain and the boosted cap', () => {
      const base = running(400 + 9 * HOUR)
      const away = 20 * HOUR
      const lifted = core.settleOffline(boost(base, 'perfect').state, away)
      const plain = core.settleOffline(base, away)
      const per = incomeOf(base)
      const boostedEffective = 9 * HOUR * 0.5 + (boostedCap - 9 * HOUR)
      const plainEffective = OFFLINE_CAP_HOURS * HOUR * 0.5
      expect(toNumber(lifted.summary.cashEarned)).toBeCloseTo(per * boostedRate * boostedEffective, 3)
      expect(toNumber(plain.summary.cashEarned)).toBeCloseTo(per * OFFLINE_RATE * plainEffective, 3)
      expect(toNumber(lifted.summary.boostCashEarned)).toBeCloseTo(
        toNumber(lifted.summary.cashEarned) - toNumber(plain.summary.cashEarned),
        3,
      )
    })
  })

  it('leaves the boost pending for an absence that credits less than the welcome-back minimum', () => {
    const state = boosted('perfect')
    const brief = core.settleOffline(state, WELCOME_BACK_MIN_SECONDS - 1)
    expect(brief.state.beforeYouGo).toBe(state.beforeYouGo)
    expect(brief.summary.rate).toBe(OFFLINE_RATE)
    expect(eq(brief.summary.boostCashEarned, ZERO)).toBe(true)
    const next = core.settleOffline(brief.state, HOUR)
    expect(next.state.beforeYouGo).toBeNull()
    expect(gt(next.summary.boostCashEarned, ZERO)).toBe(true)
  })

  it('judges the minimum on the credited seconds, so a cap below it keeps the boost for a long absence', () => {
    // Capped credit 30 s (under the minimum), whole absence an hour (over it): the cap decides, not the absence.
    const tight = createCore({
      ...config,
      balance: { ...config.balance, OFFLINE_CAP_HOURS: 30 / HOUR, BEFORE_YOU_GO_CAP_HOURS: 0 },
    })
    const base = tight.initialState(7)
    const waiting = tight.applyResult(
      deepFreeze({ ...base, time: 400, owned: { 'bun-tray': 50 }, revision: base.revision + 1 }),
      { type: 'claimBeforeYouGo', band: 'perfect' },
    ).state
    const settled = tight.settleOffline(waiting, HOUR)
    expect(settled.summary.creditedSeconds).toBeLessThan(WELCOME_BACK_MIN_SECONDS)
    expect(settled.state.beforeYouGo).toBe(waiting.beforeYouGo)
    expect(settled.state.welcomeBack).toBeNull()
  })

  it('judges the minimum on the boost-extended cap: a boost that lifts the credit over it is spent', () => {
    // Plain credit 30 s and boosted credit 150 s straddle the minimum, so only the lifted cap can decide.
    const tight = createCore({
      ...config,
      balance: { ...config.balance, OFFLINE_CAP_HOURS: 30 / HOUR, BEFORE_YOU_GO_CAP_HOURS: 120 / HOUR },
    })
    const base = tight.initialState(7)
    const waiting = tight.applyResult(
      deepFreeze({ ...base, time: 400, owned: { 'bun-tray': 50 }, revision: base.revision + 1 }),
      { type: 'claimBeforeYouGo', band: 'perfect' },
    ).state
    const settled = tight.settleOffline(waiting, HOUR)
    expect(settled.summary.creditedSeconds).toBeGreaterThanOrEqual(WELCOME_BACK_MIN_SECONDS)
    expect(settled.state.beforeYouGo).toBeNull()
    expect(settled.state.welcomeBack).not.toBeNull()
  })

  it('spends the boost on an absence that earned no Cash, and offers no welcome-back for it', () => {
    // Accepted behaviour (PR #62 Q4): the credit reached the minimum, so the claim is used even with no income to lift.
    const state = boosted('perfect', { owned: {} })
    const settled = core.settleOffline(state, HOUR)
    expect(eq(settled.summary.cashEarned, ZERO)).toBe(true)
    expect(settled.state.beforeYouGo).toBeNull()
    expect(settled.state.welcomeBack).toBeNull()
  })

  it('uses and clears the boost at exactly the welcome-back minimum', () => {
    const settled = core.settleOffline(boosted('good'), WELCOME_BACK_MIN_SECONDS)
    expect(settled.state.beforeYouGo).toBeNull()
    expect(settled.state.welcomeBack).not.toBeNull()
  })

  it('keeps the boost through a zero-second absence', () => {
    const state = boosted()
    const same = core.settleOffline(state, 0)
    expect(same.state).toBe(state)
    expect(same.state.beforeYouGo).not.toBeNull()
  })

  it('leaves the state with no boost and no earnings difference when none is pending', () => {
    const settled = core.settleOffline(playing(), 3600)
    expect(settled.state.beforeYouGo).toBeNull()
    expect(eq(settled.summary.boostCashEarned, ZERO)).toBe(true)
  })

  it('still moves the shared cooldown back by the whole absence', () => {
    const state = boosted('good')
    const settled = core.settleOffline(state, 100)
    expect(settled.state.minigameReadyAt).toBe(state.minigameReadyAt - 100)
  })

  it('never lets the boost raise the share lost: shareAfter stays at or under shareBefore and matches the plain absence', () => {
    for (const away of [WELCOME_BACK_MIN_SECONDS, HOUR, 20 * HOUR]) {
      const lifted = core.settleOffline(boosted('perfect'), away).summary
      const plain = core.settleOffline(playing(), away).summary
      expect(lifted.shareAfter).toBeLessThanOrEqual(lifted.shareBefore)
      expect(lifted.shareAfter).toBe(plain.shareAfter)
    }
  })

  it('keeps the rival at its own offline rate: the boost never speeds it up', () => {
    const lifted = core.settleOffline(boosted('perfect'), 20 * HOUR)
    const plain = core.settleOffline(playing(), 20 * HOUR)
    expect(lifted.state.arrivedAt).toBe(plain.state.arrivedAt)
  })
})

describe('the shared cooldown with the x2 claim (OD5)', () => {
  const returned = (): GameState => core.settleOffline(playing(), 3600).state

  it('refuses the boost while the x2 claim holds the cooldown, and allows it after', () => {
    const claimed = claimX2(returned(), 'good').state
    const refused = boost(claimed, 'good')
    expect(refused.result).toBe('cooldown')
    expect(refused.state).toBe(claimed)
    expect(boost(deepFreeze({ ...claimed, time: claimed.minigameReadyAt }), 'good').result).toBe('ok')
  })

  it('refuses the x2 claim while the boost holds the cooldown, with the offer still pending', () => {
    const offered = returned()
    const withBoost = boost(offered, 'good').state
    const refused = claimX2(withBoost, 'good')
    expect(refused.result).toBe('cooldown')
    expect(refused.state).toBe(withBoost)
    expect(refused.state.welcomeBack!.claimed).toBe(false)
  })

  it('lets time away reopen the cooldown, so the return claims the x2 after the boost was used', () => {
    const withBoost = boosted('good')
    const back = core.settleOffline(withBoost, MINIGAME_COOLDOWN * 2).state
    expect(back.beforeYouGo).toBeNull()
    expect(claimX2(back, 'good').result).toBe('ok')
  })

  it('does not let the boost claim touch a pending x2 offer', () => {
    const offered = returned()
    const after = boost(offered, 'perfect').state
    expect(after.welcomeBack).toBe(offered.welcomeBack)
  })

  it('does not let the x2 claim touch a pending boost', () => {
    const offered = returned()
    const withBoost = boost(offered, 'good').state
    // Brief absences credit too little to use the boost, and time away reopens the cooldown.
    const brief = WELCOME_BACK_MIN_SECONDS - 1
    let waiting = withBoost
    for (let i = 0; i < Math.ceil(MINIGAME_COOLDOWN / brief); i++) waiting = core.settleOffline(waiting, brief).state
    expect(waiting.beforeYouGo).toBe(withBoost.beforeYouGo)
    expect(waiting.welcomeBack!.claimed).toBe(false)
    const claimed = claimX2(waiting, 'good')
    expect(claimed.result).toBe('ok')
    expect(claimed.state.beforeYouGo).toBe(withBoost.beforeYouGo)
  })

  it('adds the x2 bonus on top of the boosted earnings it now covers', () => {
    const away = core.settleOffline(boosted('perfect'), 3600)
    const claimed = claimX2(away.state, 'perfect')
    expect(claimed.result).toBe('ok')
    const bonus = mul(away.summary.cashEarned, fromNumber(MINIGAME_REWARD_CAP))
    expect(eq(claimed.state.cash, add(away.state.cash, bonus))).toBe(true)
  })
})

describe('Move on keeps a pending boost (D16)', () => {
  it('keeps the boost and the cooldown', () => {
    const won = deepFreeze({
      ...boosted('good'),
      win: { heldSince: 100, peakShare: 0.97 },
      region: 0,
      location: 0,
    })
    const wide = createCore({
      ...config,
      regions: [
        {
          ...config.regions[0]!,
          locations: [
            config.regions[0]!.locations[0]!,
            { ...config.regions[0]!.locations[0]!, id: 'second', name: 'S' },
          ],
        },
      ],
    })
    const moved = wide.applyResult(won, { type: 'moveOn' })
    expect(moved.result).toBe('ok')
    expect(moved.state.beforeYouGo).toBe(won.beforeYouGo)
    expect(moved.state.minigameReadyAt).toBe(won.minigameReadyAt)
  })
})

describe('saving and loading a pending boost', () => {
  const kept = { band: 'good', fraction: 0.8 }
  it.each([
    ['an unclaimed x2 offer', () => boost(core.settleOffline(playing(), HOUR).state, 'good').state],
    ['a cooldown that is not a time', () => deepFreeze({ ...boosted('good'), minigameReadyAt: Number.NaN })],
  ])('keeps a valid boost when the load also rebuilds the state for %s', (_name, build) => {
    const state = build()
    expect(state.beforeYouGo).toEqual(kept)
    const loaded = core.normalizeLoaded(state)
    expect(loaded).not.toBe(state)
    expect(loaded.beforeYouGo).toEqual(kept)
  })

  it('saves the boost, so closing the tab to leave keeps it', () => {
    const saved = serializeState(boosted('good'))
    expect(saved.beforeYouGo).toEqual({ band: 'good', fraction: 0.8 })
    expect(serializeState(playing()).beforeYouGo).toBeNull()
  })

  it('copies only the band and the fraction of a boost, so a stray key is not saved back', () => {
    const s = deepFreeze({ ...boosted('good'), beforeYouGo: { ...kept, extra: 'x' } as never })
    const loaded = core.normalizeLoaded(s)
    expect(loaded.beforeYouGo).toEqual(kept)
    expect(Object.keys(loaded.beforeYouGo!)).toEqual(['band', 'fraction'])
  })

  it('keeps a valid boost on load, and the same object', () => {
    const s = boosted('good')
    expect(core.normalizeLoaded(s)).toBe(s)
  })

  it.each([
    ['an unknown band', { band: 'great', fraction: 0.8 }],
    ["a fraction that is not the band's", { band: 'good', fraction: 5 }],
    ['a non-finite fraction', { band: 'good', fraction: Number.NaN }],
    ['an empty object', {}],
    ['a save with no such field', undefined],
    ['a non-object', 'good'],
    ['an array', ['good', 0.8]],
  ])('drops a boost with %s', (_name, bad) => {
    const loaded = core.normalizeLoaded(deepFreeze({ ...playing(), beforeYouGo: bad as never }))
    expect(loaded.beforeYouGo).toBeNull()
  })
})
