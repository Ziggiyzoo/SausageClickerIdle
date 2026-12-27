import { fromNumber } from '../core/big/index.ts'
import { GRILL_MASTER_ID } from '../core/index.ts'
import { useGame, useGameView } from './useGame.ts'

// One row. Its figures are selected as formatted strings, so a row re-renders only when what it shows changes.
function Row({ id, name }: { readonly id: string; readonly name: string }) {
  const { format } = useGameView()
  const level = useGame((s) =>
    format(fromNumber(id === GRILL_MASTER_ID ? s.state.grillMaster : (s.state.owned[id] ?? 0))),
  )
  const cost = useGame((s) => {
    const price = s.derived.itemCosts[id]
    return price === undefined ? '' : format(price)
  })
  return (
    <li>
      <span class="item-name">{name}</span>
      <span class="item-figures">
        Level {level}
        {cost === '' ? '' : `, costs £${cost}`}
      </span>
    </li>
  )
}

// Read-only text: the buy controls are Story 10.2's.
export function ItemList() {
  const { config } = useGameView()
  const region = useGame((s) => s.state.region)
  const ids = config.regions[region]?.itemIds ?? []
  const items = ids.flatMap((id) => {
    const item = config.items.find((candidate) => candidate.id === id)
    return item === undefined ? [] : [{ id, name: item.name }]
  })
  return (
    <section class="items">
      <h2 id="equipment-heading">Equipment</h2>
      <ul aria-labelledby="equipment-heading">
        <Row key={GRILL_MASTER_ID} id={GRILL_MASTER_ID} name="Grill Master" />
        {items.map((item) => (
          <Row key={item.id} id={item.id} name={item.name} />
        ))}
      </ul>
    </section>
  )
}
