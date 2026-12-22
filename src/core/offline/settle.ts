import { ZERO, add, fromNumber, mul } from '../big/index.ts'
import type { Big } from '../big/index.ts'
import type { GameConfig } from '../config/index.ts'
import type { createRival } from '../rival/index.ts'
import { StateError } from '../state/error.ts'
import { deepFreeze } from '../state/freeze.ts'
import { EVENT_BOUNDARY_KINDS, bumpRevision } from '../state/state.ts'
import type { Derived, DeriveContext, GameState, OfflineSummary } from '../state/types.ts'
import { createClockGuard } from './guard.ts'

export type { OfflineSummary }

const CONTEXT: DeriveContext = { entitlements: new Set() }

// Nothing is bought, won or spawned while away (A-1), so the win check never runs here.
export const createSettle = (
  config: GameConfig,
  derive: (state: GameState, ctx: DeriveContext) => Derived,
  rival: Pick<ReturnType<typeof createRival>, 'share'>,
) => {
  const { RIVAL_OFFLINE_RATE } = config.balance
  const { offersWelcomeBack } = createClockGuard(config)

  return (state: GameState, awaySeconds: number): { state: GameState; summary: OfflineSummary } => {
    if (typeof awaySeconds !== 'number' || !Number.isFinite(awaySeconds) || awaySeconds < 0)
      throw new StateError(`away seconds must be a finite number >= 0, got ${String(awaySeconds)}`)

    // A running event is a timed effect with time left, settled below as a segment and then dropped. Share is
    // measured without it on both sides, so shareAfter <= shareBefore holds whatever event was running (A-1).
    const event = state.activeEvent
    const quiet = event === null ? state : deepFreeze({ ...state, activeEvent: null })
    const d = derive(quiet, CONTEXT)
    const shareBefore = rival.share(quiet, CONTEXT)

    // The running event keeps running: no time was missed, so there is nothing to drop it for.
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
    const yours = event !== null && event.target === 'yours'
    // The segment is capped by the credited seconds, not by the whole absence.
    const segment = yours ? Math.min(credited, Math.max(0, event.endsAt - state.time)) : 0
    const multiplier = yours ? event.multiplier : 1
    const effective = segment * multiplier + (credited - segment)
    const cashEarned = mul(d.incomeBeforeEvents, fromNumber(d.offlineRate * effective))
    const sharesEarned = mul(d.sharesPerSecond, fromNumber(d.offlineRate * credited))

    // The rival gets a tenth of the whole absence, however little of it was credited (A-3). Moving `arrivedAt` back
    // is the same as adding to its seconds, and keeps `time` where step left it.
    const arrivedAt = state.arrivedAt - RIVAL_OFFLINE_RATE * awaySeconds
    const heldSince = state.win === null ? 0 : state.win.heldSince - credited
    if (!Number.isFinite(arrivedAt) || !Number.isFinite(state.time - arrivedAt) || !Number.isFinite(heldSince))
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
        win: state.win === null ? null : { ...state.win, heldSince },
        // Time away counts towards the shared mini-game cooldown: its end is a sim time and `time` did not move.
        minigameReadyAt: state.minigameReadyAt - awaySeconds,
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
    // A short absence leaves an older pending record alone; a worthwhile one replaces it, claimed or not.
    const welcomed = offersWelcomeBack(credited)
      ? deepFreeze({ ...settled, welcomeBack: { summary, claimed: false, bonus: null } })
      : settled
    return { state: welcomed, summary }
  }
}
