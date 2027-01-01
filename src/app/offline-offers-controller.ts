import { ZERO, gt, mul, fromNumber } from '../core/big/index.ts'
import type { Big } from '../core/big/index.ts'
import type { Action, GameState, OfflineRoute, OfflineSummary } from '../core/index.ts'
import type { RegistryEntry } from '../minigames/registry.ts'
import type { Store } from '../runtime/store.ts'
import type { OfflineOffer, OfflineOffersProps, WelcomeBackNoticeProps } from '../ui/OfflineOffers.tsx'
import type { WelcomeBackDialogProps } from '../ui/WelcomeBack.tsx'
import { createChannel } from './channel.ts'
import type { MiniGameController } from './minigame-controller.ts'

export type OfflineOffersControllerDeps = {
  readonly store: Pick<Store, 'getSnapshot' | 'subscribe'>
  readonly dispatch: (action: Action) => void
  readonly redraw: () => void
  // The game closing takes its button with it, so focus goes to the region of the offer that was played (WCAG 2.4.3): the
  // welcome-back offer sits in the offers region, the before-you-go one in the Upgrades tab (Story 10.3).
  // `from` is 'dialog' when the offer was played from the welcome-back dialog, which then takes focus back (Story 10.5).
  readonly focusRegion: (route: OfflineRoute, from?: 'dialog') => void
  // Closing the welcome-back dialog removes the button that held focus, so focus goes to Click Grill Master (WCAG 2.4.3).
  readonly focusPlay: () => void
  // The numbers the offer lines quote, from the balance config, so a line says what the core will pay.
  readonly balance: {
    readonly OFFLINE_CAP_HOURS: number
    readonly OFFLINE_RATE: number
    readonly BEFORE_YOU_GO_CAP_HOURS: number
    readonly BEFORE_YOU_GO_RATE: number
    readonly MINIGAME_REWARD_CAP: number
  }
  readonly topFraction: number
  readonly miniGame: Pick<MiniGameController, 'isOpen' | 'open' | 'close' | 'onOpenChange'>
  readonly game: RegistryEntry
  readonly formatCash: (cash: Big) => string
  // The core's table, so the announcement names the band the core paid by.
  readonly bandOf: (gameId: string, score: number) => string
}

const NOT_PAID = 'Nothing was paid.'
// The tabs are Map, Upgrades, Shares, Achievements and Settings: Franchise upgrades are bought in the Shares tab.
const SPEND = 'Spend your Shares on Franchise upgrades in the Shares tab.'
const NO_X2 = 'You earned no Cash, so there is no x2 to claim.'
const CHANGED = `Your offer changed while the game was open. Sausage Catch closed and ${NOT_PAID.toLowerCase()}`

// Two decimals at most, without a trailing zero: 10.56, not 10.559999999999999.
const shown = (n: number): string => String(Number(n.toFixed(2)))
const signedEffect = (n: number, magnitude = shown(Math.abs(n))): string =>
  n === 0 ? '0' : `${n > 0 ? '+' : '−'}${magnitude === '0' ? '<0.01' : magnitude}`

const optionalLines = (summary: OfflineSummary, spendable: boolean): readonly string[] => {
  const lines: string[] = []
  const event = summary.departureEvent
  if (event !== null) {
    const actual = event.shareAtDeparture * 100
    const quiet = summary.shareBefore * 100
    const printedGap = Number(shown(actual)) - Number(shown(quiet))
    // Match the gap to the displayed shares even when each share rounds in a different direction.
    const magnitude = shown(Math.abs(printedGap))
    const share = signedEffect(printedGap || event.shareAtDeparture - summary.shareBefore, magnitude)
    const unit = magnitude === '1' ? 'point' : 'points'
    const cash = event.cashPercent === null ? '' : `Cash earned: ${signedEffect(event.cashPercent)}%. `
    lines.push(
      `Rival event when you left: ${event.name}, which ended while you were away. ${cash}` +
        `Market share when you left: ${share} ${unit}, not counted in the figures above.`,
    )
  }
  if (spendable) lines.push(SPEND)
  return lines
}

