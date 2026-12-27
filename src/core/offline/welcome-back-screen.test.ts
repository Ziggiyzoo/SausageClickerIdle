// Story 10.5: what the welcome-back screen needs of the core. `dismissWelcomeBack` clears the record (the screen's Close) and
// `OfflineSummary.boostSharesEarned` says what the before-you-go boost added in Shares, beside the Cash it already reported.
import { describe, expect, it } from 'vitest'
import { ZERO, eq, gt, toNumber } from '../big/index.ts'
import { tinyConfig } from '../config/fixture.ts'
import { createCore } from '../index.ts'
import type { GameState } from '../index.ts'
import { claimThrough } from '../state/claim-by-band.testing.ts'
import { deepFreeze } from '../state/freeze.ts'

const config = tinyConfig()
const core = createCore(config)
const HOUR = 3600

const playing = (patch: Partial<GameState> = {}): GameState => {
  const s = core.initialState(7)
  return deepFreeze({ ...s, time: 400, owned: { 'bun-tray': 50 }, revision: s.revision + 1, ...patch })
}
const returned = (patch: Partial<GameState> = {}): GameState => core.settleOffline(playing(patch), HOUR).state
const record = (location: number) => ({
  region: 0,
  location,
  peakShare: 0.97,
  secondsHeld: 30,
  dominance: 0.4,
  startDividendPct: 0.05,
  dominanceBonus: 0.2,
})

describe("dismissing the welcome-back record (the screen's Close)", () => {
  it('clears an unclaimed record and changes nothing else', () => {
    const before = returned()
    expect(before.welcomeBack).not.toBeNull()
    const { state, result } = core.applyResult(before, { type: 'dismissWelcomeBack' })
    expect(result).toBe('ok')
    expect(state.welcomeBack).toBeNull()
    // The after-action achievement pass may move `highestIncome` and the revision; nothing a player holds changes.
    for (const key of [
      'cash',
      'shares',
      'owned',
      'achievements',
      'beforeYouGo',
      'minigameReadyAt',
      'conquered',
    ] as const)
      expect(state[key], key).toEqual(before[key])
  })

  it('clears a claimed record too, and keeps the cooldown the claim started', () => {
    const claimed = claimThrough(core, returned(), 'welcomeBack', 'good').state
    expect(claimed.welcomeBack!.claimed).toBe(true)
    const { state, result } = core.applyResult(claimed, { type: 'dismissWelcomeBack' })
    expect(result).toBe('ok')
    expect(state.welcomeBack).toBeNull()
    expect(state.minigameReadyAt).toBe(claimed.minigameReadyAt)
    expect(eq(state.cash, claimed.cash)).toBe(true)
  })

  it('is noOffer with no record, and returns the very same state', () => {
    const none = playing()
    const { state, result } = core.applyResult(none, { type: 'dismissWelcomeBack' })
    expect(result).toBe('noOffer')
    expect(state).toBe(none)
  })

  it('is refused while the welcome-back game is open, so the offer is not taken from under it', () => {
    const open = deepFreeze({
      ...returned(),
      offlineSession: { route: 'welcomeBack' as const, gameId: 'sausage-catch', seed: 1 },
    })
    const { state, result } = core.applyResult(open, { type: 'dismissWelcomeBack' })
    expect(result).toBe('inSession')
    expect(state).toBe(open)
  })

  it('is allowed while a before-you-go game is open: that game does not read the record', () => {
    const open = deepFreeze({
      ...returned(),
      offlineSession: { route: 'beforeYouGo' as const, gameId: 'sausage-catch', seed: 1 },
    })
    expect(core.applyResult(open, { type: 'dismissWelcomeBack' }).result).toBe('ok')
  })

  it('leaves a later absence free to make a new record', () => {
    const dismissed = core.applyResult(returned(), { type: 'dismissWelcomeBack' }).state
    const next = core.settleOffline(dismissed, HOUR)
    expect(next.state.welcomeBack).toEqual({ summary: next.summary, claimed: false, bonus: null })
  })
})

describe('what the before-you-go boost added in Shares (boostSharesEarned)', () => {
  const rich = (): GameState => playing({ conquered: [record(1), record(2)] })

  it('is 0 when no boost was spent', () => {
    const { summary } = core.settleOffline(rich(), HOUR)
    expect(gt(summary.sharesEarned, ZERO)).toBe(true)
    expect(eq(summary.boostSharesEarned, ZERO)).toBe(true)
  })

  it('is 0 for a zero-length absence', () => {
    expect(eq(core.settleOffline(rich(), 0).summary.boostSharesEarned, ZERO)).toBe(true)
  })

  it('equals the Shares the boosted absence credited above the plain one, as the Cash figure does', () => {
    const plain = core.settleOffline(rich(), 6 * HOUR)
    const boosted = claimThrough(core, rich(), 'beforeYouGo', 'perfect').state
    const lifted = core.settleOffline(boosted, 6 * HOUR)
    const added = toNumber(lifted.summary.sharesEarned) - toNumber(plain.summary.sharesEarned)
    expect(added).toBeGreaterThan(0)
    expect(toNumber(lifted.summary.boostSharesEarned)).toBeCloseTo(added, 6)
  })

  it('counts the extra credited seconds a lifted cap gives, not only the higher rate', () => {
    const plain = core.settleOffline(rich(), 20 * HOUR)
    const lifted = core.settleOffline(claimThrough(core, rich(), 'beforeYouGo', 'perfect').state, 20 * HOUR)
    const added = toNumber(lifted.summary.sharesEarned) - toNumber(plain.summary.sharesEarned)
    expect(toNumber(lifted.summary.boostSharesEarned) / added).toBeCloseTo(1, 9)
  })

  it('is 0 for a brief absence that does not spend the boost', () => {
    const boosted = claimThrough(core, rich(), 'beforeYouGo', 'perfect').state
    const brief = core.settleOffline(boosted, 5)
    expect(eq(brief.summary.boostSharesEarned, ZERO)).toBe(true)
    expect(brief.state.beforeYouGo).not.toBeNull()
  })
})
