import type { Core, GameEvent } from '../core/index.ts'
import type { Platform, TimerHandle, Unsubscribe } from '../core/ports/index.ts'
import type { Runtime } from './runtime.ts'
import { SAVE_KEYS } from './save-store.ts'
import type { SaveStore, WriteOutcome } from './save-store.ts'

// Every 30 s (architecture 9.2). A constant here, not a balance key (owner decision OD1).
export const AUTOSAVE_INTERVAL_MS = 30_000

// Why a save is written. `moveOn` and `import` are the forced rotations of architecture 9.2. A migration is not one: it runs
// on load before any runtime exists, so `store.load()` writes its backup (Story 7.3). `claim` is ordinary: a claim replaces
// no state, so it writes `current` only.
export type SaveReason = 'timer' | 'hidden' | 'pagehide' | 'moveOn' | 'afterMoveOn' | 'claim' | 'import'
const FORCED: readonly SaveReason[] = ['moveOn', 'import']

// The actions that pay Cash or a boost and start the mini-game cooldown (fix claim-checkpoint, owner decision OD3).
const CLAIMS: readonly string[] = ['claimOfflineGame', 'serveCustomer', 'claimCustomerGame']

// A save that was attempted and not stored: storage refused a key. Distinguished from other errors so the shell can say
// the game is not being saved.
export class SaveWriteError extends Error {
  readonly failedKeys: readonly string[]
  constructor(failedKeys: readonly string[]) {
    super(
      failedKeys.length === 0
        ? 'The save was not written because the game is not running.'
        : `The save could not be written to ${failedKeys.join(', ')}.`,
    )
    this.name = 'SaveWriteError'
    this.failedKeys = failedKeys
  }
}

export type Autosave = {
  // Call it before `runtime.start()`: the runtime discards events raised while nobody listens and keeps no buffer
  // (owner decision OD2), and the start itself can raise some.
  start(): void
  stop(): void
  // A forced reason also moves the new save into backup 1 and shifts the older backups. A runtime that is not running
  // (halted or stopped) must not overwrite a good save: a forced reason then resolves `{ ok: false, failedKeys: [] }`
  // so a caller cannot read it as stored, and any other reason resolves with nothing. Rejects for a state that cannot
  // be written. Story 7.4 calls it with `import` before an import commits.
  saveNow(reason: SaveReason): Promise<WriteOutcome | undefined>
}

export type AutosaveDeps = {
  readonly runtime: Pick<Runtime, 'getSaveInput' | 'isRunning' | 'onCheckpoint' | 'onEvents'>
  // `apply` tells a Move on that will act (a different state) from one the core refuses (the same object).
  readonly core: Pick<Core, 'apply'>
  readonly store: SaveStore
  readonly platform: Pick<Platform, 'clock' | 'timers' | 'lifecycle' | 'saveClaim'>
  readonly reportError: (error: unknown) => void
  // Told after each autosave trigger that tried to write: true when the current save stored (a failed backup alone still
  // says true), false when it did not. Lets the shell show, and then clear, a notice.
  readonly onResult?: (stored: boolean) => void
  // Told once, in a later microtask, when a page that loaded later has taken the save (fix one-tab-saves). The autosave has
  // stopped for good by then; the caller stops the runtime and tells the player. Deferred so that a check made inside the
  // runtime's own checkpoint or lifecycle callback does not stop the runtime while it is still in that callback.
  readonly onSuperseded?: () => void
}

const NOT_STORED: WriteOutcome = { ok: false, failedKeys: [] }

