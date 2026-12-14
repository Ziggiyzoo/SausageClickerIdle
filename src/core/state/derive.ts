import { ZERO, add, fromNumber, mul, pow } from '../big/index.ts'
import type { Big } from '../big/index.ts'
import type { GameConfig } from '../config/index.ts'
import { deepFreeze } from './freeze.ts'
import type { Derived, DeriveContext, GameState } from './types.ts'

// Memoised on the revision counter, as the architecture says. The owned map's identity is part
// of the key too: two states forked from one parent can reach the same revision with different
// holdings, and structural sharing keeps `owned` identical whenever it has not changed. One entry
// per entitlements set, so step's internal context and the UI's do not evict each other.
export const createDerive = (config: GameConfig) => {
  const growth = fromNumber(config.balance.ITEM_COST_GROWTH)
  const cache = new WeakMap<ReadonlySet<string>, { revision: number; owned: GameState['owned']; result: Derived }>()

  return (state: GameState, ctx: DeriveContext): Derived => {
    const hit = cache.get(ctx.entitlements)
    if (hit !== undefined && hit.revision === state.revision && hit.owned === state.owned) return hit.result
    let income: Big = ZERO
    const itemCosts: Record<string, Big> = {}
    for (const item of config.items) {
      const count = Object.hasOwn(state.owned, item.id) ? state.owned[item.id]! : 0
      income = add(income, mul(fromNumber(count), fromNumber(item.baseOutput)))
      itemCosts[item.id] = mul(fromNumber(item.baseCost), pow(growth, count))
    }
    const result = deepFreeze({ incomePerSecond: income, itemCosts })
    cache.set(ctx.entitlements, { revision: state.revision, owned: state.owned, result })
    return result
  }
}
