// Story 10.1, AC 6 (OD6): the fixed art slots Phase 5 fills, so a layout never changes when art arrives.
import { describe, expect, it } from 'vitest'
import { artSlots, slotsFilledIn } from './artSlots.ts'
import { regions } from './regions.ts'

const ofKind = (kind: string) => artSlots.filter((s) => s.kind === kind)

describe('art slots', () => {
  it('lists a stand per tier (8), a rival shop per region (8), a customer per type (5) and the map tiles', () => {
    expect(ofKind('stand')).toHaveLength(8)
    expect(ofKind('rival-shop')).toHaveLength(8)
    expect(ofKind('customer')).toHaveLength(5)
    expect(ofKind('map-tile').length).toBe(regions.flatMap((r) => r.locations).length)
  })

  it('gives every slot a unique id and a text label', () => {
    expect(new Set(artSlots.map((s) => s.id)).size).toBe(artSlots.length)
    for (const slot of artSlots) expect(slot.label.trim()).not.toBe('')
  })

  it('fills in Phase 1: the first stand and rival shop, the two Phase 1 customers and region 1 map tiles', () => {
    const ids = slotsFilledIn(1).map((s) => s.id)
    expect(ids).toEqual(
      expect.arrayContaining(['stand-1', 'rival-shop-1', 'customer-food-critic', 'customer-bulk-order']),
    )
    for (const location of regions[0]!.locations) expect(ids).toContain(`map-tile-${location.id}`)
    expect(ids).not.toContain('stand-2')
    expect(ids).not.toContain('customer-investor')
    expect(ids).toHaveLength(4 + regions[0]!.locations.length)
  })
})
