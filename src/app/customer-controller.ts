import { encodeBig, fromNumber, fromString, lt, mul, sub } from '../core/big/index.ts'
import type { Big } from '../core/big/index.ts'
import type { Action, BandId, CustomerType, GameState } from '../core/index.ts'
import type { RegistryEntry } from '../minigames/registry.ts'
import type { Runtime } from '../runtime/runtime.ts'
import type { CustomerProps } from '../ui/Customer.tsx'
import { CUSTOMER_NAMES } from '../ui/customer-names.ts'
import { createChannel } from './channel.ts'
import type { MiniGameController } from './minigame-controller.ts'

// The rows of the focus table (src/ui/focus.ts) that end at the customer region, so each is named where it happens.
export type CustomerFocusRow = 'customerDismissed' | 'customerTaken' | 'customerLeft' | 'customerGameClosed'

type RewardAction = Extract<Action, { type: 'serveCustomer' | 'claimCustomerGame' }>
type RewardStart = Pick<GameState, 'cash' | 'cashEarned' | 'customersServed'>

const lifetimePrecisionLimit = fromNumber(1e-5)

function receiptCash(before: RewardStart, after: GameState): Big {
  const earned = sub(after.cashEarned, before.cashEarned)
  // Big addition keeps about 15 digits. When the lifetime total dwarfs the grant, its other credit can retain more digits.
  const amount =
    lt(earned, mul(before.cashEarned, lifetimePrecisionLimit)) && lt(before.cash, before.cashEarned)
      ? sub(after.cash, before.cash)
      : earned
  try {
    const [mantissa, exponent] = encodeBig(amount).split('e')
    // Keep ten significant digits so cancellation noise near a penny boundary does not affect truncation.
    return fromString(`${Number(mantissa).toPrecision(10)}e${exponent}`)
  } catch (error) {
    if (!(error instanceof RangeError)) throw error
    return amount
  }
}

export type CustomerControllerDeps = {
  readonly store: Pick<Runtime, 'getSnapshot' | 'subscribe' | 'onCheckpoint' | 'getSaveInput'>
  readonly dispatch: (action: Action) => void
  readonly redraw: () => void
  // Dismissing removes the button that held focus, so the shell puts it back on the customer region (WCAG 2.4.3).
  readonly focusRegion: (row: CustomerFocusRow) => void
  // True while focus is on a control inside the customer region, so a customer that leaves on its own (its stay ran out, Move on, a
  // settle) takes focus to the region and not to the page (WCAG 2.4.3). Absent means false.
  readonly holdsFocus?: () => boolean
  // The free rewards and the best the bigger reward can pay (a perfect score), from the balance config, so the offer line says
  // what the core will pay.
  readonly rewards: {
    readonly criticMultiplier: number
    readonly criticSeconds: number
    readonly bulkSeconds: number
    readonly bigCriticBest: number
    readonly bigCriticSeconds: number
    readonly bigBulkBestSeconds: number
  }
  readonly formatCash: (amount: Big) => string
  // The bigger reward is played in the mini-game host, in claim mode, for this game.
  readonly miniGame: Pick<MiniGameController, 'isOpen' | 'open' | 'close' | 'onOpenChange'>
  readonly game: RegistryEntry
  // What the core pays for a score, so the announcement says what was paid (`core.customerReward`).
  readonly reward: (
    type: CustomerType,
    gameId: string,
    score: number,
  ) => { readonly band: BandId; readonly multiplier: number | null; readonly seconds: number }
}

