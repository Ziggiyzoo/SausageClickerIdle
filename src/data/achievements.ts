import type { GameConfig } from '../core/config/index.ts'
import { balance } from './balance.ts'

// The hand-made thresholds are the GDD "Meta-Progression" values (owner decision OD1), each a key here so a retune
// changes one number. Hand-made thresholds are never retuned by the harness (OD3).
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

// The hidden jokes (Story 8.3, GDD "Hidden jokes"). Cod Almighty and Mushy Pea Soup need no number: zero counted clicks and
// a full-length Free mushy peas promotion.
export const HIDDEN_THRESHOLDS = { wrongSauceLevel: 100 } as const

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
  // The hidden jokes: the screen shows each only once earned (Epic 10). Appended, so no earlier id moves.
  {
    id: 'cod-almighty',
    name: 'Cod Almighty',
    condition: { kind: 'winWithoutClicks' },
    hidden: true,
  },
  {
    id: 'mushy-pea-soup',
    name: 'Mushy Pea Soup',
    // A counter, Move on or a reload ends it without that event.
    condition: { kind: 'event', event: 'eventExpired', id: 'free-mushy-peas' },
    hidden: true,
  },
  {
    id: 'wrong-sauce',
    name: 'Wrong Sauce',
    condition: {
      kind: 'counterWithoutItem',
      counter: 'grillMasterLevel',
      threshold: HIDDEN_THRESHOLDS.wrongSauceLevel,
      item: 'condiment-station',
    },
    hidden: true,
  },
]

// The generated families (Story 8.4): threshold `n`, from 0, is `base * step^n`. The Cash family is the GDD's and reads
// FAMILY_BASE and FAMILY_STEP from balance.ts. These six are placeholders (owner decision OD2); the harness may retune
// them (OD3), each change an owner-to-confirm item. Total clicks starts at 1e5 (owner decision P0 #91 Q1, 2026-12-25
// "clicks only"): at 1000 the bot completed region 1 in 3,383 to 3,385 s, below the 3,600 s nominal minimum of
// `first-region-complete` and only 4.4% above its tolerance bound.
// Highest income stays at 1e3: at 1e5 too, events cost the active bot under 0.5% of region 1 time on seed 4, below
// the owner's band.
export const FAMILY_CONSTANTS = {
  'highest-income': { base: 1e3, step: 1000 },
  'total-clicks': { base: 1e5, step: 10 },
  'locations-conquered': { base: 5, step: 2 },
  'events-countered': { base: 100, step: 10 },
  'customers-served': { base: 50, step: 10 },
  'shares-earned': { base: 1e3, step: 1000 },
} as const

// Placeholder name pools (owner to confirm).
const NAMES = {
  'cash-earned': ['Pocket Money', 'Tidy Takings', 'Healthy Till', 'Sausage Baron', 'Banger Billionaire'],
  'highest-income': ['Steady Sizzle', 'Brisk Trade', 'Queue Round the Block', 'Boom Town', 'Gravy Train'],
  'total-clicks': ['Tong Twitch', 'Flip Flop', 'Wrist Workout', 'Click Clack', 'Turner of Tables'],
  'locations-conquered': ['Local Legend', 'Regional Rival', 'Pitch Perfect', 'Stall Collector', 'Market Master'],
  'events-countered': ['Quick Reflexes', 'Spoiler Alert', 'Unfair Competition', 'Stall Guard', 'Rival Rebuffed'],
  'customers-served': ['Friendly Face', 'Regular Crowd', 'Queue Whisperer', 'Hospitality Hero', 'Fete Favorite'],
  'shares-earned': ['Small Holder', 'Dividend Dabbler', 'Portfolio Pork', 'Stock Taker', 'Share Sausage'],
} as const

const family = (
  id: keyof typeof NAMES,
  name: string,
  counter: GameConfig['families'][number]['counter'],
  constants: { readonly base: number; readonly step: number },
) => ({ id, name, counter, base: constants.base, step: constants.step, names: [...NAMES[id]] })

export const families: GameConfig['families'] = [
  family('cash-earned', 'Total Cash earned', 'cashEarned', { base: balance.FAMILY_BASE, step: balance.FAMILY_STEP }),
  family('highest-income', 'Highest income per second', 'highestIncomePerSecond', FAMILY_CONSTANTS['highest-income']),
  family('total-clicks', 'Total clicks', 'clicks', FAMILY_CONSTANTS['total-clicks']),
  family('locations-conquered', 'Locations conquered', 'locationsConquered', FAMILY_CONSTANTS['locations-conquered']),
  family('events-countered', 'Rival events countered', 'eventsCountered', FAMILY_CONSTANTS['events-countered']),
  family('customers-served', 'Customers served', 'customersServed', FAMILY_CONSTANTS['customers-served']),
  family('shares-earned', 'Total Shares earned', 'sharesEarned', FAMILY_CONSTANTS['shares-earned']),
]