export const createAutosave = ({
  runtime,
  core,
  store,
  platform,
  reportError,
  onResult,
  onSuperseded,
}: AutosaveDeps): Autosave => {
  let off: Unsubscribe[] = []
  let timer: TimerHandle | undefined
  // Once another page has the save this page never writes it again, even if the claim later reads as held (its key
  // removed): only a reload, which takes the claim afresh, saves here again.
  let superseded = false

  const stop = () => {
    for (const unsubscribe of off) unsubscribe()
    off = []
    if (timer !== undefined) platform.timers.cancel(timer)
    timer = undefined
  }

  const yieldSave = () => {
    if (superseded) return
    superseded = true
    stop()
    void Promise.resolve().then(() => {
      try {
        onSuperseded?.()
      } catch (error) {
        reportError(error)
      }
    })
  }

  // `async` so that a throw before the write (a bad clock) rejects instead of escaping the timer callback.
  const saveNow = async (reason: SaveReason): Promise<WriteOutcome | undefined> => {
    const forced = FORCED.includes(reason)
    if (!runtime.isRunning()) return forced ? NOT_STORED : undefined
    // Asked before every write, `hidden` and `pagehide` included: a page that was not told of the takeover finds out here.
    if (superseded || !platform.saveClaim.held()) {
      yieldSave()
      return forced ? NOT_STORED : undefined
    }
    const input = runtime.getSaveInput()
    const savedAt = platform.clock.wallNow()
    return store.write(input.state, {
      savedAt,
      highWater: input.highWater ?? savedAt,
      force: forced,
      urgent: reason === 'hidden' || reason === 'pagehide',
    })
  }

  // A listener that throws must not stop the error report that follows it.
  const tell = (stored: boolean): void => {
    try {
      onResult?.(stored)
    } catch (error) {
      reportError(error)
    }
  }

  // A trigger has nobody to tell but the error report: the game goes on, and the next trigger tries again.
  const trigger = (reason: SaveReason): void => {
    saveNow(reason).then(
      (outcome) => {
        if (outcome === undefined) return
        // No failed key means nothing was attempted (a forced save with the runtime stopped): that is not a storage failure,
        // so the notice stays as it was. Only a backup that failed leaves the game saved: the notice is about the game,
        // the error report about every key.
        if (outcome.ok || outcome.failedKeys.length > 0) {
          tell(outcome.ok || !outcome.failedKeys.includes(SAVE_KEYS.current))
        }
        if (!outcome.ok) reportError(new SaveWriteError(outcome.failedKeys))
      },
      (error: unknown) => {
        // A state or a clock that cannot be written is also a game that is not being saved.
        tell(false)
        reportError(error)
      },
    )
  }

  const arm = () => {
    timer = platform.timers.after(AUTOSAVE_INTERVAL_MS, () => {
      timer = undefined
      if (!runtime.isRunning()) return
      // Armed first: a trigger that throws must not end autosaving for good.
      arm()
      trigger('timer')
    })
  }

  return {
    start: () => {
      if (superseded || off.length > 0) return
      off = [
        runtime.onCheckpoint((checkpoint) => {
          if (checkpoint.reason === 'hidden' || checkpoint.reason === 'pagehide') trigger(checkpoint.reason)
          else if (checkpoint.action.type === 'moveOn') {
            const { state } = runtime.getSaveInput()
            if (core.apply(state, checkpoint.action) !== state) trigger('moveOn')
          } else if (CLAIMS.includes(checkpoint.action.type)) {
            // The checkpoint comes before the action applies, so the dry run says whether the claim will act (a refusal
            // returns the same object) and the save waits one microtask: `dispatch` is synchronous, and `getSaveInput` then
            // reads the state the claim left. A page that lost the save is still refused by `saveNow`.
            const { state } = runtime.getSaveInput()
            if (core.apply(state, checkpoint.action) !== state) void Promise.resolve().then(() => trigger('claim'))
          }
        }),
        // The `beforeMoveOn` event arrives after the move, so it saves the new location at once; the state Move on left is
        // the checkpoint above.
        runtime.onEvents((events: readonly GameEvent[]) => {
          if (events.some((event) => event.type === 'beforeMoveOn')) trigger('afterMoveOn')
        }),
        platform.saveClaim.onLost(yieldSave),
        // A frozen or cached page was not told: it finds out when the player comes back to it, before playing on there.
        platform.lifecycle.onVisible(() => {
          if (!platform.saveClaim.held()) yieldSave()
        }),
      ]
      arm()
    },
    stop,
    saveNow,
  }
}
