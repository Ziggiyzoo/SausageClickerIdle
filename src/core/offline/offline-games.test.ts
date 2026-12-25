// Story 9.6 acceptance tests: the welcome-back x2 and the before-you-go boost are claimed from a finished mini-game session, as
// a customer's bigger reward is (Story 9.5). The core opens the session and draws its seed; the band is resolved from the
// score the host produced; no action carries a band; the three routes share one cooldown and one open session at a time.
// Core tests may not import src/data, so the values come from the tiny config (Sausage Catch bands 0, 25, 50 and 75).
import { describe, expect, it } from 'vitest'
import { ZERO, add, eq, fromNumber, gt, mul, toNumber } from '../big/index.ts'
import { tinyConfig } from '../config/fixture.ts'
import { createCore, restoreRng, serializeState } from '../index.ts'
import type { Action, GameState } from '../index.ts'
import { bandScore, claimThrough } from '../state/claim-by-band.testing.ts'
import { deepFreeze } from '../state/freeze.ts'

const GAME = 'sausage-catch'
const META = { gameVersion: '0.1.0', savedAt: 1_765_470_000_000, highWater: 1_765_470_001_000 }
const config = tinyConfig()
const core = createCore(config)
const { MINIGAME_COOLDOWN, MINIGAME_REWARD_CAP, WELCOME_BACK_MIN_SECONDS } = config.balance
const bands = config.minigames[0]!.bands

const playing = (patch: Partial<GameState> = {}): GameState => {
  const s = core.initialState(7)
  return deepFreeze({ ...s, time: 400, owned: { 'bun-tray': 50 }, revision: s.revision + 1, ...patch })
}
const returned = (patch: Partial<GameState> = {}): GameState => core.settleOffline(playing(patch), 3600).state
const startWelcome: Action = { type: 'startOfflineGame', route: 'welcomeBack', gameId: GAME }
const startBoost: Action = { type: 'startOfflineGame', route: 'beforeYouGo', gameId: GAME }
const claim = (score: unknown, gameId: unknown = GAME): Action =>
  ({ type: 'claimOfflineGame', gameId, score }) as unknown as Action
const opened = (state: GameState, action: Action = startWelcome): GameState => {
  const out = core.applyResult(state, action)
  expect(out.result).toBe('ok')
  return out.state
}
const visited = (): GameState => {
  const start = core.apply(core.initialState(1), { type: 'setAttention', on: true })
  let s: GameState = deepFreeze({ ...start, owned: { 'bun-tray': 30 }, revision: start.revision + 1 })
  const rng = restoreRng(s.rng)
  for (let i = 0; i < 2000 && s.customer === null; i++) s = core.step(s, 1, rng)
  expect(s.customer).not.toBeNull()
  return s
}

