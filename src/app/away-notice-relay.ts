import type { OfflineSummary } from '../core/index.ts'

type Shower = { readonly showNotice: (summary: OfflineSummary) => void }

// A loaded game's absence is settled inside `start()`, before the shell and its controller exist, so a notice can arrive first.
// It is held until `attach`, and shown at once after that. Never saved: a reload cannot bring it back.
export const createAwayNoticeRelay = () => {
  let target: Shower | undefined
  let held: OfflineSummary | null = null
  return {
    // A new boot starts with no controller: the one from a failed boot is gone, and so is what it was holding.
    reset: () => {
      target = undefined
      held = null
    },
    receive: (summary: OfflineSummary) => {
      if (target === undefined) held = summary
      else target.showNotice(summary)
    },
    attach: (shower: Shower) => {
      target = shower
      if (held !== null) shower.showNotice(held)
      held = null
    },
  }
}
