import { ZERO, add, fromNumber, gt, mul, sub } from '../big/index.ts'
import type { GameConfig } from '../config/index.ts'
import type { createRival } from '../rival/index.ts'
import { NO_CONTEXT } from '../state/context.ts'
import type { ContextSource } from '../state/context.ts'
import { StateError } from '../state/error.ts'
import { deepFreeze } from '../state/freeze.ts'
import { UNSAVED_BOUNDARY_KINDS, bumpRevision } from '../state/state.ts'
import type { Derived, DeriveContext, GameState, OfflineSummary } from '../state/types.ts'
import { createClockGuard } from './guard.ts'

export type { OfflineSummary }

// Nothing is bought, won or spawned while away (A-1), so the win check never runs here.
export const createSettle = (
  config: GameConfig,
  derive: (state: GameState, ctx: DeriveContext) => Derived,
  rival: Pick<ReturnType<typeof createRival>, 'share'>,
  context: ContextSource = NO_CONTEXT,
  // The achievement evaluator (Story 8.1). The Cash and Shares totals advance while away, so a total achievement can
  // unlock; it never runs the win check (A-1), so a win an unlock makes possible is recorded at the next boundary or action.
  after: (state: GameState, ctx: DeriveContext, awaySeconds: number) => GameState = (state) => state,
) => {
  const { RIVAL_OFFLINE_RATE } = config.balance
  const { offersWelcomeBack } = createClockGuard(config)

  return (state: GameState, awaySeconds: number): { state: GameState; summary: OfflineSummary } => {
    // One context for the whole settle, so its before and after figures cannot use different sets.
    const ctx = context()
    if (typeof awaySeconds !== 'number' || !Number.isFinite(awaySeconds) || awaySeconds < 0)
      throw new StateError(`away seconds must be a finite number >= 0, got ${String(awaySeconds)}`)

    // A running event is a timed effect with time left, settled below as a segment and then dropped. Share is
    // measured without it on both sides, so shareAfter <= shareBefore holds whatever event was running (A-1).
    const event = state.activeEvent
    const quiet = event === null ? state : deepFreeze({ ...state, activeEvent: null })
    // The boost is for an absence that welcomes the player back: a brief one neither uses nor clears it, so hiding the
    // tab for a few seconds does not waste a claim. `plain` is what the absence would credit without it.
    const boost = quiet.beforeYouGo
    const plain = boost === null ? derive(quiet, ctx) : derive(deepFreeze({ ...quiet, beforeYouGo: null }), ctx)
    const lifted = boost === null ? plain : derive(quiet, ctx)
    const spent = boost !== null && offersWelcomeBack(Math.min(awaySeconds, lifted.offlineCapSeconds))
    const d = spent ? lifted : plain
    const shareBefore = rival.share(quiet, ctx)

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
          departureEvent: null,
          boostCashEarned: ZERO,
          boostSharesEarned: ZERO,
        }),
      }

    // Only a `yours` event changes what is earned; a rival one acts on the share, which is read once from the curve.
    const yours = event !== null && event.target === 'yours'
    const creditedFor = (figures: Derived) => Math.min(awaySeconds, figures.offlineCapSeconds)
    // One function for both figures, so the added earnings cannot drift from what is credited.
    const earn = (figures: Derived) => {
      const credited = creditedFor(figures)
      // The segment is capped by the credited seconds, not by the whole absence.
      const segment = yours ? Math.min(credited, Math.max(0, event.endsAt - state.time)) : 0
      const multiplier = yours ? event.multiplier : 1
      const effective = segment * multiplier + (credited - segment)
      return {
        credited,
        segment,
        cashEarned: mul(figures.incomeBeforeEvents, fromNumber(figures.offlineRate * effective)),
      }
    }
    const { credited, segment, cashEarned } = earn(d)
    const boostCashEarned = spent ? sub(cashEarned, earn(plain).cashEarned) : ZERO
    // Shares ignore a running event, as before; only the rate and the cap differ between the boosted and the plain figures.
    const sharesFor = (figures: Derived) =>
      mul(figures.sharesPerSecond, fromNumber(figures.offlineRate * creditedFor(figures)))
    const sharesEarned = sharesFor(d)
    const boostSharesEarned = spent ? sub(sharesEarned, sharesFor(plain)) : ZERO

    let cashPercent: number | null = null
    if (
      yours &&
      segment > 0 &&
      event.multiplier !== 1 &&
      gt(mul(d.incomeBeforeEvents, fromNumber(d.offlineRate * credited)), ZERO)
    ) {
      // Income and rate cancel from the comparison. Rounded credits can differ even for a neutral event.
      const percent = (segment / credited) * (event.multiplier - 1) * 100
      if (Number.isFinite(percent)) cashPercent = percent
    }
    const departureEvent =
      event === null
        ? null
        : {
            id: event.id,
            name: config.events.find(({ id }) => id === event.id)?.name ?? event.id,
            shareAtDeparture: rival.share(state, ctx),
            cashPercent,
          }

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
        cashEarned: add(state.cashEarned, cashEarned),
        shares: add(state.shares, sharesEarned),
        sharesEarned: add(state.sharesEarned, sharesEarned),
        arrivedAt,
        activeEvent: null,
        // No customer appears offline, and one present when the player left has gone by the time they are back.
        customer: null,
        customerBoost: null,
        boundaries: state.boundaries.filter((b) => !UNSAVED_BOUNDARY_KINDS.includes(b.kind)),
        // Credited seconds count as time held for dominance (A-6); the record is made from `time - heldSince`.
        win: state.win === null ? null : { ...state.win, heldSince },
        // Time away counts towards the shared mini-game cooldown: its end is a sim time and `time` did not move.
        // Floored at 0, where the cooldown is over for any `time`, so absence after absence cannot push it toward -Infinity.
        minigameReadyAt: Math.max(0, state.minigameReadyAt - awaySeconds),
        beforeYouGo: spent ? null : state.beforeYouGo,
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
      shareAfter: rival.share(settled, ctx),
      departureEvent,
      boostCashEarned,
      boostSharesEarned,
    })
    // A later worthwhile absence replaces a claimed record because time away reopens the cooldown. An absence that
    // earned nothing makes none: a claim would pay 0 and still burn the shared cooldown.
    const welcomed =
      offersWelcomeBack(credited) && gt(cashEarned, ZERO)
        ? deepFreeze({
            ...settled,
            welcomeBack: { summary, claimed: false, bonus: null },
            // A game open for the old offer would pay on the new one: it closes. A boost game needs nothing that was replaced.
            offlineSession: settled.offlineSession?.route === 'welcomeBack' ? null : settled.offlineSession,
          })
        : settled
    return { state: after(welcomed, ctx, awaySeconds), summary }
  }
}
