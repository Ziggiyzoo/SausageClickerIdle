import type { Clock, FrameHandle, FrameScheduler, Lifecycle, Unsubscribe } from '../core/ports/index.ts'
import { createSession } from '../minigames/host.ts'
import type { Claim, Session } from '../minigames/host.ts'
import type { GameInput, MiniGame } from '../minigames/types.ts'
import { createInputQueue } from '../ui/input/index.ts'
import type { MiniGameHostProps } from '../ui/MiniGameHost.tsx'

export type FocusTarget = 'playArea' | 'resume' | 'result'

export type MiniGameControllerDeps = {
  readonly frames: FrameScheduler
  // Frame time comes from the monotonic clock only, as the runtime's does (architecture 7.1).
  readonly clock: Pick<Clock, 'monotonicNow'>
  readonly lifecycle: Pick<Lifecycle, 'onHidden' | 'onVisible' | 'isHidden'>
  // The window losing focus; the shell supplies it (the lifecycle port has only page visibility).
  readonly onBlur: (cb: () => void) => Unsubscribe
  // What Relaxed timing multiplies by, read once when a session opens.
  readonly timeScale: () => number
  // The "Keyboard shortcuts" setting.
  readonly characterKeys: () => boolean
  readonly redraw: () => void
  // Moves focus into the drawn session (WCAG 2.4.3); the shell looks the element up after the redraw.
  readonly focus: (target: FocusTarget) => void
}

// `claim` mode hands the score to `onClaim` once; `none` mode (the Arcade, Phase 2) offers no claim and has no handler.
export type OpenOptions = {
  readonly seed: number
  // Where focus goes when the session is closed.
  readonly returnFocus?: () => void
} & ({ readonly rewards: 'none' } | { readonly rewards: 'claim'; readonly onClaim: (claim: Claim) => void })

type Open = {
  readonly name: string
  readonly game: MiniGame
  readonly session: Session<unknown>
  readonly options: OpenOptions
  announcement: string
  claimed: boolean
}

// Runs one session at a time on the frame scheduler and pauses it when the page hides or the window blurs. It holds no
// dispatch and pays nothing: a claim goes to the caller. The session is in memory only, so a closed or reloaded tab has none
// (architecture 11).
export const createMiniGameController = ({
  frames,
  clock,
  lifecycle,
  onBlur,
  timeScale,
  characterKeys,
  redraw,
  focus,
}: MiniGameControllerDeps) => {
  let current: Open | null = null
  let handle: FrameHandle | null = null
  let last = 0
  const queue = createInputQueue()
  const listeners = new Set<(open: boolean) => void>()

  const notify = (open: boolean) => {
    for (const listener of [...listeners]) listener(open)
  }
  const stopFrames = () => {
    if (handle !== null) frames.cancel(handle)
    handle = null
  }
  const schedule = () => {
    handle = frames.request(() => {
      handle = null
      pump()
      if (current?.session.status() === 'playing') schedule()
    })
  }
  // Plays the time since the last pump, then notices a finish.
  const pump = () => {
    if (current === null || current.session.status() !== 'playing') return
    const now = clock.monotonicNow()
    // The clock never goes backwards (the port's contract); the floor keeps a bad reading from throwing in the host.
    current.session.advance(Math.max(0, now - last), queue.drain())
    last = now
    if (current.session.status() === 'finished') {
      const score = current.session.result()!.score
      current.announcement = `Finished. Your score is ${score}.`
      stopFrames()
      redraw()
      focus('result')
      return
    }
    redraw()
  }
  const pause = () => {
    if (current === null || current.session.status() !== 'playing') return
    // Time up to this moment counts: what is lost is only what a pause skips.
    pump()
    if (current.session.status() !== 'playing') return
    stopFrames()
    queue.clear()
    current.session.pause()
    current.announcement = 'Paused. Choose Resume to carry on.'
    redraw()
  }
  const resume = () => {
    if (current === null || current.session.status() !== 'paused') return
    current.session.resume()
    current.announcement = ''
    last = clock.monotonicNow()
    schedule()
    redraw()
    focus('playArea')
  }
  const close = () => {
    if (current === null) return
    const { options } = current
    stopFrames()
    queue.clear()
    current = null
    redraw()
    notify(false)
    options.returnFocus?.()
  }

  lifecycle.onHidden(pause)
  lifecycle.onVisible(() => {
    if (current?.session.status() === 'paused') focus('resume')
  })
  onBlur(pause)

  return {
    isOpen: () => current !== null,
    // Story 9.5 reads this to stop a customer's stay while its session is open (OD6).
    onOpenChange: (listener: (open: boolean) => void): Unsubscribe => {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    open: (entry: { readonly game: MiniGame; readonly name: string }, options: OpenOptions) => {
      if (current !== null) throw new Error('a mini-game session is already open')
      const session = createSession({
        game: entry.game,
        seed: options.seed,
        timeScale: timeScale(),
        rewards: options.rewards,
      })
      session.start()
      current = {
        name: entry.name,
        game: entry.game,
        session,
        options,
        announcement: `${entry.name} started.`,
        claimed: false,
      }
      queue.clear()
      last = clock.monotonicNow()
      notify(true)
      if (lifecycle.isHidden()) {
        session.pause()
        current.announcement = 'Paused. Choose Resume to carry on.'
      } else schedule()
      redraw()
      focus(session.status() === 'paused' ? 'resume' : 'playArea')
    },
    close,
    props: (): MiniGameHostProps | null => {
      if (current === null) return null
      const open = current
      const { session } = open
      const result = session.result()
      const status = session.status()
      const claim = result?.claim ?? null
      const handler = open.options.rewards === 'claim' ? open.options.onClaim : null
      // Once only, and the session closes whether or not the handler throws, so a claim cannot be taken twice.
      const onClaim =
        claim !== null && handler !== null
          ? () => {
              if (open.claimed || current !== open) return
              open.claimed = true
              try {
                handler(claim)
              } finally {
                close()
              }
            }
          : undefined
      return {
        gameId: open.game.id,
        name: open.name,
        hint: open.game.hint,
        status: status === 'finished' ? 'finished' : status === 'paused' ? 'paused' : 'playing',
        announcement: open.announcement,
        score: session.score(),
        secondsLeft: Math.max(0, Math.ceil((session.limitMs() - session.elapsedMs()) / 1000)),
        gameState: session.gameState(),
        characterKeys: characterKeys(),
        result: result === null ? null : { score: result.score, claimable: claim !== null },
        onInput: (input: GameInput) => {
          if (session.status() === 'playing') queue.push(input)
        },
        onResume: resume,
        ...(onClaim === undefined ? {} : { onClaim }),
        onClose: close,
      }
    },
  }
}
export type MiniGameController = ReturnType<typeof createMiniGameController>
