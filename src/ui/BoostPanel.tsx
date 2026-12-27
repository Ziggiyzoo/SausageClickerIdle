import { LiveRegion } from './LiveRegion.tsx'
import { secondsLeft, shownNumber, wholeSecondsLeft } from './play.ts'
import { useGame } from './useGame.ts'

// The boost's start is announced with the serve, so only its end is told here.
export function BoostPanel({ note, seq }: { readonly note: string; readonly seq: number }) {
  const text = useGame((s) => {
    const boost = s.state.customerBoost
    if (boost === null) return ''
    return `Food critic boost: income x${shownNumber(boost.multiplier)}, ${secondsLeft(wholeSecondsLeft(boost.endsAt, s.state.time))}`
  })
  return (
    <section aria-label="Food critic boost" class="boost-panel">
      <LiveRegion text={note} seq={seq} />
      {text === '' ? null : <p>{text}</p>}
    </section>
  )
}
