import { ZERO, add, fromNumber, mul } from '../big/index.ts'
import type { Big } from '../big/index.ts'
import type { GameConfig } from '../config/index.ts'
import type { createRival } from '../rival/index.ts'
import { StateError } from '../state/error.ts'
import { deepFreeze } from '../state/freeze.ts'
import { EVENT_BOUNDARY_KINDS, bumpRevision } from '../state/state.ts'
import type { Derived, DeriveContext, GameState } from '../state/types.ts'

export type OfflineSummary = {
  readonly awaySeconds: number
  readonly creditedSeconds: number
  readonly cashEarned: Big
  readonly sharesEarned: Big
  readonly capped: boolean
  readonly rate: number
  readonly shareBefore: number
  readonly shareAfter: number
}

const CONTEXT: DeriveContext = { entitlements: new Set() }

// Architecture 8.1: a closed form with no iteration and no RNG. Nothing is bought, won or spawned while away (A-1), so
// the win check never runs here, and time, boundaries and `pending` are left for `step` to carry on from.
export const createSettle = (
  config: GameConfig,
  derive: (state: GameState, ctx: DeriveContext) => Derived,
  rival: Pick<ReturnType<typeof createRival>, 'share'>,
) => {
  const { RIVAL_OFFLINE_RATE } = config.balance

  return (state: GameState, awaySeconds: number): { state: GameState; summary: OfflineSummary } => {
    if (typeof awaySeconds !== 'number' || !Number.isFinite(awaySeconds) || awaySeconds < 0)
      throw new StateError(`away seconds must be a finite number >= 0, got ${String(awaySeconds)}`)

    // A running event is a timed effect with time left, settled below as a segment and then dropped. Share is
    // measured without it on both sides, so shareAfter <= shareBefore holds whatever event was running (A-1).
    const event = state.activeEvent
    const quiet = event === null ? state : deepFreeze({ ...state, activeEvent: null })
    const d = derive(quiet, CONTEXT)
    const shareBefore = rival.share(quiet, CONTEXT)

    // Nothing was missed, so nothing is settled: the running event keeps running.
    if (awaySeconds === 0)
      return {
        state,
        summary: deepFreeze({
          awaySeconds: 0,
          creditedSeconds: 0,
          cashEarned: ZERO,
          sharesEarned: ZERO,
          capped: false,
          rate: d.offlineRate,
          shareBefore,
          shareAfter: shareBefore,
        }),
      }

    const credited = Math.min(awaySeconds, d.offlineCapSeconds)
    // Only a `yours` event changes what is earned; a rival one acts on the share, which is read once from the curve.
    const segment =
      event !== null && event.target === 'yours' ? Math.min(credited, Math.max(0, event.endsAt - state.time)) : 0
    const multiplier = event === null ? 1 : event.multiplier
    // Income is paid at `offlineRate`; the segment is the part of the credit under the event's multiplier.
    const effective = segment * multiplier + (credited - segment)
    const cashEarned = mul(d.incomeBeforeEvents, fromNumber(d.offlineRate * effective))
    const sharesEarned = mul(d.sharesPerSecond, fromNumber(d.offlineRate * credited))

    // The rival gets a tenth of the whole absence, however little of it was credited (A-3). Moving `arrivedAt` back
    // is the same as adding to its seconds, and keeps `time` where step left it.
    const arrivedAt = state.arrivedAt - RIVAL_OFFLINE_RATE * awaySeconds
    if (!Number.isFinite(arrivedAt) || !Number.isFinite(state.time - arrivedAt))
      throw new StateError('the rival clock cannot hold this absence')

    const settled = bumpRevision(
      deepFreeze({
        ...state,
        cash: add(state.cash, cashEarned),
        shares: add(state.shares, sharesEarned),
        sharesEarned: add(state.sharesEarned, sharesEarned),
        arrivedAt,
        activeEvent: null,
        boundaries: state.boundaries.filter((b) => !EVENT_BOUNDARY_KINDS.includes(b.kind)),
        // Credited seconds count as time held for dominance (A-6); the record is made from `time - heldSince`.
        win: state.win === null ? null : { ...state.win, heldSince: state.win.heldSince - credited },
      }),
    )
    const summary: OfflineSummary = deepFreeze({
      awaySeconds,
      creditedSeconds: credited,
      cashEarned,
      sharesEarned,
      capped: awaySeconds > d.offlineCapSeconds,
      rate: d.offlineRate,
      shareBefore,
      shareAfter: rival.share(settled, CONTEXT),
    })
    return { state: settled, summary }
  }
}
