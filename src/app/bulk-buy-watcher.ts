// The Buy amount control and the Buy buttons' amount appear the moment bulk-buy unlocks, not at the next change of a setting
// (Story 8.5): this redraws when the unlock changes. Extracted from `main.ts` so a test can drive it with a fake store.
export const watchBulkBuy = ({
  store,
  unlocked,
  redraw,
}: {
  readonly store: { subscribe(listener: () => void): () => void }
  readonly unlocked: () => boolean
  readonly redraw: () => void
}): (() => void) => {
  let shown = unlocked()
  return store.subscribe(() => {
    const now = unlocked()
    if (now === shown) return
    shown = now
    redraw()
  })
}