describe('opening a session for the welcome-back x2 (Story 9.6, AC 1)', () => {
  it('records a session the core opened, with a seed from the minigame stream, and pays nothing', () => {
    const before = returned()
    const after = opened(before)
    expect(after.offlineSession).toEqual({ route: 'welcomeBack', gameId: GAME, seed: expect.any(Number) })
    const seed = after.offlineSession!.seed
    expect(Number.isInteger(seed) && seed >= 0 && seed < 2 ** 32).toBe(true)
    expect(after.cash).toBe(before.cash)
    expect(after.welcomeBack).toBe(before.welcomeBack)
    expect(after.minigameReadyAt).toBe(before.minigameReadyAt)
    const expected = Math.floor(restoreRng(before.rng).stream('minigame').next() * 2 ** 32)
    expect(seed).toBe(expected)
  })

  it('advances only the minigame stream', () => {
    const before = returned()
    const after = opened(before)
    const changed = (Object.keys(before.rng) as (keyof typeof before.rng)[]).filter(
      (name) => JSON.stringify(before.rng[name]) !== JSON.stringify(after.rng[name]),
    )
    expect(changed).toEqual(['minigame'])
  })

  it('is refused with the offer missing, taken or empty, and with the state unchanged', () => {
    const none = playing()
    expect(core.applyResult(none, startWelcome)).toEqual({ state: none, result: 'noOffer' })
    const taken = claimThrough(core, returned(), 'welcomeBack', 'good').state
    const later = deepFreeze({ ...taken, time: taken.time + 10_000 })
    expect(core.applyResult(later, startWelcome)).toEqual({ state: later, result: 'claimed' })
  })

  it('refuses an offer whose cashEarned is 0, starts no session and no cooldown (owner decision OD10)', () => {
    const base = returned()
    const empty = deepFreeze({
      ...base,
      welcomeBack: { ...base.welcomeBack!, summary: { ...base.welcomeBack!.summary, cashEarned: ZERO } },
    })
    const refused = core.applyResult(empty, startWelcome)
    expect(refused.result).toBe('emptyOffer')
    expect(refused.state).toBe(empty)
  })

  it('refuses a claim of an empty offer even when a session is open for it, with no cooldown started', () => {
    const open = opened(returned())
    const empty = deepFreeze({
      ...open,
      welcomeBack: { ...open.welcomeBack!, summary: { ...open.welcomeBack!.summary, cashEarned: ZERO } },
    })
    const refused = core.applyResult(empty, claim(bandScore(core, 'perfect')))
    expect(refused.result).toBe('emptyOffer')
    expect(refused.state).toBe(empty)
    expect(refused.state.minigameReadyAt).toBe(empty.minigameReadyAt)
  })
})

describe('bad input is unknown before any offer refusal (ASVS 2.2.1, Story 9.6)', () => {
  const welcome = returned()
  const taken = (() => {
    const t = claimThrough(core, returned(), 'welcomeBack', 'good').state
    return deepFreeze({ ...t, time: t.time + 10_000 })
  })()
  const empty = deepFreeze({
    ...welcome,
    welcomeBack: { ...welcome.welcomeBack!, summary: { ...welcome.welcomeBack!.summary, cashEarned: ZERO } },
  })
  const states: [string, GameState][] = [
    ['no offer', playing()],
    ['a claimed offer', taken],
    ['a cooldown', deepFreeze({ ...welcome, minigameReadyAt: welcome.time + 99 })],
    ['an empty offer', empty],
    ['a waiting boost', claimThrough(core, playing(), 'beforeYouGo', 'ok').state],
  ]
  const badStarts: [string, unknown][] = [
    ['an unknown game', { type: 'startOfflineGame', route: 'welcomeBack', gameId: 'tetris' }],
    ['__proto__ as the game', { type: 'startOfflineGame', route: 'beforeYouGo', gameId: '__proto__' }],
    ['toString as the game', { type: 'startOfflineGame', route: 'welcomeBack', gameId: 'toString' }],
    ['a bad route', { type: 'startOfflineGame', route: 'customer', gameId: GAME }],
  ]
  it.each(states)('refuses a bad start as unknown in %s, with the state unchanged', (_n, state) => {
    for (const [, action] of badStarts) {
      const refused = core.applyResult(state, action as Action)
      expect(refused.result).toBe('unknown')
      expect(refused.state).toBe(state)
    }
  })

  it.each([
    ['an unknown game', claim(80, 'tetris')],
    ['__proto__ as the game', claim(80, '__proto__')],
    ['toString as the game', claim(80, 'toString')],
    ['a negative score', claim(-1)],
    ['a score that is a string', claim('80')],
  ])('refuses %s at a claim as unknown, with the session left open, whatever the offer is', (_n, action) => {
    const open = opened(welcome)
    const variants: GameState[] = [
      open,
      deepFreeze({ ...open, welcomeBack: null }),
      deepFreeze({ ...open, welcomeBack: { claimed: true } as never }),
      deepFreeze({ ...open, minigameReadyAt: open.time + 99 }),
      deepFreeze({ ...open, welcomeBack: empty.welcomeBack }),
    ]
    for (const state of variants) {
      const refused = core.applyResult(state, action)
      expect(refused.result).toBe('unknown')
      expect(refused.state).toBe(state)
    }
  })

  it('refuses a claim as noOffer when the offer is gone under an open session, and pays nothing', () => {
    const open = opened(welcome)
    const gone = deepFreeze({ ...open, welcomeBack: null })
    const refused = core.applyResult(gone, claim(bandScore(core, 'perfect')))
    expect(refused).toEqual({ state: gone, result: 'noOffer' })
  })
})

