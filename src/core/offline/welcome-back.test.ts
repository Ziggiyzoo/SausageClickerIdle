import { describe, expect, it } from 'vitest'
import { ZERO, add, eq, fromNumber, gt, mul, toNumber } from '../big/index.ts'
import { tinyConfig } from '../config/fixture.ts'
import { createCore } from '../index.ts'
import type { GameState } from '../index.ts'
import { deepFreeze } from '../state/freeze.ts'
import { serializeState } from '../state/state.ts'

const config = tinyConfig()
const core = createCore(config)
const { MINIGAME_COOLDOWN, MINIGAME_REWARD_CAP, WELCOME_BACK_MIN_SECONDS } = config.balance

const playing = (patch: Partial<GameState> = {}): GameState => {
  const s = core.initialState(7)
  return deepFreeze({ ...s, time: 400, owned: { 'bun-tray': 50 }, revision: s.revision + 1, ...patch })
}
const returned = (patch: Partial<GameState> = {}): GameState => core.settleOffline(playing(patch), 3600).state
const claim = (state: GameState, band: unknown) =>
  core.applyResult(state, { type: 'claimWelcomeBack', band: band as never })

describe('the pending welcome-back record (Story 6.3)', () => {
  it('starts with none, and a cooldown that has passed', () => {
    const s = core.initialState(1)
    expect(s.welcomeBack).toBeNull()
    expect(s.minigameReadyAt).toBeLessThanOrEqual(s.time)
  })

  it('holds the summary and an unclaimed offer after a settle that credited the minimum', () => {
    const { state, summary } = core.settleOffline(playing(), 3600)
    expect(state.welcomeBack).toEqual({ summary, claimed: false, bonus: null })
    expect(gt(summary.cashEarned, ZERO)).toBe(true)
  })

  it('is made at exactly WELCOME_BACK_MIN_SECONDS credited, and not a second below', () => {
    expect(core.settleOffline(playing(), WELCOME_BACK_MIN_SECONDS).state.welcomeBack).not.toBeNull()
    expect(core.settleOffline(playing(), WELCOME_BACK_MIN_SECONDS - 1).state.welcomeBack).toBeNull()
  })

  it('makes no record for an absence that earned no Cash, since a claim would pay nothing and burn the cooldown', () => {
    const empty = core.initialState(7)
    const { state, summary } = core.settleOffline(
      deepFreeze({ ...empty, time: 400, revision: empty.revision + 1 }),
      3600,
    )
    expect(eq(summary.cashEarned, ZERO)).toBe(true)
    expect(summary.creditedSeconds).toBeGreaterThanOrEqual(WELCOME_BACK_MIN_SECONDS)
    expect(state.welcomeBack).toBeNull()
  })

  it('leaves an older record alone when a later absence earned no Cash', () => {
    const first = returned()
    const empty = deepFreeze({ ...first, owned: {}, conquered: [], revision: first.revision + 1 })
    expect(eq(core.derive(empty, core.context()).incomeBeforeEvents, ZERO)).toBe(true)
    const second = core.settleOffline(empty, 3600)
    expect(eq(second.summary.cashEarned, ZERO)).toBe(true)
    expect(second.state.welcomeBack).toBe(first.welcomeBack)
  })

  it('counts the credited seconds, not the absence, when the cap clips it', () => {
    const capped = createCore({ ...config, balance: { ...config.balance, OFFLINE_CAP_HOURS: 0 } })
    expect(capped.settleOffline(playing(), 7200).state.welcomeBack).toBeNull()
  })

  it('leaves an older pending record alone when a later absence is too short to offer one', () => {
    const first = returned()
    const second = core.settleOffline(first, 5).state
    expect(second.welcomeBack).toBe(first.welcomeBack)
  })

  it('replaces an older record with the new absence, claimed or not', () => {
    const first = returned()
    const second = core.settleOffline(first, 1800)
    expect(second.state.welcomeBack!.summary).toBe(second.summary)
    expect(second.state.welcomeBack!.claimed).toBe(false)
    const claimed = claim(first, 'good').state
    const third = core.settleOffline(claimed, 1800)
    expect(third.state.welcomeBack).toEqual({ summary: third.summary, claimed: false, bonus: null })
  })

  it('is kept by Move on together with the cooldown (D16)', () => {
    const won = deepFreeze({
      ...returned(),
      minigameReadyAt: 900,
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
    expect(moved.state.welcomeBack).toBe(won.welcomeBack)
    expect(moved.state.minigameReadyAt).toBe(900)
  })
})

describe('apply claimWelcomeBack', () => {
  it('pays cashEarned * MINIGAME_REWARD_CAP * bandFraction, marks the offer claimed and starts the cooldown', () => {
    const before = returned()
    const { state, result } = claim(before, 'good')
    expect(result).toBe('ok')
    const bonus = mul(before.welcomeBack!.summary.cashEarned, fromNumber(MINIGAME_REWARD_CAP * 0.8))
    expect(eq(state.cash, add(before.cash, bonus))).toBe(true)
    expect(state.welcomeBack).toEqual({ summary: before.welcomeBack!.summary, claimed: true, bonus })
    expect(state.minigameReadyAt).toBe(before.time + MINIGAME_COOLDOWN)
  })

  it.each([
    ['bad', 0.4],
    ['ok', 0.6],
    ['good', 0.8],
    ['perfect', 1],
  ])('scales the %s band by %s of the cap', (band, fraction) => {
    const before = returned()
    const paid = toNumber(claim(before, band).state.cash) - toNumber(before.cash)
    const earned = toNumber(before.welcomeBack!.summary.cashEarned)
    expect(paid / earned).toBeCloseTo(MINIGAME_REWARD_CAP * fraction, 9)
  })

  it('never pays more than MINIGAME_REWARD_CAP of the ad-equivalent x2, even on the top band', () => {
    const before = returned()
    const paid = toNumber(claim(before, 'perfect').state.cash) - toNumber(before.cash)
    expect(paid).toBeLessThanOrEqual(
      toNumber(before.welcomeBack!.summary.cashEarned) * MINIGAME_REWARD_CAP * (1 + 1e-12),
    )
  })

  it('pays the lowest band always: the bad band is more than nothing', () => {
    const before = returned()
    expect(gt(claim(before, 'bad').state.cash, before.cash)).toBe(true)
  })

  it('rejects a second claim with the state unchanged', () => {
    const once = claim(returned(), 'ok').state
    const again = claim(once, 'perfect')
    expect(again.result).toBe('claimed')
    expect(again.state).toBe(once)
  })

  it('rejects a claim during the cooldown with the state unchanged, and allows it once it has passed', () => {
    const waiting = returned({ minigameReadyAt: 100_000 })
    const early = claim(waiting, 'good')
    expect(early.result).toBe('cooldown')
    expect(early.state).toBe(waiting)
    const ready = deepFreeze({ ...waiting, time: 100_000 })
    expect(claim(ready, 'good').result).toBe('ok')
  })

  it('accepts a claim exactly when the cooldown ends, and refuses it one tick before', () => {
    const end = returned().time + 600
    const waiting = deepFreeze({ ...returned(), minigameReadyAt: end })
    expect(claim(deepFreeze({ ...waiting, time: end }), 'good').result).toBe('ok')
    expect(claim(deepFreeze({ ...waiting, time: end - 0.05 }), 'good').result).toBe('cooldown')
  })

  it('leaves the revision and the Shares alone, since a claim pays Cash only', () => {
    const before = returned()
    const after = claim(before, 'good').state
    expect(after.revision).toBe(before.revision)
    expect(eq(after.sharesEarned, before.sharesEarned)).toBe(true)
  })

  it('says unknown, not noOffer, for a bad band when there is no offer', () => {
    expect(claim(playing(), 'great').result).toBe('unknown')
  })

  it('rejects a claim with no offer', () => {
    const s = playing()
    const r = claim(s, 'good')
    expect(r.result).toBe('noOffer')
    expect(r.state).toBe(s)
  })

  it.each(['great', '', 'toString', '__proto__', 3, null, undefined, { id: 'bad' }])(
    'rejects the band %j as unknown with the state unchanged (ASVS 2.2.1)',
    (band) => {
      const s = returned()
      const r = claim(s, band)
      expect(r.result).toBe('unknown')
      expect(r.state).toBe(s)
    },
  )

  it('takes the band only from the action, so a claim is deterministic', () => {
    const s = returned()
    expect(claim(s, 'ok').state).toEqual(claim(s, 'ok').state)
  })
})

describe('the shared cooldown counts time away', () => {
  it('moves back by the whole absence, however much of it was credited', () => {
    const s = playing({ minigameReadyAt: 5000 })
    expect(core.settleOffline(s, 3600).state.minigameReadyAt).toBe(5000 - 3600)
    expect(core.settleOffline(s, 0).state.minigameReadyAt).toBe(5000)
  })

  it('lets a claim through after an absence longer than what was left of the cooldown', () => {
    const claimed = claim(returned(), 'good').state
    expect(claim(claimed, 'good').result).toBe('claimed')
    const away = core.settleOffline(claimed, MINIGAME_COOLDOWN + 1).state
    expect(away.time).toBe(claimed.time)
    const fresh = claim(away, 'good')
    // The offer of the new absence is its own, so the claim is accepted by the cooldown alone.
    expect(fresh.result).toBe('ok')
  })

  it('moves back by the whole absence even when the cap clipped what was credited', () => {
    const awaySeconds = config.balance.OFFLINE_CAP_HOURS * 3600 * 2
    const s = playing({ minigameReadyAt: 100_000 })
    const settled = core.settleOffline(s, awaySeconds)
    expect(settled.summary.capped).toBe(true)
    expect(settled.state.minigameReadyAt).toBe(100_000 - awaySeconds)
  })

  it('stops at 0 instead of drifting negative, absence after absence (deferred: minigameReadyAt clamp)', () => {
    let s = playing({ minigameReadyAt: 100 })
    for (let i = 0; i < 5; i++) s = core.settleOffline(s, 3600).state
    expect(s.minigameReadyAt).toBe(0)
    expect(Object.is(s.minigameReadyAt, -0)).toBe(false)
  })

  it('keeps part of the cooldown when the absence was shorter than it', () => {
    const claimed = claim(returned(), 'good').state
    const away = core.settleOffline(claimed, 70).state
    expect(away.minigameReadyAt).toBe(claimed.minigameReadyAt - 70)
    expect(claim(away, 'good').result).toBe('cooldown')
  })
})

describe('dropping the offer on a load (Story 7.2 wires it)', () => {
  it('drops an unclaimed offer and keeps the cooldown', () => {
    const s = deepFreeze({ ...returned(), minigameReadyAt: 500 })
    const loaded = core.normalizeLoaded(s)
    expect(loaded.welcomeBack).toBeNull()
    expect(loaded.minigameReadyAt).toBe(s.minigameReadyAt)
    expect(claim(loaded, 'good').result).toBe('noOffer')
  })

  it.each([Number.NaN, Infinity, -Infinity])(
    'resets a cooldown time of %s, so it can neither never block nor block for good',
    (bad) => {
      const loaded = core.normalizeLoaded(deepFreeze({ ...playing(), minigameReadyAt: bad }))
      expect(loaded.minigameReadyAt).toBe(0)
    },
  )

  it('floors a negative cooldown time at 0 (a save from before the clamp)', () => {
    expect(core.normalizeLoaded(deepFreeze({ ...playing(), minigameReadyAt: -4000 })).minigameReadyAt).toBe(0)
  })

  it('caps a cooldown time further ahead than a claim could have set', () => {
    const s = playing({ minigameReadyAt: 1e12 })
    expect(core.normalizeLoaded(s).minigameReadyAt).toBe(s.time + MINIGAME_COOLDOWN)
    const fine = playing({ minigameReadyAt: s.time + 5 })
    expect(core.normalizeLoaded(fine)).toBe(fine)
  })

  it('drops a claimed record too', () => {
    const loaded = core.normalizeLoaded(claim(returned(), 'good').state)
    expect(loaded.welcomeBack).toBeNull()
  })

  it('returns the same object when there is nothing to drop', () => {
    const s = playing()
    expect(core.normalizeLoaded(s)).toBe(s)
  })

  it('saves the cooldown and never the record', () => {
    const saved = serializeState(claim(returned(), 'good').state)
    expect(saved.minigameReadyAt).toBeGreaterThan(0)
    expect(Object.keys(saved)).not.toContain('welcomeBack')
  })
})
