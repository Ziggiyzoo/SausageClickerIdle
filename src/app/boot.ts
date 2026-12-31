import type { Core, GameState } from '../core/index.ts'
import type { Platform } from '../core/ports/index.ts'
import { createAutosave, createRuntime, createSaveStore } from '../runtime/index.ts'
import type { Autosave, Runtime, SaveStore, SlotFailure } from '../runtime/index.ts'

export type BootReady = {
  readonly status: 'ready'
  readonly runtime: Runtime
  readonly autosave: Autosave
  readonly store: SaveStore
  // True for a first visit and for a game the player started after a failed load.
  readonly newGame: boolean
  // Set when `current` could not be used and a backup was loaded instead.
  readonly restoredFrom: { readonly backup: 1 | 2 | 3; readonly savedAt: number } | null
}
// Every key that is present failed to load. Nothing runs and nothing is written until the player chooses: the damaged
// keys stay in storage (architecture 9.2). `startNewGame` is that choice, and importing a save (Story 7.4) is the other: it
// writes through `store`, which has loaded and so knows what each key holds.
export type BootFailed = {
  readonly status: 'failed'
  readonly failures: readonly SlotFailure[]
  readonly store: SaveStore
  startNewGame(): BootReady
}
export type BootResult = BootReady | BootFailed

export type BootDeps = {
  readonly core: Core
  readonly platform: Platform
  readonly gameVersion: string
  // Starts a new game; a loaded save carries its own streams.
  readonly seed: number
  readonly reportError: (error: unknown) => void
  readonly onSaveResult?: (stored: boolean) => void
  // Runs before the runtime starts, for what must subscribe first: a loaded game's absence is settled inside `start()`,
  // so a welcome-back listener registered after it would miss the offer.
  readonly beforeStart?: (runtime: Runtime) => void
  // Told once when a page of the game opened later has taken the save (fix one-tab-saves). The runtime has stopped by
  // then, even if its stop threw, and this page writes nothing again until it reloads.
  readonly onSuperseded?: () => void
}

// Loads the game from storage and starts it. The autosave is armed before the runtime starts so that nothing the
// start raises goes to nobody (owner decision OD2; the runtime keeps no buffer).
export const bootGame = async ({
  core,
  platform,
  gameVersion,
  seed,
  reportError,
  onSaveResult,
  beforeStart,
  onSuperseded,
}: BootDeps): Promise<BootResult> => {
  // Before the load, so a page opened earlier finds the claim gone before its next write and this page reads the newest save
  // that page made. Not quite all: a browser may run two pages in separate processes, each holding its own copy of
  // `localStorage` that the other's writes reach a few milliseconds late. A save the earlier page issues in that window can
  // land after this page's read, and this page's next save replaces it (architecture 9.2).
  platform.saveClaim.take()
  const store = createSaveStore({ storage: platform.storage, save: core.save, gameVersion })
  const result = await store.load()

  const launch = (
    start: { readonly state: GameState; readonly highWater: number } | null,
    restoredFrom: BootReady['restoredFrom'],
  ): BootReady => {
    const runtime = createRuntime({
      core,
      platform,
      seed,
      reportError,
      ...(start === null ? {} : { state: start.state, highWater: start.highWater }),
    })
    const autosave = createAutosave({
      runtime,
      core,
      store,
      platform,
      reportError,
      ...(onSaveResult === undefined ? {} : { onResult: onSaveResult }),
      // A stop that throws (a bad clock) is reported here, not thrown: a throw from the shell's listener would replace it.
      onSuperseded: () => {
        try {
          runtime.stop()
        } catch (error) {
          reportError(error)
        }
        onSuperseded?.()
      },
    })
    autosave.start()
    try {
      beforeStart?.(runtime)
      runtime.start()
    } catch (error) {
      autosave.stop()
      throw error
    }
    return { status: 'ready', runtime, autosave, store, newGame: start === null, restoredFrom }
  }

  if (result.kind === 'failed') {
    // A second activation of the button must not start a second game on the same keys.
    let started: BootReady | undefined
    return { status: 'failed', failures: result.failures, store, startNewGame: () => (started ??= launch(null, null)) }
  }
  if (result.kind === 'empty') return launch(null, null)
  const { state, meta } = result.loaded
  return launch(
    { state, highWater: meta.highWater },
    result.restoredFrom === null ? null : { backup: result.restoredFrom, savedAt: meta.savedAt },
  )
}
