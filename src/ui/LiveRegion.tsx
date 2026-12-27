// The one live region (WCAG 4.1.3). `role="status"` is polite and atomic, so no `aria-live` is written beside it. The child is
// keyed on the message's sequence number: the same words with a new number are a new node, which a screen reader announces
// again, and a redraw with the same number leaves the node alone, which it does not. Mount it empty and fill it later, so its
// first message is a change.
export function LiveRegion({
  text,
  seq,
  region,
}: {
  readonly text: string
  readonly seq: number
  // Names the region for a test or a locator, without making it a landmark.
  readonly region?: string
}) {
  return (
    <div role="status" data-region={region}>
      <span key={seq}>{text}</span>
    </div>
  )
}
