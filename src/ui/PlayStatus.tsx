import { useGame, useGameView } from './useGame.ts'

// The Cash in hand and what it grows by. Selected as the formatted text, so it re-renders only when the words change.
export function PlayStatus() {
  const { format } = useGameView()
  const cash = useGame((s) => format(s.state.cash))
  const income = useGame((s) => format(s.derived.incomePerSecond))
  return (
    <p class="play-status">
      <span class="play-cash">Cash £{cash}</span> <span class="play-income">Income £{income} per second</span>
    </p>
  )
}
