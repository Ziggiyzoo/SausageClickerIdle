import type { Action } from '../core/index.ts'
import type { Store } from '../runtime/store.ts'
import type { CustomerProps } from '../ui/Customer.tsx'
import { CUSTOMER_NAMES } from '../ui/customer-names.ts'

export type CustomerControllerDeps = {
  readonly store: Pick<Store, 'getSnapshot' | 'subscribe'>
  readonly dispatch: (action: Action) => void
  readonly redraw: () => void
  // Dismissing removes the button that held focus, so the shell puts it back on the customer region (WCAG 2.4.3).
  readonly focusRegion: () => void
  // The free rewards, from the balance config, so the offer line says what the core will pay.
  readonly rewards: { readonly criticMultiplier: number; readonly criticSeconds: number; readonly bulkSeconds: number }
}

// Shows the customer the core holds and says when one arrives or leaves (WCAG 4.1.3). It reads the state, not the outbox,
// so a customer already present when the shell is built is announced too. The offer line is closed whenever the customer
// changes, so one customer's offer never stays open for the next.
export const createCustomerController = ({ store, dispatch, redraw, focusRegion, rewards }: CustomerControllerDeps) => {
  let shown = store.getSnapshot().state.customer
  let announcement = shown === null ? '' : arrived(shown.type)
  let open = false
  // What taking the reward says, kept only while its dispatch runs: the store subscriber reads it, so a serve is announced
  // as the reward and not as the customer leaving.
  let taken: string | null = null

  store.subscribe(() => {
    const now = store.getSnapshot().state.customer
    if (now?.type === shown?.type && now?.arrivedAt === shown?.arrivedAt) return
    announcement = now === null ? (taken ?? left(shown?.type ?? '')) : arrived(now.type)
    shown = now
    open = false
    redraw()
  })

  return {
    props: (): CustomerProps => ({
      customer: shown === null ? null : { type: shown.type, name: nameOf(shown.type) },
      announcement,
      open,
      onOpen: () => {
        open = !open
        redraw()
      },
      offer: shown === null ? '' : offerOf(shown.type, rewards),
      onTake: () => {
        if (shown === null) return
        taken = served(shown.type, rewards)
        try {
          dispatch({ type: 'serveCustomer' })
        } finally {
          taken = null
        }
        focusRegion()
      },
      onDismiss: () => {
        dispatch({ type: 'dismissCustomer' })
        focusRegion()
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

type Rewards = CustomerControllerDeps['rewards']
function offerOf(type: string, r: Rewards): string {
  return type === 'food-critic'
    ? `Income x${r.criticMultiplier} for ${r.criticSeconds} seconds.`
    : `Cash worth ${r.bulkSeconds} seconds of your income.`
}
function served(type: string, r: Rewards): string {
  return type === 'food-critic'
    ? `${nameOf(type)} served: income x${r.criticMultiplier} for ${r.criticSeconds} seconds.`
    : `${nameOf(type)} served: Cash worth ${r.bulkSeconds} seconds of your income added.`
}