describe('opening a session for the before-you-go boost (Story 9.6, AC 2)', () => {
  it('records a session for the boost route and changes nothing else the player owns', () => {
    const before = playing()
    const after = opened(before, startBoost)
    expect(after.offlineSession).toMatchObject({ route: 'beforeYouGo', gameId: GAME })
    expect(after.beforeYouGo).toBeNull()
    expect(after.minigameReadyAt).toBe(before.minigameReadyAt)
  })

  it('is refused while a boost already waits, with the state unchanged', () => {
    const boosted = claimThrough(core, playing(), 'beforeYouGo', 'ok').state
    const later = deepFreeze({ ...boosted, time: boosted.time + MINIGAME_COOLDOWN * 10 })
    const refused = core.applyResult(later, startBoost)
    expect(refused).toEqual({ state: later, result: 'claimed' })
    expect(refused.state).toBe(later)
  })
})

describe.each([
  ['welcomeBack', startWelcome, () => returned()],
  ['beforeYouGo', startBoost, () => playing()],
] as const)('a start for the %s route is refused when it must be', (_route, start, make) => {
  it.each([
    ['an unknown game', { ...start, gameId: 'tetris' }],
    ['a game id that is not a string', { ...start, gameId: 7 }],
    ['an unknown route', { ...start, route: 'customer' }],
    ['no route', { type: 'startOfflineGame', gameId: GAME }],
    ['a prototype key as the route', { ...start, route: '__proto__' }],
  ])('refuses %s as unknown, with the state unchanged (ASVS 2.2.1)', (_name, action) => {
    const s = make()
    const refused = core.applyResult(s, action as unknown as Action)
    expect(refused.result).toBe('unknown')
    expect(refused.state).toBe(s)
  })

  it('is refused during the cooldown, naming it, and allowed the instant it ends', () => {
    const waiting = deepFreeze({ ...make(), minigameReadyAt: 100_000 })
    const early = core.applyResult(waiting, start)
    expect(early.result).toBe('cooldown')
    expect(early.state).toBe(waiting)
    expect(core.applyResult(deepFreeze({ ...waiting, time: 99_999.95 }), start).result).toBe('cooldown')
    expect(core.applyResult(deepFreeze({ ...waiting, time: 100_000 }), start).result).toBe('ok')
  })

  it('is refused while a session is already open, and while a customer holds one', () => {
    const open = opened(make(), start)
    expect(core.applyResult(open, start)).toEqual({ state: open, result: 'inSession' })
    const customer = visited()
    const held = core.applyResult(customer, { type: 'startCustomerGame', gameId: GAME }).state
    const crowded = deepFreeze({ ...held, welcomeBack: make().welcomeBack, minigameReadyAt: 0 })
    const refused = core.applyResult(crowded, start)
    expect(refused.result).toBe('inSession')
    expect(refused.state).toBe(crowded)
  })
})

