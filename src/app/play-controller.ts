import { fromNumber } from '../core/big/index.ts'
import type { Big } from '../core/big/index.ts'
import { GRILL_MASTER_ID } from '../core/index.ts'
import type { Action, ApplyResult, GameState } from '../core/index.ts'
import type { GameConfig } from '../core/config/index.ts'
import type { Store } from '../runtime/store.ts'
import { effectOf } from '../ui/play.ts'
import type { PlayProps } from '../ui/play.ts'

export type PlayControllerDeps = {
  readonly store: Pick<Store, 'getSnapshot' | 'subscribe'>
  // The core's own result, so a click the cap ignored and a buy the Cash did not cover can be told apart.
  readonly dispatch: (action: Action) => ApplyResult
  readonly buyAction: (item: string) => Action
  readonly config: Pick<GameConfig, 'items' | 'events' | 'regions'>
  readonly format: (value: Big) => string
  readonly redraw: () => void
  // Move on removes the button that held focus, so the screen puts it on the location region (WCAG 2.4.3).
  readonly focusStatus: () => void
}

const TOO_FAST = 'You are clicking too fast, so that click did not count.'
const TOO_FAST_SHORT = 'Too fast: that click did not count.'
const NOT_COUNTED = 'That click could not be counted.'

// It reads the game's state, not the outbox, because a rival event that Move on ends has no event of its own to tell it.
export const createPlayController = ({
  store,
  dispatch,
  buyAction,
  config,
  format,
  redraw,
  focusStatus,
}: PlayControllerDeps) => {
  let sequence = 0
  let feedback: PlayProps['feedback'] = null
  let actionNote = ''
  let eventNote = ''
  let boostNote = ''
  let locationNote = ''

  const eventName = (id: string) => config.events.find((e) => e.id === id)?.name ?? id
  const itemName = (id: string) =>
    id === GRILL_MASTER_ID ? 'Grill Master' : (config.items.find((i) => i.id === id)?.name ?? id)
  const place = (region: number, location: number) => config.regions[region]?.locations[location]
  const levelOf = (state: GameState, id: string) =>
    id === GRILL_MASTER_ID ? state.grillMaster : (state.owned[id] ?? 0)
  const started = (event: NonNullable<GameState['activeEvent']>) =>
    `${eventName(event.id)} has started: ${effectOf(event.target, event.multiplier)}. Click Grill Master to counter it.`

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
      if (is !== null) eventNote = started(is)
      else if (was !== null)
        eventNote =
          now.eventsCountered > before.eventsCountered
            ? `${eventName(was.id)} was countered.`
            : `${eventName(was.id)} has ended.`
      changed = true
    }
    // A boost that is replaced by another is not an end; the serve announces the new one.
    if (before.customerBoost !== null && now.customerBoost === null) {
      boostNote = 'The Food critic boost has ended.'
      changed = true
    } else if (before.customerBoost === null && now.customerBoost !== null) {
      // The ended note would otherwise sit beside the next boost until it ended too.
      boostNote = ''
      changed = true
    }
    if (before.win === null && now.win !== null) {
      const here = place(now.region, now.location)
      const hasNext = place(now.region, now.location + 1) !== undefined
      locationNote = hasNext
        ? `You have won ${here?.name ?? 'this location'}. Press Move on when you are ready.`
        : `You have won ${here?.name ?? 'this location'}, the last location of ${config.regions[now.region]?.name ?? 'the region'}.`
      changed = true
    }
    if (now.region !== before.region || now.location !== before.location) {
      const here = place(now.region, now.location)
      if (here !== undefined) {
        locationNote = `You have moved on to ${here.name}. You now face ${here.rivalName}.`
        changed = true
      }
    }
    if (changed) redraw()
  })

  return {
    // A second mount replaces this controller, which must then stop listening to the store.
    dispose: stopListening,
    props: (): PlayProps => ({
      feedback,
      actionNote,
      eventNote,
      boostNote,
      locationNote,
      onClick: () => {
        // Read before the dispatch: a click that unlocks an achievement lifts the click value, and the figure must be what
        // this click paid.
        const paid = store.getSnapshot().derived.clickValue
        const result = dispatch({ type: 'click' })
        sequence += 1
        const text = result === 'ok' ? `+£${format(paid)}` : result === 'capped' ? TOO_FAST_SHORT : NOT_COUNTED
        feedback = { sequence, counted: result === 'ok', text }
        actionNote = result === 'ok' ? '' : result === 'capped' ? TOO_FAST : NOT_COUNTED
        redraw()
      },
      onBuy: (item) => {
        const name = itemName(item)
        const before = levelOf(store.getSnapshot().state, item)
        const result = dispatch(buyAction(item))
        if (result === 'ok') {
          const level = levelOf(store.getSnapshot().state, item)
          const bought = level - before
          actionNote = `Bought ${bought > 1 ? `${format(fromNumber(bought))} ` : ''}${name}. Now level ${format(fromNumber(level))}.`
        } else
          actionNote = result === 'insufficient' ? `Not enough Cash to buy ${name}.` : `${name} could not be bought.`
        redraw()
      },
      onMoveOn: () => {
        const result = dispatch({ type: 'moveOn' })
        // Said only for a refusal: a Move on that happened is told by the new location.
        if (result === 'notWon') locationNote = 'You cannot move on yet.'
        else if (result === 'noNext')
          locationNote = 'This is the last location of the region, so there is nowhere to move on to.'
        else if (result !== 'ok') locationNote = 'Move on did not happen.'
        redraw()
        // Only after a Move on that happened, which removes the button that held focus. A refusal leaves the button in place.
        if (result === 'ok') focusStatus()
      },
    }),
  }
}
