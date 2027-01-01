import { fromNumber } from '../core/big/index.ts'
import type { Big } from '../core/big/index.ts'
import { GRILL_MASTER_ID } from '../core/index.ts'
import type { Action, ApplyResult, BuyAmount, GameState } from '../core/index.ts'
import type { GameConfig } from '../core/config/index.ts'
import type { Store } from '../runtime/store.ts'
import { effectOf, equipmentRows, shownNumber, wonNote } from '../ui/play.ts'
import { createChannel } from './channel.ts'
import type { PlayProps } from '../ui/play.ts'

export type PlayControllerDeps = {
  readonly store: Pick<Store, 'getSnapshot' | 'subscribe'>
  // The core's own result, so a click the cap ignored and a buy the Cash did not cover can be told apart.
  readonly dispatch: (action: Action) => ApplyResult
  readonly buyAction: (item: string) => Action
  // Null when bulk-buy is locked and nothing changed.
  readonly cycleBuyAmount: () => BuyAmount | null
  readonly config: Pick<GameConfig, 'items' | 'events' | 'regions' | 'franchise' | 'achievements'>
  readonly format: (value: Big) => string
  // The same figure as words, for what is spoken (Story 10.6); absent means `format`.
  readonly say?: (value: Big) => string
  readonly redraw: () => void
  // Move on removes the button that held focus, so the screen puts it on the location region (WCAG 2.4.3).
  readonly focusStatus: () => void
  // Closing the end-of-slice dialog removes the button that held focus, so the screen puts it on Click Grill Master (WCAG 2.4.3).
  readonly focusPlay: () => void
  // A purchase that reaches its top level removes its own button, so the screen puts focus on the tab panel (WCAG 2.4.3).
  readonly focusPanel?: () => void
}

const TOO_FAST = 'You are clicking too fast, so that click did not count.'
const TOO_FAST_SHORT = 'Too fast: that click did not count.'
const NOT_COUNTED = 'That click could not be counted.'
// "cart" is a note about the departing cart's Cash or purchase attempt, and a successful Move on clears it. "persistent" outlives
// the move because what it reports (dividend and Night Shift levels, Shares, the buy amount) survives it.
type FeedbackScope = 'cart' | 'persistent'