describe('claiming the welcome-back x2 from a finished session (Story 9.6, AC 1)', () => {
  it.each(bands.map((b) => [b.id, b.minScore, b.bandFraction] as const))(
    'pays cashEarned x cap x the %s band fraction for the score that reaches it',
    (_id, score, fraction) => {
      const open = opened(returned())
      const earned = open.welcomeBack!.summary.cashEarned
      const { state, result } = core.applyResult(open, claim(score))
      expect(result).toBe('ok')
      const bonus = mul(earned, fromNumber(MINIGAME_REWARD_CAP * fraction))
      expect(eq(state.cash, add(open.cash, bonus))).toBe(true)
      expect(eq(state.cashEarned, add(open.cashEarned, bonus))).toBe(true)
      expect(state.welcomeBack).toEqual({ summary: open.welcomeBack!.summary, claimed: true, bonus })
      expect(state.minigameReadyAt).toBe(open.time + MINIGAME_COOLDOWN)
      expect(state.offlineSession).toBeNull()
    },
  )

  it('reads the band from the score alone: one point under a band pays the band below it', () => {
    const open = opened(returned())
    const paid = (score: number) => toNumber(core.applyResult(open, claim(score)).state.cash) - toNumber(open.cash)
    const earned = toNumber(open.welcomeBack!.summary.cashEarned)
    expect(paid(bands[2]!.minScore - 1) / earned).toBeCloseTo(MINIGAME_REWARD_CAP * bands[1]!.bandFraction, 9)
    expect(paid(bands[2]!.minScore) / earned).toBeCloseTo(MINIGAME_REWARD_CAP * bands[2]!.bandFraction, 9)
    expect(paid(1e9) / earned).toBeCloseTo(MINIGAME_REWARD_CAP * bands[3]!.bandFraction, 9)
  })

  it('pays the lowest band for a score of 0, which is still something', () => {
    const open = opened(returned())
    expect(gt(core.applyResult(open, claim(0)).state.cash, open.cash)).toBe(true)
  })

  it('leaves the revision and the Shares alone, since the claim pays Cash only', () => {
    const open = opened(returned())
    const after = core.applyResult(open, claim(bandScore(core, 'good'))).state
    expect(after.revision).toBe(open.revision)
    expect(eq(after.sharesEarned, open.sharesEarned)).toBe(true)
  })

  it('is refused a second time, with the state unchanged', () => {
    const once = claimThrough(core, returned(), 'welcomeBack', 'ok').state
    const reopened = deepFreeze({ ...once, offlineSession: { route: 'welcomeBack' as const, gameId: GAME, seed: 1 } })
    const again = core.applyResult(reopened, claim(bandScore(core, 'perfect')))
    expect(again.result).toBe('claimed')
    expect(again.state).toBe(reopened)
  })
})

describe('claiming the before-you-go boost from a finished session (Story 9.6, AC 2)', () => {
  it.each(bands.map((b) => [b.id, b.minScore, b.bandFraction] as const))(
    'stores the %s band the score reaches, starts the cooldown and bumps the revision',
    (id, score, fraction) => {
      const open = opened(playing(), startBoost)
      const { state, result } = core.applyResult(open, claim(score))
      expect(result).toBe('ok')
      expect(state.beforeYouGo).toEqual({ band: id, fraction })
      expect(state.minigameReadyAt).toBe(open.time + MINIGAME_COOLDOWN)
      expect(state.revision).toBe(open.revision + 1)
      expect(state.offlineSession).toBeNull()
    },
  )

  it('is refused if a boost came to wait while the session was open', () => {
    const open = opened(playing(), startBoost)
    const waiting = deepFreeze({ ...open, beforeYouGo: { band: 'ok', fraction: 0.6 } })
    const refused = core.applyResult(waiting, claim(bandScore(core, 'perfect')))
    expect(refused.result).toBe('claimed')
    expect(refused.state).toBe(waiting)
  })
})

