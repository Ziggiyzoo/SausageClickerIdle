import { fromNumber } from '../big/index.ts'
import type { Big } from '../big/index.ts'
import { SIGNATURE_ITEMS } from '../config/index.ts'
import type { GameConfig } from '../config/index.ts'

// Item ids are fixed by the GDD "Items by region" table; only the effect sizes are tunable.
const { bun: BUN, condiment: CONDIMENT, griddle: GRIDDLE, urn: URN } = SIGNATURE_ITEMS

// Signature effects switch on once at the Huge tier's level and do not stack above it.
// Every value is a neutral 1 below it, so callers multiply without branching.
export const createSignatures = (config: GameConfig) => {
  const huge = config.milestoneTiers.find((t) => t.id === 'huge')
  if (huge === undefined) throw new Error('milestoneTiers needs a "huge" tier')
  const b = config.balance
  const on = (level: number): boolean => level >= huge.every
  const scale = (active: boolean, value: number): number => (active ? value : 1)
  const one = fromNumber(1)
  const bun = fromNumber(b.SIG_BUN_GLOBAL)
  const level = (owned: Readonly<Record<string, number>>, id: string): number =>
    Object.hasOwn(owned, id) ? owned[id]! : 0

  return (owned: Readonly<Record<string, number>>, grillMaster: number) => ({
    incomeMultiplier: (on(level(owned, BUN)) ? bun : one) as Big,
    clickShareMultiplier: scale(on(level(owned, GRIDDLE)), b.SIG_GRIDDLE_SHARE),
    customerIntervalMultiplier: scale(on(level(owned, CONDIMENT)), b.SIG_CONDIMENT_INTERVAL),
    eventDurationMultiplier: scale(on(level(owned, URN)), b.SIG_URN_EVENT),
    eventImpactMultiplier: scale(on(level(owned, URN)), b.SIG_URN_EVENT),
    counterStrength: scale(on(grillMaster), b.SIG_GM_COUNTER),
  })
}
