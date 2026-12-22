export type RestoredNoticeProps = {
  readonly backup: number
  // Epoch ms, as the save stored it.
  readonly savedAt: number
  readonly onDismiss: () => void
}

// Shown when the current save could not be used and a backup was loaded (architecture 9.2). A status message, so it is
// announced without taking focus.
export function RestoredNotice({ backup, savedAt, onDismiss }: RestoredNoticeProps) {
  return (
    <div role="status">
      <p>
        Restored from backup {backup} (saved {new Date(savedAt).toLocaleString()})
      </p>
      <button type="button" onClick={onDismiss} style={{ minHeight: '44px', minWidth: '44px', font: 'inherit' }}>
        Dismiss
      </button>
    </div>
  )
}