describe.each([
  ['welcomeBack', startWelcome, () => returned()],
  ['beforeYouGo', startBoost, () => playing()],
] as const)('a claim for the %s route is refused when it must be', (_route, start, make) => {
  it('is noSession with no session open, with the state unchanged', () => {
    const s = make()
    expect(core.applyResult(s, claim(60))).toEqual({ state: s, result: 'noSession' })
  })

  it.each([
    ['a band instead of a score', { type: 'claimOfflineGame', gameId: GAME, band: 'perfect' }],
    ['no score', { type: 'claimOfflineGame', gameId: GAME }],
    ['a negative score', claim(-1)],
    ['a score that is not finite', claim(Number.POSITIVE_INFINITY)],
    ['a score that is NaN', claim(Number.NaN)],
    ['a score that is a string', claim('80')],
    ['another game', claim(80, 'tetris')],
  ])('refuses %s as unknown, leaving the session open and nothing paid', (_name, action) => {
    const open = opened(make(), start)
    const refused = core.applyResult(open, action as unknown as Action)
    expect(refused.result).toBe('unknown')
    expect(refused.state).toBe(open)
  })

  it('reads the score and ignores a band beside it, so a client cannot choose one', () => {
    const open = opened(make(), start)
    const lying = { type: 'claimOfflineGame', gameId: GAME, score: 80, band: 'bad' } as unknown as Action
    expect(core.applyResult(open, lying).state).toEqual(core.applyResult(open, claim(80)).state)
    expect(core.applyResult(open, lying).state).not.toEqual(core.applyResult(open, claim(0)).state)
  })

  it('is refused in the cooldown, with the session left for the host to end, and pays nothing', () => {
    const open = opened(make(), start)
    const waiting = deepFreeze({ ...open, minigameReadyAt: open.time + 5 })
    const refused = core.applyResult(waiting, claim(bandScore(core, 'perfect')))
    expect(refused.result).toBe('cooldown')
    expect(refused.state).toBe(waiting)
    expect(refused.state.offlineSession).not.toBeNull()
  })

  it('is deterministic: the same open session and score pay the same', () => {
    const open = opened(make(), start)
    expect(core.applyResult(open, claim(30)).state).toEqual(core.applyResult(open, claim(30)).state)
  })
})

describe('ending a session unfinished (Story 9.6)', () => {
  it.each([
    ['welcomeBack', startWelcome, () => returned()],
    ['beforeYouGo', startBoost, () => playing()],
  ] as const)('pays nothing and starts no cooldown on the %s route', (_route, start, make) => {
    const before = make()
    const open = opened(before, start)
    const { state, result } = core.applyResult(open, { type: 'endOfflineGame' })
    expect(result).toBe('ok')
    expect(state.offlineSession).toBeNull()
    expect(state.cash).toBe(before.cash)
    expect(state.minigameReadyAt).toBe(before.minigameReadyAt)
    expect(state.beforeYouGo).toBe(before.beforeYouGo)
    expect(state.welcomeBack).toBe(before.welcomeBack)
    // The seed was spent: only the open advances the stream (as for a customer's session).
    expect(state.rng).toEqual(open.rng)
  })

  it('is noSession with none open', () => {
    const s = playing()
    expect(core.applyResult(s, { type: 'endOfflineGame' })).toEqual({ state: s, result: 'noSession' })
  })
})

describe('the shared cooldown (Story 9.6, AC 3)', () => {
  const routes = ['customer', 'welcomeBack', 'beforeYouGo'] as const
  // A customer is present and a welcome-back offer waits, so every route has something to claim.
  const everything = (): GameState => deepFreeze({ ...visited(), welcomeBack: returned().welcomeBack })

  it.each(routes.flatMap((first) => routes.filter((r) => r !== first).map((other) => [first, other] as const)))(
    'a %s claim puts the %s route in the cooldown until MINIGAME_COOLDOWN has passed',
    (first, other) => {
      const claimed = claimThrough(core, everything(), first, 'good')
      expect(claimed.result).toBe('ok')
      expect(claimed.state.minigameReadyAt).toBe(claimed.state.time + MINIGAME_COOLDOWN)
      const blocked = claimThrough(core, claimed.state, other, 'good')
      expect(blocked.result).toBe('cooldown')
      expect(blocked.state).toBe(claimed.state)
      const later = deepFreeze({ ...claimed.state, time: claimed.state.minigameReadyAt })
      expect(claimThrough(core, later, other, 'good').result).toBe('ok')
    },
  )

  it.each(routes)('is one field: a %s claim sets minigameReadyAt to now plus MINIGAME_COOLDOWN', (route) => {
    const claimed = claimThrough(core, everything(), route, 'bad')
    expect(claimed.result).toBe('ok')
    expect(claimed.state.minigameReadyAt).toBe(claimed.state.time + MINIGAME_COOLDOWN)
  })

  it('is not started by closing a session unfinished, on either offline route', () => {
    const state = everything()
    for (const route of ['welcomeBack', 'beforeYouGo'] as const) {
      const closed = core.applyResult(opened(state, { type: 'startOfflineGame', route, gameId: GAME }), {
        type: 'endOfflineGame',
      })
      expect(closed.state.minigameReadyAt).toBe(state.minigameReadyAt)
    }
  })
})

