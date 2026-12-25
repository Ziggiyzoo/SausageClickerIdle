import type { GameConfig } from '../core/config/index.ts'

// GDD "Rival events". Multipliers and durations are placeholders for the harness to retune;
// EVENT_INTERVAL is in balance.ts.
// A counter needs `counterFactor` x income of clicking. A click is worth mostly its flat part, not
// the 1% income share, so the first values (0.15 to 0.3) were beaten in under 0.1 s; the 2026-12-18 values
// are larger (owner's "larger" decision). The cost of events to the `active` profile is pinned by
// sim/run.test.ts at 0.5 to 1.5% of region 1 time (owner decision 2026-12-21, decision-log D29); with
// EVENT_INTERVAL 105 (120 before Story 9.5) the multipliers and counterFactors below stay as they are.
// The harness numbers are in decision-log D28 and D29.
export const events = [
  {
    id: 'fish-friday-rush',
    name: 'Fish Friday rush',
    target: 'rival',
    multiplier: 1.5,
    durationSeconds: 30,
    counterFactor: 170,
  },
  {
    id: 'free-mushy-peas',
    name: 'Free mushy peas promotion',
    target: 'yours',
    multiplier: 0.7,
    durationSeconds: 40,
    counterFactor: 220,
  },
  {
    id: 'rain-shower',
    name: 'Rain shower',
    target: 'yours',
    multiplier: 0.5,
    durationSeconds: 20,
    counterFactor: 58,
  },
] satisfies GameConfig['events']
