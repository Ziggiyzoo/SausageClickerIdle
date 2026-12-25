// A customer's visit (Story 9.1; WCAG 2.1.1, 2.2.1, 4.1.3); Story 9.2 adds the offer and the button that takes it. A plain component: the controller owns what is open and said.
// The section has tabIndex -1: not a tab stop, but where focus goes when a dismissed customer takes its buttons with it.
export type CustomerProps = {
  readonly customer: { readonly type: string; readonly name: string } | null
  readonly announcement: string
  readonly offer: string
  readonly open: boolean
  readonly onOpen: () => void
  readonly onTake: () => void
  readonly onDismiss: () => void
}

export function Customer({ customer, announcement, offer, open, onOpen, onTake, onDismiss }: CustomerProps) {
  return (
    <section aria-label="Customer" tabIndex={-1}>
      {/* Always in the page, so a screen reader has it before the first change. No role="status": the debug panel owns that. */}
      <div aria-live="polite" aria-atomic="true">
        {announcement}
      </div>
      {customer === null ? null : (
        <div>
          <button
            type="button"
            aria-expanded={open}
            aria-controls={open ? 'customer-offer' : undefined}
            onClick={onOpen}
          >
            {customer.name}
          </button>
          {open ? (
            <>
              <p id="customer-offer">
                {customer.name} is waiting. {offer}
              </p>
              <button type="button" onClick={onTake}>
                Take the free reward
              </button>
            </>
          ) : null}
          <button type="button" onClick={onDismiss}>
            Dismiss {customer.name}
          </button>
        </div>
      )}
    </section>
  )
}