describe('one session at a time across the three routes (Story 9.6, deferred entry from 9.5)', () => {
  it('refuses a customer start while an offline session is open, so a claim can never block the game that is open', () => {
    const open = opened(deepFreeze({ ...visited(), welcomeBack: returned().welcomeBack }))
    const refused = core.applyResult(open, { type: 'startCustomerGame', gameId: GAME })
    expect(refused.result).toBe('inSession')
    expect(refused.state).toBe(open)
  })

  it('leaves the customer to leave and be served while an offline session is open', () => {
    const open = opened(deepFreeze({ ...visited(), welcomeBack: returned().welcomeBack }))
    expect(core.applyResult(open, { type: 'serveCustomer' }).result).toBe('ok')
    expect(core.applyResult(open, { type: 'dismissCustomer' }).result).toBe('ok')
  })

  it('does not let an offline claim pay on the strength of a customer session', () => {
    const held = core.applyResult(visited(), { type: 'startCustomerGame', gameId: GAME }).state
    expect(core.applyResult(held, claim(80))).toEqual({ state: held, result: 'noSession' })
  })

  it('does not let a customer claim pay on the strength of an offline session', () => {
    const open = opened(deepFreeze({ ...visited(), welcomeBack: returned().welcomeBack }))
    const refused = core.applyResult(open, { type: 'claimCustomerGame', gameId: GAME, score: 80 })
    expect(refused.result).toBe('noSession')
    expect(refused.state).toBe(open)
  })
})

describe('what a session survives, and what ends it (Story 9.6)', () => {
  it('is cleared by a settle that replaces the welcome-back offer it was opened for', () => {
    const open = opened(returned())
    const away = core.settleOffline(open, 3600)
    expect(away.state.welcomeBack).not.toBe(open.welcomeBack)
    expect(away.state.offlineSession).toBeNull()
  })

  it('is kept by a settle that is too short to make an offer, and that leaves the old one in place', () => {
    const open = opened(returned())
    const away = core.settleOffline(open, WELCOME_BACK_MIN_SECONDS - 1)
    expect(away.state.welcomeBack).toBe(open.welcomeBack)
    expect(away.state.offlineSession).toEqual(open.offlineSession)
  })

  it('keeps a boost session through any settle: nothing the boost needs is replaced', () => {
    const open = opened(playing(), startBoost)
    expect(core.settleOffline(open, 3600).state.offlineSession).toEqual(open.offlineSession)
  })

  it('is kept by a settle that moved nothing (no time away)', () => {
    const open = opened(returned())
    expect(core.settleOffline(open, 0).state.offlineSession).toEqual(open.offlineSession)
  })

  it('is never saved: the payload has no key for it and a load starts with none', () => {
    const open = opened(returned())
    expect(open.offlineSession).not.toBeNull()
    const envelope = JSON.parse(core.save.encode(open, META)) as { payload: Record<string, unknown> }
    expect(Object.keys(envelope.payload)).not.toContain('offlineSession')
    expect(core.save.decode(JSON.stringify(envelope)).state.offlineSession).toBeNull()
  })
})

describe('no action takes a band (Story 9.6, AC 4)', () => {
  it.each(['claimWelcomeBack', 'claimBeforeYouGo'])('has no %s action any more: it is an unknown action', (type) => {
    expect(() => core.apply(returned(), { type, band: 'perfect' } as unknown as Action)).toThrow(/unknown action/)
  })
})
