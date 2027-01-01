import { fromNumber, gte } from '../core/big/index.ts'
import type { Big } from '../core/big/index.ts'
import { GRILL_MASTER_ID } from '../core/index.ts'
import type { BuyAmount, Core, GameState } from '../core/index.ts'
import type { Snapshot } from '../runtime/index.ts'
import { equipmentRows } from './play.ts'
import type { PlayProps } from './play.ts'
import { Num } from './Figure.tsx'
import { useGame, useGameView, useSay } from './useGame.ts'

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
  shortcutDigit,
}: {
  readonly id: string
  readonly name: string
  readonly play: PlayProps
  readonly shortcutDigit?: string
}) {
  const { core, format, buyAmount } = useGameView()
  const say = useSay()
  const level = useGame((s) => format(fromNumber(levelOf(s.state, id))))
  const levelSaid = useGame((s) => say(fromNumber(levelOf(s.state, id))))
  const cost = useGame((s) => {
    const price = s.derived.itemCosts[id]
    return price === undefined ? '' : format(price)
  })
  const costSaid = useGame((s) => {
    const price = s.derived.itemCosts[id]
    return price === undefined ? '' : say(price)
  })
  // The amount follows the stored setting once bulk-buy is unlocked (Story 8.5); the screen redraws when either changes.
  const amount = buyAmount?.() ?? 1
  const detail = useGame((s) => {
    const plan = amount === 1 ? null : planOf(core, s, id, amount)
    return plan === null ? '' : ` ${format(fromNumber(plan.count))} for £${format(plan.cost)}`
  })
  const detailSaid = useGame((s) => {
    const plan = amount === 1 ? null : planOf(core, s, id, amount)
    return plan === null ? '' : ` ${say(fromNumber(plan.count))} for £${say(plan.cost)}`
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
        Level <Num visual={level} spoken={levelSaid} />
        {cost === '' ? null : (
          <>
            , costs £<Num visual={cost} spoken={costSaid} />
          </>
        )}
      </span>
      {short ? (
        <span class="item-short" id={`short-${id}`}>
          Not enough Cash yet
        </span>
      ) : null}
      {/* The button's name keeps the written figure (WCAG 2.5.3 Label in Name); the words are its description. */}
      {detailSaid === detail ? null : (
        <span class="visually-hidden" id={`buy-said-${id}`}>
          {detailSaid.trim()}
        </span>
      )}
      <button
        type="button"
        class={short ? 'buy-short' : undefined}
        aria-describedby={
          [short ? `short-${id}` : '', detailSaid === detail ? '' : `buy-said-${id}`].join(' ').trim() || undefined
        }
        aria-keyshortcuts={shortcutDigit}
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
  const rows = equipmentRows(config, region)
  const digit = (row: number) => (shortcuts && row < 9 ? String(row + 1) : undefined)
  return (
    <section class="items">
      <h2 id="equipment-heading">Equipment</h2>
      {shortcuts ? (
        <p class="key-hint">
          Keys 1 to {Math.min(rows.length, 9)} buy the equipment in this order. They work while focus is on Click Grill
          Master, on this list or on anything else on the play screen that is not a tab.
        </p>
      ) : null}
      <ul aria-labelledby="equipment-heading" role="list">
        {rows.map((row, i) => (
          <Row key={row.id} id={row.id} name={row.name} play={play} shortcutDigit={digit(i)} />
        ))}
      </ul>
    </section>
  )
}
