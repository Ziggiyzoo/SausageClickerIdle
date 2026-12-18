import type { GameConfig } from '../core/config/index.ts'

// GDD "Rival events". Multipliers, durations and counter factors are placeholders for the harness
// to retune; EVENT_INTERVAL is in balance.ts.
export const events = [
  {
    id: 'fish-friday-rush',
    name: 'Fish Friday rush',
    target: 'rival',
    multiplier: 1.5,
    durationSeconds: 30,
    counterFactor: 0.25,
  },
  {
    id: 'free-mushy-peas',
    name: 'Free mushy peas promotion',
    target: 'yours',
    multiplier: 0.7,
    durationSeconds: 40,
    counterFactor: 0.3,
  },
  {
    id: 'rain-shower',
    name: 'Rain shower',
    target: 'yours',
    multiplier: 0.5,
    durationSeconds: 20,
    counterFactor: 0.15,
  },
] satisfies GameConfig['events']
