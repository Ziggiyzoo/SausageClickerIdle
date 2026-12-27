import { LiveRegion } from './LiveRegion.tsx'

export type RestoredNoticeProps = {
  readonly backup: 1 | 2 | 3
  readonly savedAt: number
  // Empty on the first draw, then what is said once, so the first message is a change a screen reader announces.
  readonly announcement?: string
  readonly announcementSeq?: number
  readonly onDismiss: () => void
}

// The schema allows a savedAt past the largest date, which a Date cannot show.
const when = (savedAt: number): string => {
  const date = new Date(savedAt)
  return Number.isNaN(date.getTime()) ? 'an unknown time' : date.toLocaleString()
}

// Shown when the current save could not be used and a backup was loaded (architecture 9.2). The words are on the page as text; the
// announcement is a short message in a region that is in the page empty and filled once the screen has drawn (Story 10.6).
export function RestoredNotice({ backup, savedAt, announcement, announcementSeq, onDismiss }: RestoredNoticeProps) {
  return (
    <section aria-label="Restored from backup">
      <LiveRegion text={announcement ?? ''} seq={announcementSeq ?? 0} />
      <p>
        Restored from backup {backup} (saved {when(savedAt)})
      </p>
      <button type="button" onClick={onDismiss} style={{ minHeight: '44px', minWidth: '44px', font: 'inherit' }}>
        Dismiss
      </button>
    </section>
  )
}
