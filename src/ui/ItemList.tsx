import { GRILL_MASTER_ID } from '../core/index.ts'
import { useGame, useGameView } from './useGame.ts'

// One row. Its figures are selected as formatted strings, so a row re-renders only when what it shows changes.
function Row({ id, name }: { readonly id: string; readonly name: string }) {
  const { format } = useGameView()
  const level = useGame((s) => (id === GRILL_MASTER_ID ? s.state.grillMaster : (s.state.owned[id] ?? 0)))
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

// The item list below the stage (UX-DR1): Grill Master, then the current region's items, each with its level and cost. The
// buy controls are Story 10.2's; here the list is read-only text.
export function ItemList() {
  const { config } = useGameView()
  const region = useGame((s) => s.state.region)
  const ids = config.regions[region]?.itemIds ?? []
  const items = ids.flatMap((id) => {
    const item = config.items.find((candidate) => candidate.id === id)
    return item === undefined ? [] : [{ id, name: item.name }]
  })
  return (
    <section aria-labelledby="equipment-heading" class="items">
      <h2 id="equipment-heading">Equipment</h2>
      <ul aria-label="Equipment">
        <Row key={GRILL_MASTER_ID} id={GRILL_MASTER_ID} name="Grill Master" />
        {items.map((item) => (
          <Row key={item.id} id={item.id} name={item.name} />
        ))}
      </ul>
    </section>
  )
}