const plural = (n: number, unit: string): string => `${n} ${unit}${n === 1 ? '' : 's'}`
// Whole hours and minutes, the largest unit that says it plainly: 8 hours, 1 hour 5 minutes, 45 minutes, 30 seconds.
const duration = (seconds: number): string => {
  const total = Math.round(seconds)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  if (hours > 0) return minutes === 0 ? plural(hours, 'hour') : `${plural(hours, 'hour')} ${plural(minutes, 'minute')}`
  if (minutes > 0) return plural(minutes, 'minute')
  return plural(total, 'second')
}

// Shows the two offline offers and plays them in the mini-game host (Story 9.6). It asks the core to open a session, opens the
// host with that session's seed in claim mode, and hands the finished score to the core as a game and a score, never a band.
// It reads the state, not the outbox, so an offer already pending when the shell is built is shown too.
export const createOfflineOffersController = ({
  store,
  dispatch,
  redraw,
  focusRegion,
  focusPlay,
  balance,
  topFraction,
  miniGame,
  game,
  formatCash,
  bandOf,
}: OfflineOffersControllerDeps) => {
  const sessionOf = (state: GameState) => state.offlineSession
  // Empty until `start`, so the region is in the page before its first message (Story 10.6).
  const said = createChannel()
  // Why a claim was refused, kept until the host closes after it, so closing does not replace the explanation.
  let refusal: string | null = null
  // True only while a claim's dispatch runs, so the session vanishing because it was paid is not taken for the game being taken away.
  let claiming = false
  // The welcome-back offer the open session started with: a different one by the time it is taken away is read out in full.
  let openedWith = store.getSnapshot().state.welcomeBack
  let held = sessionOf(store.getSnapshot().state)
  // A Shares-only absence (issue 152): no record exists for it, so it is kept here and never saved. A reload cannot bring it
  // back, and the core credited the absence once before it got here. `started` keeps a boot-time notice quiet until the first draw.
  let notice: OfflineSummary | null = null
  let started = false

  const hasSpendableShares = (shares: Big) => formatCash(shares) !== '0'
  let arrival: { summary: OfflineSummary; head: string; spendable: boolean; seq: number } | null = null
  const sayArrival = (summary: OfflineSummary, head: string, spendable: boolean) => {
    said.say([head, ...optionalLines(summary, spendable)].join(' '))
    arrival = { summary, head, spendable, seq: said.seq }
  }
  const sayRecord = (state: GameState, record: NonNullable<GameState['welcomeBack']>, prefix = '') =>
    sayArrival(record.summary, `${prefix}${welcome(state)!.text}`, hasSpendableShares(state.shares))

  const sayChanged = (state: GameState) => {
    const record = state.welcomeBack
    if (record !== null && record !== openedWith && !record.claimed) {
      sayRecord(state, record, `${CHANGED} `)
    } else {
      said.say(CHANGED)
    }
  }

  let seenShares = store.getSnapshot().state.shares
  const refreshSpendLine = (state: GameState) => {
    const previous = seenShares
    seenShares = state.shares
    const summary = state.welcomeBack?.summary ?? notice
    if (summary === null || previous === seenShares) return false
    const spendable = hasSpendableShares(seenShares)
    if (spendable === hasSpendableShares(previous)) return false
    // A claim or refusal can replace the arrival in the live region while the summary is still visible.
    if (arrival?.summary === summary && arrival.seq === said.seq && arrival.spendable !== spendable) {
      sayArrival(summary, arrival.head, spendable)
    }
    return true
  }

  const boostLine = (fraction: number): string => {
    const strength = balance.MINIGAME_REWARD_CAP * fraction
    const rate = shown((balance.OFFLINE_RATE + balance.BEFORE_YOU_GO_RATE * strength) * 100)
    const hours = shown(balance.OFFLINE_CAP_HOURS + balance.BEFORE_YOU_GO_CAP_HOURS * strength)
    return `${rate}% of your income for up to ${plural(Number(hours), 'hour')}`
  }

  // Why the core left things as they were, read from the state it left, as the customer's controller reads the cooldown.
  const reasonFor = (state: GameState, route: OfflineRoute): string | null => {
    if (state.customer?.session !== undefined) return 'Finish the customer’s game first.'
    if (route === 'welcomeBack') {
      const offer = state.welcomeBack
      if (offer === null) return 'There is no welcome-back offer to claim.'
      if (offer.claimed) return 'The welcome-back bonus is already claimed.'
      if (!gt(offer.summary.cashEarned, ZERO)) return 'Your welcome-back earned no Cash, so there is nothing to claim.'
    } else if (state.beforeYouGo !== null) {
      return 'A before-you-go boost is already waiting for your next absence.'
    }
    const wait = state.minigameReadyAt - state.time
    if (wait > 0) return `Sausage Catch is resting. Try again in ${plural(Math.ceil(wait), 'second')}.`
    return null
  }

  let seenOffer = store.getSnapshot().state.welcomeBack
  let seenBoost = store.getSnapshot().state.beforeYouGo
  const arrived = (state: GameState) => {
    const offer = state.welcomeBack
    const changed = offer !== seenOffer || state.beforeYouGo !== seenBoost
    if (offer !== seenOffer && offer !== null && !offer.claimed) {
      // The latest absence wins, and its record carries its own Shares line: the older notice must not resurface after it.
      notice = null
      sayRecord(state, offer)
    }
    seenOffer = offer
    seenBoost = state.beforeYouGo
    return changed
  }

  // The whole seconds of the wait the Play buttons were last drawn with: the text redraws once a second, and no more.
  const waitOf = (state: GameState): number | null =>
    state.minigameReadyAt > state.time ? Math.ceil(state.minigameReadyAt - state.time) : null
  let waited = waitOf(store.getSnapshot().state)

  const stopListening = store.subscribe(() => {
    const state = store.getSnapshot().state
    const waitNow = waitOf(state)
    const waitChanged = waitNow !== waited
    waited = waitNow
    const arrivalChanged = arrived(state)
    const spendChanged = refreshSpendLine(state)
    const redrawNeeded = arrivalChanged || spendChanged || waitChanged
    const now = sessionOf(state)
    const was = held
    held = now
    if (was === null || now !== null || claiming) {
      if (redrawNeeded && !claiming) redraw()
      return
    }
    // The offer was taken away while the game was open (a settle replaced it): a claim for it can never be paid.
    if (miniGame.isOpen()) {
      miniGame.close()
      sayChanged(state)
      redraw()
    }
  })

  miniGame.onOpenChange((isOpen) => {
    if (isOpen) {
      // The same words twice are no change to a polite live region, so a second close would go unread.
      if (sessionOf(store.getSnapshot().state) !== null) {
        said.clear()
        redraw()
      }
      return
    }
    if (sessionOf(store.getSnapshot().state) === null) {
      // The session went before the host closed: an old refusal must not be read out at the next close.
      refusal = null
      return
    }
    dispatch({ type: 'endOfflineGame' })
    said.say(refusal ?? `Sausage Catch closed. ${NOT_PAID}`)
    refusal = null
    redraw()
  })

  const claim = (route: OfflineRoute, claimed: { readonly gameId: string; readonly score: number }) => {
    refusal = null
    claiming = true
    try {
      dispatch({ type: 'claimOfflineGame', gameId: claimed.gameId, score: claimed.score })
    } finally {
      claiming = false
    }
    const after = store.getSnapshot().state
    held = sessionOf(after)
    // The core pays and ends the session in one change, so a session still there means it refused. One that is gone with
    // nothing paid is a settle that landed first (the dispatch catches the clock up), which replaced the offer under the game.
    const paid =
      route === 'welcomeBack'
        ? after.welcomeBack?.claimed === true && after.welcomeBack.bonus !== null
        : after.beforeYouGo !== null
    if (held === null && !paid) {
      sayChanged(after)
      redraw()
      return
    }
    if (held === null) {
      const band = bandOf(claimed.gameId, claimed.score)
      const head = `Sausage Catch (${band}, score ${claimed.score}): `
      said.say(
        route === 'welcomeBack'
          ? `${head}you claimed ${formatCash(after.welcomeBack!.bonus!)} more Cash from your welcome-back.`
          : `${head}your next absence will earn ${boostLine(after.beforeYouGo!.fraction)}.`,
      )
      redraw()
      return
    }
    refusal = `${reasonFor(after, route) ?? 'The claim was refused.'} ${NOT_PAID}`
    said.say(refusal)
    redraw()
  }

  const play = (route: OfflineRoute, from?: 'dialog') => () => {
    // The buttons are not drawn while a game is open; this is a press that raced the draw. Asking would answer `inSession`
    // and the host would open on the session that is already there.
    if (sessionOf(store.getSnapshot().state) !== null) {
      said.say('Finish the game that is open first.')
      redraw()
      return
    }
    openedWith = store.getSnapshot().state.welcomeBack
    dispatch({ type: 'startOfflineGame', route, gameId: game.game.id })
    const state = store.getSnapshot().state
    const session = sessionOf(state)
    held = session
    if (session === null) {
      said.say(reasonFor(state, route) ?? `Sausage Catch could not start. ${NOT_PAID}`)
      redraw()
      // A refusal can take the offer away (it was claimed, or a boost now waits), and its button with it.
      const offer =
        route === 'welcomeBack'
          ? state.welcomeBack === null
            ? null
            : from === 'dialog'
              ? dialogOffer(state)
              : welcome(state)
          : boost(state, from)
      if (offer === null || !offer.canPlay) focusRegion(route, from)
      return
    }
    try {
      miniGame.open(game, {
        seed: session.seed,
        rewards: 'claim',
        // The offers are not drawn while the game is open, so focus goes to the region of the offer that was played (WCAG 2.4.3).
        returnFocus: () => (from === undefined ? focusRegion(route) : focusRegion(route, from)),
        onClaim: (claimed) => claim(route, claimed),
      })
    } catch (error) {
      // The core holds a session no host will end (another session is open, or the seed was refused), and with no buttons
      // drawn the offers would be stuck.
      // Ending it here is not "the offer was taken away": `held` is cleared first, so the listener does not close a game
      // this controller never opened (a debug test game holds the host when open throws).
      held = null
      if (sessionOf(store.getSnapshot().state) !== null) dispatch({ type: 'endOfflineGame' })
      held = sessionOf(store.getSnapshot().state)
      said.say(`Sausage Catch could not open. ${NOT_PAID}`)
      redraw()
      throw error
    }
  }

  // The wait is text the Play button is described by, so it is known before the button is pressed (Story 10.6, WCAG 3.3.2).
  const waitText = (state: GameState): string => {
    const wait = state.minigameReadyAt - state.time
    return wait > 0 ? `Sausage Catch is resting. Try again in ${plural(Math.ceil(wait), 'second')}.` : ''
  }
  const withWait = (state: GameState, offer: OfflineOffer): OfflineOffer =>
    offer.canPlay ? { ...offer, cooldown: waitText(state) } : offer

  const welcome = (state: GameState): OfflineOffer | null => {
    const offer = state.welcomeBack
    if (offer === null) return null
    const { awaySeconds, creditedSeconds, cashEarned, capped } = offer.summary
    const head =
      `Welcome back. You were away ${duration(awaySeconds)}` +
      (gt(cashEarned, ZERO)
        ? ` and earned ${formatCash(cashEarned)} Cash.`
        : ', but earned no Cash, so there is nothing to claim.')
    const counted = capped && gt(cashEarned, ZERO) ? ` Only the first ${duration(creditedSeconds)} counted.` : ''
    const base = {
      label: 'Play Sausage Catch to claim the welcome-back bonus',
      cooldown: '',
      onPlay: play('welcomeBack'),
    }
    if (!gt(cashEarned, ZERO)) return { ...base, text: head, canPlay: false }
    if (offer.claimed)
      return {
        ...base,
        text: `${head}${counted} You claimed ${formatCash(offer.bonus!)} more with Sausage Catch.`,
        canPlay: false,
      }
    const best = mul(cashEarned, fromNumber(balance.MINIGAME_REWARD_CAP * topFraction))
    return withWait(state, {
      ...base,
      text: `${head}${counted} Play Sausage Catch to claim up to ${formatCash(best)} more.`,
      canPlay: true,
    })
  }

  const boost = (state: GameState, from?: 'dialog'): OfflineOffer => {
    const base = {
      label: 'Play Sausage Catch for a before-you-go boost',
      cooldown: '',
      onPlay: play('beforeYouGo', from),
    }
    if (state.beforeYouGo !== null)
      return {
        ...base,
        text: `Your before-you-go boost is waiting for your next absence: ${boostLine(state.beforeYouGo.fraction)}.`,
        canPlay: false,
      }
    const plain = `${shown(balance.OFFLINE_RATE * 100)}% for ${plural(Number(shown(balance.OFFLINE_CAP_HOURS)), 'hour')}`
    return withWait(state, {
      ...base,
      text: `Before you go: play Sausage Catch to lift what you earn while you are away, by your score. At best you earn ${boostLine(topFraction)}, instead of ${plain}. It counts for your next absence only.`,
      canPlay: true,
    })
  }

  const summaryLines = (summary: OfflineSummary, spendable: boolean, includeCash = true): readonly string[] => {
    const { awaySeconds, creditedSeconds, capped, cashEarned, sharesEarned, shareBefore, shareAfter } = summary
    const lines = [
      `You were away ${duration(awaySeconds)}.`,
      `Time credited: ${duration(creditedSeconds)}.`,
      capped
        ? `The offline cap was hit, so only the first ${duration(creditedSeconds)} counted.`
        : 'The offline cap was not hit.',
    ]
    // Owner decision (PR #164, 2027-01-01): the notice's no-x2 line already explains the zero Cash credit.
    if (includeCash) lines.push(`Cash earned: ${formatCash(cashEarned)}.`)
    lines.push(`Shares earned: ${formatCash(sharesEarned)}.`)
    if (gt(summary.boostCashEarned, ZERO) || gt(summary.boostSharesEarned, ZERO))
      lines.push(
        `Your before-you-go boost added ${formatCash(summary.boostCashEarned)} Cash and ${formatCash(summary.boostSharesEarned)} Shares.`,
      )
    // The record's `shareBefore` is measured without a running rival event, so it can differ from what the player last saw. The
    // gap is taken from the figures as printed, so the sentence cannot say "was 50% and is still 49.99%".
    const before = shown(shareBefore * 100)
    const after = shown(shareAfter * 100)
    const gap = shown(Number(before) - Number(after))
    lines.push(
      `Your market share was ${before}% when you left and ` +
        (Number(gap) <= 0
          ? `is still ${after}%, so the rival did not pull ahead.`
          : `is ${after}% now, so the rival pulled ahead by ${gap} ${gap === '1' ? 'point' : 'points'}.`),
    )
    return [...lines, ...optionalLines(summary, spendable)]
  }

  const dialogOffer = (state: GameState): OfflineOffer => {
    const record = state.welcomeBack!
    const { cashEarned } = record.summary
    const base = {
      label: 'Play Sausage Catch to claim the welcome-back bonus',
      cooldown: '',
      onPlay: play('welcomeBack', 'dialog'),
    }
    if (!gt(cashEarned, ZERO))
      return { ...base, text: 'Your welcome-back earned no Cash, so there is nothing to claim.', canPlay: false }
    if (record.claimed)
      return { ...base, text: `You claimed ${formatCash(record.bonus!)} more Cash with Sausage Catch.`, canPlay: false }
    const best = mul(cashEarned, fromNumber(balance.MINIGAME_REWARD_CAP * topFraction))
    return withWait(state, {
      ...base,
      text: `Play Sausage Catch to claim up to ${formatCash(best)} more Cash. Closing this window gives it up.`,
      canPlay: true,
    })
  }

  const close = () => {
    dispatch({ type: 'dismissWelcomeBack' })
    const after = store.getSnapshot().state
    if (after.welcomeBack === null) {
      // The arrival announcement quoted an offer that is gone.
      said.clear()
      if (notice !== null) {
        sayNotice(after, notice)
        redraw()
        return
      }
      redraw()
      focusPlay()
      return
    }
    // Only the open game can refuse it (the core says `inSession`); the record stays and the offers come back with the game.
    said.say(
      sessionOf(after) !== null ? 'Finish the game that is open first.' : 'The welcome-back could not be closed.',
    )
    redraw()
  }

  const sayNotice = (state: GameState, summary: OfflineSummary) =>
    sayArrival(
      summary,
      `Welcome back. You were away ${duration(summary.awaySeconds)} and earned ${formatCash(summary.sharesEarned)} Shares, but no Cash, so there is no x2 to claim.`,
      hasSpendableShares(state.shares),
    )

  const closeNotice = () => {
    notice = null
    said.clear()
    redraw()
    focusPlay()
  }

  const noticeProps = (state: GameState): WelcomeBackNoticeProps | null =>
    notice === null || state.welcomeBack !== null
      ? null
      : {
          lines: [...summaryLines(notice, hasSpendableShares(state.shares), false), NO_X2],
          playing: sessionOf(state) !== null,
          onClose: closeNotice,
        }

  const dialog = (state: GameState): WelcomeBackDialogProps | null =>
    state.welcomeBack === null
      ? null
      : {
          lines: summaryLines(state.welcomeBack.summary, hasSpendableShares(state.shares)),
          offer: dialogOffer(state),
          boost: boost(state, 'dialog'),
          playing: sessionOf(state) !== null,
          onClose: close,
        }

  return {
    // A second mount replaces this controller, which must then stop listening to the store (Story 10.1).
    dispose: stopListening,
    // Called once the first screen has drawn: an offer already pending is announced then, not drawn into the region.
    start: () => {
      started = true
      const first = store.getSnapshot().state
      if (first.welcomeBack === null && notice !== null) {
        sayNotice(first, notice)
        redraw()
        return
      }
      if (first.welcomeBack === null || first.welcomeBack.claimed) return
      sayRecord(first, first.welcomeBack)
      redraw()
    },
    // The runtime's word that an absence earned Shares and no Cash. A newer notice replaces one not yet dismissed (its Shares are
    // already credited); an older record keeps the dialog and is announced instead, the notice following its Close.
    showNotice: (summary: OfflineSummary) => {
      if (formatCash(summary.sharesEarned) === '0') return
      notice = summary
      const state = store.getSnapshot().state
      if (!started || state.welcomeBack !== null) return
      sayNotice(state, summary)
      redraw()
    },
    props: (): OfflineOffersProps => {
      const state = store.getSnapshot().state
      return {
        announcement: said.text,
        announcementSeq: said.seq,
        playing: sessionOf(state) !== null,
        welcomeBack: welcome(state),
        beforeYouGo: boost(state),
        dialog: dialog(state),
        notice: noticeProps(state),
      }
    },
  }
}

// What the offers quote, from the shipped config: the balance numbers and the best band's fraction (the largest, whatever the
// order of the table). main.ts builds the controller from this, and a test pins it to what the core pays.
export const offerFigures = (
  balance: OfflineOffersControllerDeps['balance'],
  minigames: readonly { readonly id: string; readonly bands: readonly { readonly bandFraction: number }[] }[],
  gameId: string,
): Pick<OfflineOffersControllerDeps, 'balance' | 'topFraction'> => {
  const game = minigames.find((g) => g.id === gameId)
  if (game === undefined) throw new Error(`no mini-game "${gameId}" in the config`)
  return { balance, topFraction: Math.max(...game.bands.map((b) => b.bandFraction)) }
}
