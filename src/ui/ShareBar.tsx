import { useGame, useGameView } from './useGame.ts'

// The share bar across the top (UX-DR1). The numeric label is the accessible value, so colour is never the only signal
// (architecture 7.3). Rounded to 0.1 so the component re-renders when the figure the player reads changes, not on every
// publish.
export function ShareBar() {
  const { core } = useGameView()
  const percent = useGame((s) => {
    const share = core.rival.share(s.state, core.context())
    return Number.isFinite(share) ? Math.min(100, Math.max(0, Math.round(share * 1000) / 10)) : 0
  })
  return (
    <div class="share-bar">
      <div class="share-bar-label" id="share-bar-label">
        Your market share: {percent}%
      </div>
      <div
        class="share-bar-track"
        role="progressbar"
        aria-labelledby="share-bar-label"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
      >
        <div class="share-bar-fill" style={{ width: `${percent}%` }} />
      </div>
    </div>
  )
}
