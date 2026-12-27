import { secondsLeft, shownNumber } from './play.ts'
import { useGame } from './useGame.ts'

// The boost's start is announced with the serve, so only its end is told here.
export function BoostPanel({ note }: { readonly note: string }) {
  const text = useGame((s) => {
    const boost = s.state.customerBoost
    if (boost === null) return ''
    return `Food critic boost: income x${shownNumber(boost.multiplier)}, ${secondsLeft(Math.max(0, Math.ceil(boost.endsAt - s.state.time)))}`
  })
  return (
    <section aria-label="Food critic boost" class="boost-panel">
      <div aria-live="polite" aria-atomic="true">
        {note}
      </div>
      {text === '' ? null : <p>{text}</p>}
    </section>
  )
}
