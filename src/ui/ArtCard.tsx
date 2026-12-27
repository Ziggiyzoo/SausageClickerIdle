import type { ArtSlot } from '../data/artSlots.ts'

// A placeholder for art that Phase 5 supplies: a plain card with a text label and no image (OD6), so filling the slot
// changes the card's content and not the layout. The label is real text, so nothing here needs an alternative.
export function ArtCard({ slot, note }: { readonly slot: ArtSlot; readonly note?: string }) {
  return (
    <div class="art-card" data-art-slot={slot.id}>
      <span>{slot.label}</span>
      {note === undefined ? null : <span class="art-card-note">{note}</span>}
    </div>
  )
}
