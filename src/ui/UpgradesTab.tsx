import { ZERO, fromNumber, gt, gte } from '../core/big/index.ts'
import { dividendKey } from '../core/index.ts'
import { BeforeYouGo } from './BeforeYouGo.tsx'
import type { OfflineOffersProps } from './OfflineOffers.tsx'
import { nextDividendPct, dividendSeconds, nightShiftHours } from './upgrades.ts'
import { shownNumber } from './play.ts'
import type { PlayProps } from './play.ts'
import { Num } from './Figure.tsx'
import { useGame, useGameView, useSay } from './useGame.ts'

function DividendRow({
  region,
  location,
  play,
}: {
  readonly region: number
  readonly location: number
  readonly play: PlayProps
}) {
  const { config, format } = useGameView()
  const say = useSay()
  const line = useGame((s) => s.derived.dividends.find((l) => l.region === region && l.location === location))
  const short = useGame((s) => {
    const own = s.derived.dividends.find((l) => l.region === region && l.location === location)
    // A price of 0 (no income to price it from) is refused by the core, so it reads as short too.
    return own !== undefined && (!gt(own.upgradeCost, ZERO) || !gte(s.state.cash, own.upgradeCost))
  })
  if (line === undefined) return null
  const name = config.regions[region]?.locations[location]?.name ?? 'Location'
  const id = dividendKey(region, location)
  const next = shownNumber(nextDividendPct(config.balance, line.pct) * 100)
  const secondsValue = fromNumber(dividendSeconds(config.balance, line.level))
  return (
    <li>
      <span class="item-name">
        {name}: £<Num visual={format(line.income)} spoken={say(line.income)} />
        /s
      </span>
      <span class="item-figures">{shownNumber(line.pct * 100)}% of your current location's income</span>
      {line.maxed ? (
        <span class="item-figures">The {name} dividend is at its cap.</span>
      ) : (
        <>
          <span class="item-figures" id={`dividend-cost-${id}`}>
            {gt(line.upgradeCost, ZERO) ? (
              <>
                Costs £<Num visual={format(line.upgradeCost)} spoken={say(line.upgradeCost)} />,{' '}
                {/* Issue #133: priced on the best income, not the income now, so a move on does not cheapen it. */}
                <Num visual={format(secondsValue)} spoken={say(secondsValue)} /> seconds of your best income
              </>
            ) : (
              'No price yet: earn some income first'
            )}
          </span>
          {short ? (
            <span class="item-short" id={`dividend-short-${id}`}>
              Not enough Cash yet
            </span>
          ) : null}
          <button
            type="button"
            class={short ? 'buy-short' : undefined}
            aria-describedby={short ? `dividend-cost-${id} dividend-short-${id}` : `dividend-cost-${id}`}
            onClick={() => play.onBuyDividend(region, location)}
          >
            Upgrade {name} dividend to {next}%
          </button>
        </>
      )}
    </li>
  )
}

function Dividends({ play }: { readonly play: PlayProps }) {
  const { format } = useGameView()
  const say = useSay()
  const lines = useGame((s) => s.derived.dividends)
  const best = useGame((s) => s.derived.bestIncome)
  const ended = useGame((s) => s.state.endOfSlice)
  return (
    <section aria-label="Dividends">
      <h3>Dividends</h3>
      {/* Issue #143: the figure both upgrades are priced on, shown even with no dividend line to price. */}
      <p>
        Best income: £<Num visual={format(best)} spoken={say(best)} />
        /s
      </p>
      {lines.length === 0 ? (
        ended ? (
          <p>
            No dividends to show: the location you are in does not pay one to itself, and there is no next location to
            move on to.
          </p>
        ) : (
          <p>No dividends yet. Win a location and move on, and it will pay you a share of what you earn.</p>
        )
      ) : (
        <ul role="list">
          {lines.map((l) => (
            <DividendRow key={dividendKey(l.region, l.location)} region={l.region} location={l.location} play={play} />
          ))}
        </ul>
      )}
    </section>
  )
}

function NightShift({ play }: { readonly play: PlayProps }) {
  const { config, format } = useGameView()
  const say = useSay()
  const line = useGame((s) => s.derived.nightShift)
  const short = useGame((s) => {
    const own = s.derived.nightShift
    return !own.maxed && (!gt(own.cost, ZERO) || !gte(s.state.cash, own.cost))
  })
  const { NIGHT_SHIFT_RATE_STEP, NIGHT_SHIFT_CAP_STEP_HOURS } = config.balance
  const hours = shownNumber(NIGHT_SHIFT_CAP_STEP_HOURS)
  const priceHours = nightShiftHours(config.balance, line.level)
  return (
    <section aria-label="Night Shift">
      <h3>Night Shift</h3>
      <p>
        Night Shift is at level {line.level} of {line.maxLevel}. Each level raises what you earn while you are away by{' '}
        {shownNumber(NIGHT_SHIFT_RATE_STEP * 100)}% of your income, and raises the most you can earn by {hours}{' '}
        {hours === '1' ? 'hour' : 'hours'}.
      </p>
      {line.maxed ? (
        <p>Night Shift is at its top level.</p>
      ) : (
        <>
          <p id="night-shift-cost">
            {gt(line.cost, ZERO) ? (
              <>
                Costs £<Num visual={format(line.cost)} spoken={say(line.cost)} />, {shownNumber(priceHours)}{' '}
                {priceHours === 1 ? 'hour' : 'hours'} of your best income
              </>
            ) : (
              'No price yet: earn some income first'
            )}
          </p>
          {short ? (
            <p class="item-short" id="night-shift-short">
              Not enough Cash yet
            </p>
          ) : null}
          <button
            type="button"
            class={short ? 'buy-short' : undefined}
            aria-describedby={short ? 'night-shift-cost night-shift-short' : 'night-shift-cost'}
            onClick={play.onBuyNightShift}
          >
            Buy Night Shift level {line.level + 1}
          </button>
        </>
      )}
    </section>
  )
}

export function UpgradesTab({
  play,
  offlineOffers,
}: {
  readonly play: PlayProps
  readonly offlineOffers?: OfflineOffersProps
}) {
  return (
    <>
      <Dividends play={play} />
      <NightShift play={play} />
      {offlineOffers === undefined ? null : <BeforeYouGo offers={offlineOffers} />}
      {play.upgradeNote === '' ? null : <p class="panel-note">{play.upgradeNote}</p>}
    </>
  )
}
