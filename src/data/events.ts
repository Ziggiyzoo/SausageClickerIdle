import type { GameConfig } from '../core/config/index.ts'

// GDD "Rival events". Multipliers and durations are placeholders for the harness to retune;
// EVENT_INTERVAL is in balance.ts.
// A counter needs `counterFactor` x income of clicking. A click is worth mostly its flat part, not
// the 1% income share, so the first values (0.15 to 0.3) were beaten in under 0.1 s. These make the
// `active` profile take at least half of each event's duration to counter it (owner decision 2026-12-18,
// asserted in sim/run.test.ts); the harness numbers are in decision-log D28.
export const events = [
  {
    id: 'fish-friday-rush',
    name: 'Fish Friday rush',
    target: 'rival',
    multiplier: 1.5,
    durationSeconds: 30,
    counterFactor: 80,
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
    counterFactor: 55,
  },
] satisfies GameConfig['events']
