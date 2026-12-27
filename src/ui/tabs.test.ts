// Story 10.1, AC 3: the Phase 1 tabs and the arrow-key movement of the tablist pattern (WCAG 2.1.1, 4.1.2).
import { describe, expect, it } from 'vitest'
import { TABS, nextTab } from './tabs.ts'

describe('tabs', () => {
  it('are Map, Upgrades, Shares, Achievements and Settings, with no Dimension or Arcade', () => {
    expect(TABS.map((t) => t.label)).toEqual(['Map', 'Upgrades', 'Shares', 'Achievements', 'Settings'])
  })

  it('moves right and left and wraps at both ends', () => {
    expect(nextTab(0, 'ArrowRight', 5)).toBe(1)
    expect(nextTab(4, 'ArrowRight', 5)).toBe(0)
    expect(nextTab(0, 'ArrowLeft', 5)).toBe(4)
    expect(nextTab(3, 'ArrowLeft', 5)).toBe(2)
  })

  it('jumps to the first and last with Home and End, and ignores other keys', () => {
    expect(nextTab(2, 'Home', 5)).toBe(0)
    expect(nextTab(2, 'End', 5)).toBe(4)
    expect(nextTab(2, 'a', 5)).toBeNull()
    expect(nextTab(2, 'ArrowDown', 5)).toBeNull()
  })
})
