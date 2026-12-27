import { gte } from '../core/big/index.ts'
import { franchiseEffect } from './upgrades.ts'
import type { PlayProps } from './play.ts'
import { Num } from './Figure.tsx'
import { useGame, useGameView, useSay } from './useGame.ts'

function FranchiseRow({ id, play }: { readonly id: string; readonly play: PlayProps }) {
  const { config, format } = useGameView()
  const say = useSay()
  const line = useGame((s) => s.derived.franchise.find((l) => l.id === id))
  const short = useGame((s) => {
    const own = s.derived.franchise.find((l) => l.id === id)
    return own !== undefined && !own.maxed && !gte(s.state.shares, own.cost)
  })
  const entry = config.franchise.find((f) => f.id === id)
  if (line === undefined || entry === undefined) return null
  return (
    <li>
      <span class="item-name">{entry.name}</span>
      <span class="item-figures">
        Level {line.level} of {line.maxLevel}
      </span>
      <span class="item-figures">{franchiseEffect(id, entry.effect, line.level)}</span>
      {line.maxed ? (
        <span class="item-figures">{entry.name} is at its top level.</span>
      ) : (
        <>
          <span class="item-figures" id={`franchise-cost-${id}`}>
            Costs <Num visual={format(line.cost)} spoken={say(line.cost)} /> Shares
          </span>
          {short ? (
            <span class="item-short" id={`franchise-short-${id}`}>
              Not enough Shares yet
            </span>
          ) : null}
          <button
            type="button"
            aria-describedby={short ? `franchise-cost-${id} franchise-short-${id}` : `franchise-cost-${id}`}
            onClick={() => play.onBuyFranchise(id)}
          >
            Buy {entry.name}
          </button>
        </>
      )}
    </li>
  )
}

export function SharesTab({ play }: { readonly play: PlayProps }) {
  const { config, format } = useGameView()
  const say = useSay()
  const balance = useGame((s) => format(s.state.shares))
  const balanceSaid = useGame((s) => say(s.state.shares))
  const rate = useGame((s) => format(s.derived.sharesPerSecond))
  const rateSaid = useGame((s) => say(s.derived.sharesPerSecond))
  return (
    <>
      <section aria-label="Your Shares">
        <h3>Your Shares</h3>
        <p>
          Shares: <Num visual={balance} spoken={balanceSaid} />
        </p>
        <p>
          You earn <Num visual={rate} spoken={rateSaid} /> Shares per second from the locations you have won.
        </p>
      </section>
      <section aria-label="Franchise upgrades">
        <h3>Franchise upgrades</h3>
        <ul role="list">
          {config.franchise.map((f) => (
            <FranchiseRow key={f.id} id={f.id} play={play} />
          ))}
        </ul>
      </section>
      {play.sharesNote === '' ? null : <p class="panel-note">{play.sharesNote}</p>}
    </>
  )
}
