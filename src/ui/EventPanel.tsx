import { ZERO, div, fromNumber, gt, mul, toNumber } from '../core/big/index.ts'
import { LiveRegion } from './LiveRegion.tsx'
import { effectOf, secondsLeft, wholeSecondsLeft } from './play.ts'
import { useGame, useGameView } from './useGame.ts'

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1)

function EventDetails() {
  const { config } = useGameView()
  const name = useGame((s) => {
    const id = s.state.activeEvent?.id
    return config.events.find((e) => e.id === id)?.name ?? id ?? ''
  })
  const effect = useGame((s) => {
    const event = s.state.activeEvent
    return event === null ? '' : capital(effectOf(event.target, event.multiplier))
  })
  const left = useGame((s) => {
    const event = s.state.activeEvent
    return event === null ? 0 : wholeSecondsLeft(event.endsAt, s.state.time)
  })
  // The goal is this location's income before events times the event's counter factor, as the core's own counter reads it.
  const percent = useGame((s) => {
    const event = s.state.activeEvent
    if (event === null) return 0
    const goal = mul(s.derived.locationIncomeBeforeEvents, fromNumber(event.counterFactor))
    if (!gt(goal, ZERO)) return 0
    const ratio = toNumber(div(event.counter, goal))
    // The epsilon keeps a quarter from reading as 24% when the Big division lands a hair under it.
    return Number.isFinite(ratio) ? Math.min(100, Math.max(0, Math.floor(ratio * 100 + 1e-9))) : 0
  })
  return (
    <div class="event-details">
      <p class="event-name">{name}</p>
      <p>{effect}</p>
      <p>{secondsLeft(left)}</p>
      <p>
        Counter: {percent}% <progress aria-label="Counter progress" max={100} value={percent} />
      </p>
      <p>Click Grill Master to counter it.</p>
    </div>
  )
}

// A rival event (FR48): its name, effect, time left and counter progress as text and a progress element, so no part of it rests
// on color. The region is always in the page and its live region always mounted, so the start and the end are announced
// (WCAG 4.1.3).
export function EventPanel({ note, seq }: { readonly note: string; readonly seq: number }) {
  const active = useGame((s) => s.state.activeEvent !== null)
  return (
    <section aria-label="Rival event" class="event-panel">
      <LiveRegion text={note} seq={seq} />
      {active ? <EventDetails /> : null}
    </section>
  )
}
