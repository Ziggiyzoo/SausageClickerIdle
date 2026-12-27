import { artSlots, slotsFilledIn } from '../data/artSlots.ts'
import { ArtCard } from './ArtCard.tsx'
import { useGame, useGameView } from './useGame.ts'

const PHASE = 1
const slotById = (id: string) => artSlots.find((slot) => slot.id === id)
const customers = slotsFilledIn(PHASE).filter((slot) => slot.kind === 'customer')

// Customers have a slot too, so a later art pass changes no layout. The customer component of Story 9.1 is drawn by the shell
// below the stage; these cards are the art slots only.
export function Stage() {
  const { config } = useGameView()
  const region = useGame((s) => s.state.region)
  const location = useGame((s) => s.state.location)
  const place = config.regions[region]?.locations[location]
  const stand = slotById(`stand-${region + 1}`)
  const shop = slotById(`rival-shop-${region + 1}`)
  return (
    <section aria-labelledby="stage-heading" class="stage">
      <h2 id="stage-heading">{place === undefined ? 'The stage' : `${place.name}: you against ${place.rivalName}`}</h2>
      <div class="stage-row">
        {stand === undefined ? null : <ArtCard slot={stand} />}
        {shop === undefined ? null : <ArtCard slot={shop} note={place?.rivalName} />}
      </div>
      <ul class="customer-slots" aria-label="Customer types" role="list">
        {customers.map((slot) => (
          <li key={slot.id}>
            <ArtCard slot={slot} />
          </li>
        ))}
      </ul>
    </section>
  )
}