// It reads the game's state, not the outbox, because a rival event that Move on ends has no event of its own to tell it.
export const createPlayController = ({
  store,
  dispatch,
  buyAction,
  cycleBuyAmount,
  config,
  format,
  say = format,
  redraw,
  focusStatus,
  focusPlay,
  focusPanel = () => {},
}: PlayControllerDeps) => {
  let sequence = 0
  let feedback: PlayProps['feedback'] = null
  const saidAction = createChannel()
  // The scope of the last message said on the shared `saidAction` channel only: a later message replaces the earlier one's scope.
  let actionScope: FeedbackScope = 'persistent'
  const saidEvent = createChannel()
  const saidBoost = createChannel()
  const saidLocation = createChannel()
  const saidAchievement = createChannel()
  let keptPlaying = false
  let unlockedNow: readonly string[] = []
  let handlingMoveOn = false
  // The tabs show their last purchase message as text; it is spoken through the one play region above the tabs, which is in the
  // page whichever tab is open (Story 10.6).
  let upgradeNote: { text: string; scope: FeedbackScope } | undefined
  let sharesNote = ''

  const sayAction = (text: string, scope: FeedbackScope) => {
    actionScope = scope
    saidAction.say(text)
  }

  // Only `ok` and `maxed` are persistent: the level is kept across a move. Any other result is a refusal about the cart's Cash.
  const sayUpgrade = (text: string, result: ApplyResult) => {
    const scope = result === 'ok' || result === 'maxed' ? 'persistent' : 'cart'
    upgradeNote = { text, scope }
    sayAction(text, scope)
  }

  const endIds = new Map(
    config.achievements.filter((a) => a.condition.kind === 'endOfSlice').map((a) => [a.id, a.name]),
  )

  const eventName = (id: string) => config.events.find((e) => e.id === id)?.name ?? id
  const itemName = (id: string) =>
    id === GRILL_MASTER_ID ? 'Grill Master' : (config.items.find((i) => i.id === id)?.name ?? id)
  const place = (region: number, location: number) => config.regions[region]?.locations[location]
  const franchiseName = (id: string) => config.franchise.find((f) => f.id === id)?.name ?? id
  const levelOf = (state: GameState, id: string) =>
    id === GRILL_MASTER_ID ? state.grillMaster : (state.owned[id] ?? 0)
  const started = (event: NonNullable<GameState['activeEvent']>) =>
    `${eventName(event.id)} has started: ${effectOf(event.target, event.multiplier)}. Click Grill Master to counter it.`

  const announceArrival = (before: GameState, now: GameState) => {
    if (now.region === before.region && now.location === before.location) return false
    const here = place(now.region, now.location)
    if (here === undefined) return false
    saidLocation.say(`You have moved on to ${here.name}. You now face ${here.rivalName}.`)
    return true
  }

  // Every live region starts empty, so the first message is a change a screen reader announces. No event is saved, so
  // `seen` has none running and nothing needs announcing at construction.
  let seen = store.getSnapshot().state

  const stopListening = store.subscribe(() => {
    const before = seen
    const now = store.getSnapshot().state
    seen = now
    let changed = false
    const was = before.activeEvent
    const is = now.activeEvent
    if (was?.id !== is?.id || was?.startedAt !== is?.startedAt) {
      if (is !== null) saidEvent.say(started(is))
      else if (was !== null)
        saidEvent.say(
          now.eventsCountered > before.eventsCountered
            ? `${eventName(was.id)} was countered.`
            : `${eventName(was.id)} has ended.`,
        )
      changed = true
    }
    // A boost that is replaced by another is not an end; the serve announces the new one.
    if (before.customerBoost !== null && now.customerBoost === null) {
      saidBoost.say('The Food critic boost has ended.')
      changed = true
    } else if (before.customerBoost === null && now.customerBoost !== null) {
      // The ended note would otherwise sit beside the next boost until it ended too.
      saidBoost.clear()
      changed = true
    }
    if (before.win === null && now.win !== null) {
      saidLocation.say(wonNote(config, now))
      changed = true
    }
    // Dispatch publishes synchronously. onMoveOn can announce arrival once it knows the move applied and has cleared old feedback.
    if (!handlingMoveOn && announceArrival(before, now)) changed = true
    const fresh = [...endIds].filter(([id]) => now.achievements.includes(id) && !before.achievements.includes(id))
    if (fresh.length > 0) {
      unlockedNow = [...unlockedNow, ...fresh.map(([, name]) => name)]
      changed = true
    }
    // What the loaded game already held is not in `before`'s difference, so a load announces nothing (its unlocks are retroactive).
    const unlocked = now.achievements.filter((id) => !before.achievements.includes(id))
    if (unlocked.length > 0) {
      saidAchievement.say(unlockedText(unlocked))
      changed = true
    }
    // onMoveOn always redraws after it has cleared the departing cart's notes, so a frame here would show the old cart without
    // the arrival note.
    if (changed && !handlingMoveOn) redraw()
  })

  const nameOfAchievement = (id: string) => config.achievements.find((a) => a.id === id)?.name ?? id
  const unlockedText = (ids: readonly string[]): string => {
    const names = ids.map(nameOfAchievement)
    const head =
      names.length === 1
        ? `Achievement unlocked: ${names[0]}.`
        : `Achievements unlocked: ${names.slice(0, -1).join(', ')} and ${names.at(-1)}.`
    // The Buy amount control appears in Settings the moment this arrives: say so, or a screen reader never learns of it.
    const bulk = ids.some((id) => config.achievements.find((a) => a.id === id)?.unlock === 'bulk-buy')
    const ended = ids.some((id) => endIds.has(id))
    // The end-of-slice dialog may not take focus (the player is typing or playing), so its arrival is said here too.
    return `${head}${bulk ? ' Bulk-buy is unlocked: choose a Buy amount in the Settings tab.' : ''}${ended ? ' Phase 1 ends here.' : ''}`
  }

  const buy = (item: string) => {
    const name = itemName(item)
    const before = levelOf(store.getSnapshot().state, item)
    const result = dispatch(buyAction(item))
    if (result === 'ok') {
      const level = levelOf(store.getSnapshot().state, item)
      const bought = level - before
      sayAction(
        `Bought ${bought > 1 ? `${say(fromNumber(bought))} ` : ''}${name}. Now level ${say(fromNumber(level))}.`,
        'cart',
      )
    } else
      sayAction(result === 'insufficient' ? `Not enough Cash to buy ${name}.` : `${name} could not be bought.`, 'cart')
    redraw()
  }

  return {
    // A second mount replaces this controller, which must then stop listening to the store.
    dispose: stopListening,
    props: (): PlayProps => ({
      feedback,
      actionNote: saidAction.text,
      eventNote: saidEvent.text,
      boostNote: saidBoost.text,
      locationNote: saidLocation.text,
      upgradeNote: upgradeNote?.text ?? '',
      sharesNote,
      achievementNote: saidAchievement.text,
      seq: {
        action: saidAction.seq,
        event: saidEvent.seq,
        boost: saidBoost.seq,
        location: saidLocation.seq,
        achievement: saidAchievement.seq,
      },
      endOfSlice: { dismissed: keptPlaying, unlocked: unlockedNow },
      onKeepPlaying: () => {
        keptPlaying = true
        redraw()
        focusPlay()
      },
      onClick: () => {
        // Read before the dispatch: a click that unlocks an achievement lifts the click value, and the figure must be what
        // this click paid.
        const paid = store.getSnapshot().derived.clickValue
        const result = dispatch({ type: 'click' })
        sequence += 1
        const text = result === 'ok' ? `+£${format(paid)}` : result === 'capped' ? TOO_FAST_SHORT : NOT_COUNTED
        feedback = { sequence, counted: result === 'ok', text }
        sayAction(result === 'ok' ? '' : result === 'capped' ? TOO_FAST : NOT_COUNTED, 'cart')
        redraw()
      },
      onBuy: buy,
      onBuyNth: (index) => {
        const row = equipmentRows(config, store.getSnapshot().state.region)[index]
        if (row === undefined) return false
        buy(row.id)
        return true
      },
      onCycleBuyAmount: () => {
        const amount = cycleBuyAmount()
        if (amount === null) return false
        sayAction(`Buy amount: ${amount === 'max' ? 'Max' : `x${amount}`}.`, 'persistent')
        redraw()
        return true
      },
      onBuyDividend: (region, location) => {
        const name = place(region, location)?.name ?? 'location'
        const result = dispatch({ type: 'buyDividend', region, location })
        const line = store.getSnapshot().derived.dividends.find((l) => l.region === region && l.location === location)
        let text: string
        if (result === 'ok') {
          text =
            line === undefined
              ? `The ${name} dividend was raised.`
              : `The ${name} dividend is now ${shownNumber(line.pct * 100)}%.`
        } else if (result === 'insufficient') text = `Not enough Cash to upgrade the ${name} dividend.`
        else if (result === 'maxed') text = `The ${name} dividend is already at its cap.`
        else text = `The ${name} dividend could not be upgraded.`
        sayUpgrade(text, result)
        redraw()
        if (result === 'ok' && line?.maxed === true) focusPanel()
      },
      onBuyNightShift: () => {
        const result = dispatch({ type: 'buyNightShift' })
        const level = store.getSnapshot().derived.nightShift
        let text: string
        if (result === 'ok') text = `Night Shift is now level ${level.level}.`
        else if (result === 'insufficient') text = 'Not enough Cash to buy Night Shift.'
        else if (result === 'maxed') text = 'Night Shift is already at its top level.'
        else text = 'Night Shift could not be bought.'
        sayUpgrade(text, result)
        redraw()
        if (result === 'ok' && level.maxed) focusPanel()
      },
      onBuyFranchise: (id) => {
        const name = franchiseName(id)
        const result = dispatch({ type: 'buyFranchise', id })
        const line = store.getSnapshot().derived.franchise.find((l) => l.id === id)
        if (result === 'ok')
          sharesNote = `Bought ${name}. Now level ${store.getSnapshot().state.franchiseLevels[id] ?? 0}.`
        else if (result === 'insufficient') sharesNote = `Not enough Shares to buy ${name}.`
        else if (result === 'maxed') sharesNote = `${name} is already at its top level.`
        else sharesNote = `${name} could not be bought.`
        sayAction(sharesNote, 'persistent')
        redraw()
        if (result === 'ok' && line?.maxed === true) focusPanel()
      },
      onMoveOn: () => {
        const before = store.getSnapshot().state
        handlingMoveOn = true
        let result: ApplyResult
        try {
          result = dispatch({ type: 'moveOn' })
        } finally {
          handlingMoveOn = false
        }
        if (result === 'ok') {
          feedback = null
          if (actionScope === 'cart') saidAction.clear()
          if (upgradeNote?.scope === 'cart') upgradeNote = undefined
          announceArrival(before, store.getSnapshot().state)
        } else if (result === 'notWon') saidLocation.say('You cannot move on yet.')
        else if (result === 'noNext')
          saidLocation.say('This is the last location of the region, so there is nowhere to move on to.')
        else saidLocation.say('Move on did not happen.')
        redraw()
        // Only after a Move on that happened, which removes the button that held focus. A refusal leaves the button in place.
        if (result === 'ok') focusStatus()
      },
    }),
  }
}
