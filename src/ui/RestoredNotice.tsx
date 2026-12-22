export type RestoredNoticeProps = {
  readonly backup: 1 | 2 | 3
  readonly savedAt: number
  readonly onDismiss: () => void
}

// The schema allows a savedAt past the largest date, which a Date cannot show.
const when = (savedAt: number): string => {
  const date = new Date(savedAt)
  return Number.isNaN(date.getTime()) ? 'an unknown time' : date.toLocaleString()
}

// Shown when the current save could not be used and a backup was loaded (architecture 9.2). Whether a screen reader
// announces it on mount is unchecked: see the Epic 10 entry in deferred-work.md.
export function RestoredNotice({ backup, savedAt, onDismiss }: RestoredNoticeProps) {
  return (
    <div role="status">
      <p>
        Restored from backup {backup} (saved {when(savedAt)})
      </p>
      <button type="button" onClick={onDismiss} style={{ minHeight: '44px', minWidth: '44px', font: 'inherit' }}>
        Dismiss
      </button>
    </div>
  )
}
