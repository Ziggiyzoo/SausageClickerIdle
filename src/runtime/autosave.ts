import type { Core, GameEvent } from '../core/index.ts'
import type { Platform, TimerHandle, Unsubscribe } from '../core/ports/index.ts'
import type { Runtime } from './runtime.ts'
import type { SaveStore, WriteOutcome } from './save-store.ts'

// Every 30 s (architecture 9.2). A constant here, not a balance key (owner decision OD1).
export const AUTOSAVE_INTERVAL_MS = 30_000

// Why a save is written. `moveOn`, `import` and `migration` are the forced rotations of architecture 9.2.
export type SaveReason = 'timer' | 'hidden' | 'pagehide' | 'moveOn' | 'afterMoveOn' | 'import' | 'migration'
const FORCED: readonly SaveReason[] = ['moveOn', 'import', 'migration']

export type Autosave = {
  // Subscribes and arms the timer. Call it before `runtime.start()`: the runtime discards events raised while nobody
  // listens and keeps no buffer (owner decision OD2), and the start itself can raise some.
  start(): void
  stop(): void
  // Writes now. A forced reason also moves the new save into backup 1 and shifts the older backups. Resolves with
  // nothing when the runtime is not running (a halted or stopped runtime must not overwrite a good save), and rejects
  // for a state that cannot be written. Stories 7.3 and 7.4 call it before a migration and before an import commits.
  saveNow(reason: SaveReason): Promise<WriteOutcome | undefined>
}

export type AutosaveDeps = {
  readonly runtime: Pick<Runtime, 'getSaveInput' | 'isRunning' | 'onCheckpoint' | 'onEvents'>
  // `apply` tells a Move on that will act (a different state) from one the core refuses (the same object).
  readonly core: Pick<Core, 'apply'>
  readonly store: SaveStore
  readonly platform: Pick<Platform, 'clock' | 'timers'>
  readonly reportError: (error: unknown) => void
}

export const createAutosave = ({ runtime, core, store, platform, reportError }: AutosaveDeps): Autosave => {
  let off: Unsubscribe[] = []
  let timer: TimerHandle | undefined

  const saveNow = (reason: SaveReason): Promise<WriteOutcome | undefined> => {
    if (!runtime.isRunning()) return Promise.resolve(undefined)
    const input = runtime.getSaveInput()
    const savedAt = platform.clock.wallNow()
    return store.write(input.state, {
      savedAt,
      highWater: input.highWater ?? savedAt,
      force: FORCED.includes(reason),
      urgent: reason === 'hidden' || reason === 'pagehide',
    })
  }

  // A trigger has nobody to tell but the error report: the game goes on, and the next trigger tries again.
  const trigger = (reason: SaveReason): void => {
    saveNow(reason).then(
      (outcome) => {
        if (outcome !== undefined && !outcome.ok)
          reportError(new Error(`The save could not be written to ${outcome.failedKeys.join(', ')}.`))
      },
      (error: unknown) => reportError(error),
    )
  }

  const arm = () => {
    timer = platform.timers.after(AUTOSAVE_INTERVAL_MS, () => {
      timer = undefined
      if (!runtime.isRunning()) return
      trigger('timer')
      arm()
    })
  }

  return {
    start: () => {
      if (off.length > 0) return
      off = [
        runtime.onCheckpoint((checkpoint) => {
          if (checkpoint.reason === 'hidden' || checkpoint.reason === 'pagehide') trigger(checkpoint.reason)
          else if (checkpoint.action.type === 'moveOn') {
            const { state } = runtime.getSaveInput()
            if (core.apply(state, checkpoint.action) !== state) trigger('moveOn')
          }
        }),
        // The `beforeMoveOn` event arrives after the move, so it saves the new location at once; the state Move on left is
        // the checkpoint above.
        runtime.onEvents((events: readonly GameEvent[]) => {
          if (events.some((event) => event.type === 'beforeMoveOn')) trigger('afterMoveOn')
        }),
      ]
      arm()
    },
    stop: () => {
      for (const unsubscribe of off) unsubscribe()
      off = []
      if (timer !== undefined) platform.timers.cancel(timer)
      timer = undefined
    },
    saveNow,
  }
}