// Shows the customer the core holds and says when one arrives or leaves (WCAG 4.1.3). It reads the state, not the outbox,
// so a customer already present when the shell is built is announced too. The offer line is closed whenever the customer
// changes, so one customer's offer never stays open for the next.
export const createCustomerController = ({
  store,
  dispatch,
  redraw,
  focusRegion,
  holdsFocus = () => false,
  rewards,
  formatCash,
  miniGame,
  game,
  reward,
}: CustomerControllerDeps) => {
  let shown = store.getSnapshot().state.customer
  // Empty until `start`: a region is in the page before its first message, so that message is a change a screen reader announces.
  const said = createChannel()
  let open = false
  // True while one of the customer's own buttons is acting, which puts focus back itself.
  let acting = false
  // The whole seconds of the cooldown the Play button was last drawn with, so the text redraws once a second and no more.
  const waitSeconds = (state: GameState): number | null => {
    const wait = state.minigameReadyAt - state.time
    return state.customer === null || wait <= 0 ? null : Math.ceil(wait)
  }
  let waited = waitSeconds(store.getSnapshot().state)
  // The synchronous subscriber needs the pending action to distinguish a paid serve from a departure.
  let taken: {
    readonly action: RewardAction
    readonly text: (amount: Big) => string
    readonly initial: RewardStart
    before: RewardStart | null
  } | null = null
  const take = (action: RewardAction, text: (amount: Big) => string) => {
    taken = { action, text, initial: store.getSnapshot().state, before: null }
    try {
      dispatch(action)
    } finally {
      taken = null
    }
  }

  const stopCheckpoint = store.onCheckpoint((point) => {
    if (point.reason !== 'beforeAction' || taken === null || point.action !== taken.action) return
    // Dispatch catches up before applying the action. The published snapshot can still omit that passive Cash.
    taken.before = store.getSaveInput().state
  })

  // Why a claim was refused, kept until the host closes after it, so closing does not replace the explanation.
  let refusal: string | null = null
  const sessionOf = (state: GameState) => state.customer?.session

  const stopListening = store.subscribe(() => {
    const state = store.getSnapshot().state
    const { customer: now, customersServed } = state
    const seconds = waitSeconds(state)
    const waitChanged = seconds !== waited
    waited = seconds
    if (now?.type === shown?.type && now?.arrivedAt === shown?.arrivedAt) {
      if (now?.session !== shown?.session || waitChanged) {
        shown = now
        redraw()
      }
      return
    }
    const hadFocus = !acting && holdsFocus()
    // Prefer the matching checkpoint. Even without it, a higher served count distinguishes payment from expiry.
    const before = taken?.before ?? taken?.initial
    const paid =
      taken !== null && before !== undefined && customersServed > before.customersServed
        ? taken.text(receiptCash(before, state))
        : null
    const wasHere = shown
    said.say(now === null ? (paid ?? left(wasHere?.type ?? '')) : arrived(now.type))
    shown = now
    open = false
    // The customer went (Move on, a settle, the stay) while the game was open: a claim for it can never be paid.
    if (miniGame.isOpen() && wasHere?.session !== undefined && paid === null) {
      miniGame.close()
      said.say(`The ${nameOf(wasHere.type)} has left. Sausage Catch closed and nothing was paid.`)
    }
    redraw()
    if (hadFocus && now === null) focusRegion('customerLeft')
  })

  // Closing the host with the customer still there pays nothing and starts no cooldown.
  miniGame.onOpenChange((isOpen) => {
    if (isOpen) {
      said.clear()
      redraw()
      return
    }
    const state = store.getSnapshot().state
    if (sessionOf(state) === undefined) {
      // The customer went before the host closed: an old refusal must not be read out at the next close.
      refusal = null
      return
    }
    const name = nameOf(state.customer!.type)
    dispatch({ type: 'endCustomerGame' })
    said.say(refusal ?? `Sausage Catch closed. Nothing was paid, and the ${name} is still waiting.`)
    refusal = null
    redraw()
  })

  const cooldownText = (state: GameState): string | null => {
    const wait = state.minigameReadyAt - state.time
    if (wait <= 0) return null
    const seconds = Math.ceil(wait)
    return `Sausage Catch is resting. Try again in ${seconds} ${seconds === 1 ? 'second' : 'seconds'}.`
  }

  const claim = (type: CustomerType, claimed: { readonly gameId: string; readonly score: number }) => {
    refusal = null
    const before = store.getSnapshot().state
    const paid = reward(type, claimed.gameId, claimed.score)
    take(
      { type: 'claimCustomerGame', gameId: claimed.gameId, score: claimed.score },
      (amount) =>
        `${nameOf(type)} served with Sausage Catch (${paid.band}, score ${claimed.score}): ${bigServed(type, paid, amount, formatCash)}`,
    )
    const after = store.getSnapshot().state
    // The customer went before the claim reached the core: the subscriber has already closed the host and said so.
    if (after.customer === null) {
      refusal = null
      return
    }
    // A rejected claim leaves the customer and its session; the host closes after the handler, which ends the session.
    if (after.customersServed === before.customersServed) {
      refusal = `${cooldownText(after) ?? 'The claim was refused.'} Nothing was paid.`
      said.say(refusal)
      redraw()
    }
  }

  return {
    // A second mount replaces this controller, which must then stop listening to the runtime (Story 10.1).
    dispose: () => {
      stopListening()
      stopCheckpoint()
    },
    // Called once the first screen has drawn: a customer already present is announced then, not drawn into the region.
    start: () => {
      if (shown === null) return
      said.say(arrived(shown.type))
      redraw()
    },
    props: (): CustomerProps => ({
      customer: shown === null ? null : { type: shown.type, name: nameOf(shown.type) },
      announcement: said.text,
      announcementSeq: said.seq,
      cooldown: shown === null ? '' : (cooldownText(store.getSnapshot().state) ?? ''),
      open,
      playing: shown?.session !== undefined,
      onOpen: () => {
        open = !open
        redraw()
      },
      offer: shown === null ? '' : offerOf(shown.type, rewards),
      bigOffer: shown === null ? '' : bigOfferOf(shown.type, rewards),
      onTake: () => {
        if (shown === null) return
        const type = shown.type
        acting = true
        try {
          take({ type: 'serveCustomer' }, (amount) => served(type, rewards, amount, formatCash))
        } finally {
          acting = false
        }
        focusRegion('customerTaken')
      },
      onPlay: () => {
        if (shown === null) return
        const type = shown.type
        dispatch({ type: 'startCustomerGame', gameId: game.game.id })
        const state = store.getSnapshot().state
        const session = sessionOf(state)
        if (session === undefined) {
          const wait = cooldownText(state)
          // One game at a time over the customer route and the two offline offers (Story 9.6).
          said.say(
            state.offlineSession !== null
              ? `Finish the other Sausage Catch game first. The ${nameOf(type)} is still waiting.`
              : wait === null
                ? 'Sausage Catch could not start. Nothing was paid.'
                : `${wait} The ${nameOf(type)} is still waiting.`,
          )
          redraw()
          return
        }
        open = false
        try {
          miniGame.open(game, {
            seed: session.seed,
            rewards: 'claim',
            // The customer's buttons are not drawn while the game is open, so focus goes to the region (WCAG 2.4.3).
            returnFocus: () => focusRegion('customerGameClosed'),
            onClaim: (claimed) => claim(type, claimed),
          })
        } catch (error) {
          // The core holds a session no host will end (another session is open, or the seed was refused), and with no buttons
          // drawn the customer would be stuck.
          if (sessionOf(store.getSnapshot().state) !== undefined) dispatch({ type: 'endCustomerGame' })
          said.say('Sausage Catch could not open. Nothing was paid.')
          redraw()
          throw error
        }
      },
      onDismiss: () => {
        acting = true
        try {
          dispatch({ type: 'dismissCustomer' })
        } finally {
          acting = false
        }
        focusRegion('customerDismissed')
      },
    }),
  }
}

