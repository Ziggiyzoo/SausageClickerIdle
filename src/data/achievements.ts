import type { GameConfig } from '../core/config/index.ts'

// The hand-made thresholds are the GDD "Meta-Progression" values (owner decision OD1), each a key here so a retune
// changes one number. Hand-made thresholds are never retuned by the harness (OD3). The generated families (Story 8.4)
// and the hidden jokes (8.3) add their own keys.
export const HAND_MADE_THRESHOLDS = {
  hotOffTheGrillLevel: 1,
  // Mustard Keen and Thousand Island count the current location run: Move on resets the owned levels and Grill Master.
  mustardKeenLevel: 25,
  notTodayChippyEvents: 50,
  dividendDayLocations: 3,
  // Reads awaySeconds, not credited seconds, so the offline cap does not hide a long absence.
  backInBusinessSeconds: 14_400,
  regularCustomCustomers: 25,
  // The Huge milestone tier (`milestoneTiers` in index.ts); a test pins the two together.
  thousandIslandLevel: 1000,
} as const

const T = HAND_MADE_THRESHOLDS

// Thousand Island is one achievement per item of region 1 (GDD: "+1% income (once per item)"), so each gives one bonus.
// The level is per location run, but the achievement is permanent once earned.
// Region 2 and 3 items are not listed: the GDD gives Thousand Island no wider scope and Phase 1 plays region 1 only.
const thousandIsland = (item: string, name: string) => ({
  id: `thousand-island-${item}`,
  name: `Thousand Island (${name})`,
  condition: { kind: 'itemLevel' as const, item, threshold: T.thousandIslandLevel },
})

export const achievements: GameConfig['achievements'] = [
  {
    id: 'hot-off-the-grill',
    name: 'Hot Off the Grill',
    condition: { kind: 'itemLevel', item: 'bun-tray', threshold: T.hotOffTheGrillLevel },
  },
  {
    id: 'mustard-keen',
    name: 'Mustard Keen',
    condition: { kind: 'counter', counter: 'grillMasterLevel', threshold: T.mustardKeenLevel },
  },
  {
    id: 'fete-worse-than-death',
    name: 'Fête Worse Than Death',
    // The saved end-of-slice flag, not the `regionComplete` event, so a region won before this shipped still unlocks.
    condition: { kind: 'endOfSlice' },
    unlock: 'bulk-buy',
  },
  {
    id: 'not-today-chippy',
    name: 'Not Today, Chippy',
    condition: { kind: 'counter', counter: 'eventsCountered', threshold: T.notTodayChippyEvents },
    unlock: 'auto-counter',
  },
  {
    id: 'dividend-day',
    name: 'Dividend Day',
    // Every conquered record pays a dividend (GDD D17), so this reads the records.
    condition: { kind: 'counter', counter: 'locationsConquered', threshold: T.dividendDayLocations },
  },
  {
    id: 'back-in-business',
    name: 'Back in Business',
    condition: { kind: 'absence', seconds: T.backInBusinessSeconds },
  },
  {
    id: 'regular-custom',
    name: 'Regular Custom',
    condition: { kind: 'counter', counter: 'customersServed', threshold: T.regularCustomCustomers },
  },
  thousandIsland('bun-tray', 'Bun Tray'),
  thousandIsland('condiment-station', 'Condiment Station'),
  thousandIsland('second-griddle', 'Second Griddle'),
  thousandIsland('tea-urn', 'Tea Urn'),
]
