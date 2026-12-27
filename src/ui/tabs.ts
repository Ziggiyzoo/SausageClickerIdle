// Phase 1 shows only the tabs it needs (UX-DR2). Dimension and Arcade are not here until their phases, so they are not
// rendered at all: a hidden tab would still be in the tree for a screen reader.
export const TABS = [
  { id: 'map', label: 'Map' },
  { id: 'upgrades', label: 'Upgrades' },
  { id: 'shares', label: 'Shares' },
  { id: 'achievements', label: 'Achievements' },
  { id: 'settings', label: 'Settings' },
] as const
export type TabId = (typeof TABS)[number]['id']

// The tablist pattern's keys (WAI-ARIA authoring practices): arrows move and wrap, Home and End jump, anything else is not ours.
export const nextTab = (index: number, key: string, count: number): number | null => {
  if (key === 'ArrowRight') return (index + 1) % count
  if (key === 'ArrowLeft') return (index + count - 1) % count
  if (key === 'Home') return 0
  if (key === 'End') return count - 1
  return null
}