const nameOf = (type: string): string => CUSTOMER_NAMES[type] ?? type
function arrived(type: string): string {
  return `A ${nameOf(type)} has arrived.`
}
function left(type: string): string {
  return `The ${nameOf(type)} has left.`
}
// Two decimals at most, without a trailing zero: x3.56, not x3.5600000000000005.
const shownNumber = (n: number): string => String(Number(n.toFixed(2)))

type Rewards = CustomerControllerDeps['rewards']
function offerOf(type: string, r: Rewards): string {
  switch (type) {
    case 'food-critic':
      return `Income x${r.criticMultiplier} for ${r.criticSeconds} seconds.`
    case 'bulk-order':
      return `Cash worth ${r.bulkSeconds} seconds of your income.`
    default:
      throw new Error(`no offer wording for customer type "${type}"`)
  }
}
function bigOfferOf(type: string, r: Rewards): string {
  switch (type) {
    case 'food-critic':
      return `Play Sausage Catch for up to income x${shownNumber(r.bigCriticBest)} for ${r.bigCriticSeconds} seconds, by your score.`
    case 'bulk-order':
      return `Play Sausage Catch for up to Cash worth ${shownNumber(r.bigBulkBestSeconds)} seconds of your income, by your score.`
    default:
      throw new Error(`no bigger offer wording for customer type "${type}"`)
  }
}
function bigServed(
  type: CustomerType,
  paid: { multiplier: number | null; seconds: number },
  amount: Big,
  formatCash: (amount: Big) => string,
): string {
  return type === 'food-critic'
    ? `income x${shownNumber(paid.multiplier ?? 1)} for ${paid.seconds} seconds.`
    : `${formatCash(amount)} Cash added, worth ${shownNumber(paid.seconds)} seconds of your income.`
}
function served(type: string, r: Rewards, amount: Big, formatCash: (amount: Big) => string): string {
  switch (type) {
    case 'food-critic':
      return `${nameOf(type)} served: income x${r.criticMultiplier} for ${r.criticSeconds} seconds.`
    case 'bulk-order':
      return `${nameOf(type)} served: ${formatCash(amount)} Cash added, worth ${r.bulkSeconds} seconds of your income.`
    default:
      throw new Error(`no served wording for customer type "${type}"`)
  }
}
