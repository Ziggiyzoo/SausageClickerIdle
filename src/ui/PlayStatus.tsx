import { Num } from './Figure.tsx'
import { useGame, useGameView, useSay } from './useGame.ts'

export function PlayStatus() {
  const { format } = useGameView()
  const say = useSay()
  const cash = useGame((s) => format(s.state.cash))
  const cashSaid = useGame((s) => say(s.state.cash))
  const income = useGame((s) => format(s.derived.incomePerSecond))
  const incomeSaid = useGame((s) => say(s.derived.incomePerSecond))
  return (
    <p class="play-status">
      <span class="play-cash">
        Cash £<Num visual={cash} spoken={cashSaid} />
      </span>{' '}
      <span class="play-income">
        Income £<Num visual={income} spoken={incomeSaid} /> per second
      </span>
    </p>
  )
}
