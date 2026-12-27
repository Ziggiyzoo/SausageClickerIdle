import { fromNumber, gte } from '../core/big/index.ts'
import type { Big } from '../core/big/index.ts'
import { GRILL_MASTER_ID } from '../core/index.ts'
import type { BuyAmount, Core, GameState } from '../core/index.ts'
import type { Snapshot } from '../runtime/index.ts'
import type { PlayProps } from './play.ts'
import { useGame, useGameView } from './useGame.ts'

const levelOf = (state: GameState, id: string): number =>
  id === GRILL_MASTER_ID ? state.grillMaster : (state.owned[id] ?? 0)

// What a press of Buy buys, from the core's own arithmetic: `max` takes as many levels as the Cash covers, and at least the
// one the player is saving for, so the button always names a price.
const planOf = (
  core: Core,
  { state, derived }: Snapshot,
  id: string,
  amount: BuyAmount,
): { count: number; cost: Big } | null => {
  const first = derived.itemCosts[id]
  if (first === undefined) return null
  const room = Number.MAX_SAFE_INTEGER - levelOf(state, id)
  const count = amount === 'max' ? Math.max(1, core.bulk.affordable(first, state.cash, room)) : amount
  return { count, cost: core.bulk.cost(first, count) }
}

// One row. Its figures are selected as formatted strings, so a row re-renders only when what it shows changes.
function Row({
  id,
  name,
  play,
  key9,
}: {
  readonly id: string
  readonly name: string
  readonly play: PlayProps
  // The digit that buys this row, when shortcuts are on and the row has one.
  readonly key9?: string
}) {
  const { core, format, buyAmount } = useGameView()
  const level = useGame((s) => format(fromNumber(levelOf(s.state, id))))
  const cost = useGame((s) => {
    const price = s.derived.itemCosts[id]
    return price === undefined ? '' : format(price)
  })
  // The amount follows the stored setting once bulk-buy is unlocked (Story 8.5); the screen redraws when either changes.
  const amount = buyAmount?.() ?? 1
  const detail = useGame((s) => {
    const plan = amount === 1 ? null : planOf(core, s, id, amount)
    return plan === null ? '' : ` ${format(fromNumber(plan.count))} for £${format(plan.cost)}`
  })
  // In words, not only dimmed (WCAG 1.4.1).
  const short = useGame((s) => {
    const plan = planOf(core, s, id, amount)
    return plan !== null && !gte(s.state.cash, plan.cost)
  })
  return (
    <li>
      <span class="item-name">{name}</span>
      <span class="item-figures">
        Level {level}
        {cost === '' ? '' : `, costs £${cost}`}
      </span>
      {short ? (
        <span class="item-short" id={`short-${id}`}>
          Not enough Cash yet
        </span>
      ) : null}
      <button
        type="button"
        aria-describedby={short ? `short-${id}` : undefined}
        aria-keyshortcuts={key9}
        onClick={() => play.onBuy(id)}
      >
        Buy {name}
        {detail}
      </button>
    </li>
  )
}

export function ItemList({ play, shortcuts = true }: { readonly play: PlayProps; readonly shortcuts?: boolean }) {
  const { config } = useGameView()
  const region = useGame((s) => s.state.region)
  const ids = config.regions[region]?.itemIds ?? []
  const items = ids.flatMap((id) => {
    const item = config.items.find((candidate) => candidate.id === id)
    return item === undefined ? [] : [{ id, name: item.name }]
  })
  const digit = (row: number) => (shortcuts && row < 9 ? String(row + 1) : undefined)
  return (
    <section class="items">
      <h2 id="equipment-heading">Equipment</h2>
      {shortcuts ? (
        <p class="key-hint">Keys 1 to 9 buy the equipment in this order. They work while focus is above the tabs.</p>
      ) : null}
      <ul aria-labelledby="equipment-heading">
        <Row key={GRILL_MASTER_ID} id={GRILL_MASTER_ID} name="Grill Master" play={play} key9={digit(0)} />
        {items.map((item, i) => (
          <Row key={item.id} id={item.id} name={item.name} play={play} key9={digit(i + 1)} />
        ))}
      </ul>
    </section>
  )
}
