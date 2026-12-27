import { SaveError } from '../core/index.ts'
import type { Core, LoadedSave } from '../core/index.ts'
import type { GameConfig } from '../core/config/index.ts'
import type { Platform } from '../core/ports/index.ts'
import type { Autosave, Runtime, SaveStore, WriteOutcome } from '../runtime/index.ts'

// The phase 1 game has one dimension; the save has no field for it until the dimension reset exists (Phase 2), which will
// add one with a migration and this reads it then.
const DIMENSION = 1

export type ImportPreview = {
  readonly dimension: number
  readonly region: string
  readonly location: string
  readonly savedAt: number
  readonly gameVersion: string
}
export type PreparedImport = { readonly loaded: LoadedSave; readonly preview: ImportPreview }
export type PrepareResult =
  { readonly ok: true; readonly prepared: PreparedImport } | { readonly ok: false; readonly message: string }

const UNCHANGED = 'Your game has not been changed.'
const FIX = 'Export it again from the other game.'

// A refusal carries the `SaveError` message and nothing else, so no stack or library text reaches the screen (WCAG 3.3.3:
// each says how to fix it, in the message itself or in `FIX`).
export const prepareImport = (
  core: Core,
  config: GameConfig,
  input: string,
  reportError: (error: unknown) => void = () => undefined,
): PrepareResult => {
  let loaded: LoadedSave
  try {
    loaded = core.save.importText(input)
  } catch (error) {
    // A refusal is the player's text being wrong; anything else is a fault the diagnostics should hold.
    if (!(error instanceof SaveError)) reportError(error)
    const reason = error instanceof SaveError ? error.message : 'This save could not be read.'
    return { ok: false, message: `${reason} ${/again/.test(reason) ? '' : `${FIX} `}${UNCHANGED}` }
  }
  const { region, location } = loaded.state
  // `importText` has checked that both exist.
  const place = config.regions[region]!
  return {
    ok: true,
    prepared: {
      loaded,
      preview: {
        dimension: DIMENSION,
        region: place.name,
        location: place.locations[location]!.name,
        savedAt: loaded.meta.savedAt,
        gameVersion: loaded.meta.gameVersion,
      },
    },
  }
}

export type CommitResult =
  | { readonly ok: true }
  | {
      readonly ok: false
      // `backup`: the game being replaced could not be kept, so nothing was done. `write`: the imported game could not be stored.
      readonly stage: 'backup' | 'write'
      // True when the running game was stopped, so the caller must reload to get one back.
      readonly retired: boolean
      readonly message: string
    }

type Commit = {
  readonly store: SaveStore
  readonly prepared: PreparedImport
  readonly platform: Pick<Platform, 'clock'>
  // The game being replaced, kept first (a forced save, so it is backup 1). Absent when there is no game to keep.
  readonly backUp?: () => Promise<WriteOutcome | undefined>
  // Stops whatever would save over the imported game. Runs after the backup and before the write.
  readonly retire?: () => void
  // Told of a rejection that the result's message cannot carry (the cause), so it reaches the diagnostics. Must not throw: the catch blocks call it unguarded.
  readonly reportError: (error: unknown) => void
}

// The three ways the copy of the game being replaced fails, each with its own cause and next step. None says the stored
// saves are unchanged, because a forced save that failed may have written some of its keys.
const backupMessage = (rejected: boolean, kept: WriteOutcome | undefined): string => {
  if (rejected)
    return 'Your game could not be prepared for a backup, so nothing was imported. Reload the page and try again.'
  if (kept === undefined || kept.failedKeys.length === 0)
    return 'The game has stopped, so it cannot be copied to a backup first and nothing was imported. Reload the page and try again.'
  return 'A copy of your current game could not be stored first, so nothing was imported and your game is still running. Free some space on this device and try again.'
}

const commitImport = async ({
  store,
  prepared,
  platform,
  backUp,
  retire,
  reportError,
}: Commit): Promise<CommitResult> => {
  if (backUp !== undefined) {
    let kept: WriteOutcome | undefined
    let rejected = false
    try {
      kept = await backUp()
    } catch (error) {
      rejected = true
      reportError(error)
    }
    if (kept?.ok !== true) return { ok: false, stage: 'backup', retired: false, message: backupMessage(rejected, kept) }
  }
  retire?.()
  const { loaded } = prepared
  let outcome: WriteOutcome | undefined
  try {
    // `highWater` is the imported game's own, so the next load settles the time since it was last played as for any save.
    // `savedAt` is now, because it is when this envelope is written: the backups are spaced by it, and an old stamp would
    // make the next two autosaves shift the replaced game down from backup 1 to backup 3.
    outcome = await store.write(loaded.state, { savedAt: platform.clock.wallNow(), highWater: loaded.meta.highWater })
  } catch (error) {
    outcome = undefined
    reportError(error)
  }
  if (outcome?.ok === true) return { ok: true }
  return {
    ok: false,
    stage: 'write',
    retired: retire !== undefined,
    message:
      retire === undefined
        ? 'The imported game could not be stored, so nothing was imported. Free some space on this device and try again.'
        : 'The imported game could not be stored. Your own game was copied to backup 1 just before, and nothing was imported. Free some space on this device, then reload the page to carry on with your game.',
  }
}

type RunningGame = { readonly store: SaveStore; readonly autosave: Autosave; readonly runtime: Runtime }
type Clocked = Pick<Platform, 'clock'>

// A running game is saved first as a forced save, which puts it in backup 1, then the autosave and the runtime are
// stopped so nothing writes the old game over the imported one, then the imported game is written to `current`. The caller
// reloads the page so the imported game boots through the ordinary load path. `sc:settings` is never read or written here.
export const commitToGame = (
  game: RunningGame,
  prepared: PreparedImport,
  platform: Clocked,
  reportError: (error: unknown) => void,
): Promise<CommitResult> =>
  commitImport({
    store: game.store,
    prepared,
    platform,
    reportError,
    backUp: () => game.autosave.saveNow('import'),
    retire: () => {
      game.autosave.stop()
      game.runtime.stop()
    },
  })

// With every key failed there is no game to keep: the imported game replaces the damaged `current`, which is the same
// replacement "Start a new game" makes at its first save, and the player has confirmed it.
export const commitToFailed = (
  screen: { readonly store: SaveStore },
  prepared: PreparedImport,
  platform: Clocked,
  reportError: (error: unknown) => void,
): Promise<CommitResult> => commitImport({ store: screen.store, prepared, platform, reportError })

// `toISOString` writes a signed six-digit year outside 0 to 9999, which is no date for a file name.
export const exportFileName = (wallMs: number): string => {
  const date = new Date(wallMs)
  const year = date.getUTCFullYear()
  return year >= 1970 && year <= 9999
    ? `sausage-clicker-${date.toISOString().slice(0, 10)}.json`
    : 'sausage-clicker.json'
}

// The envelope input of the running game, read once: the save file, the SC1 text and the diagnostics all take it from here.
export const saveInput = ({
  runtime,
  platform,
  gameVersion,
}: {
  readonly runtime: Pick<Runtime, 'getSaveInput'>
  readonly platform: Clocked
  readonly gameVersion: string
}) => {
  const { state, highWater } = runtime.getSaveInput()
  const savedAt = platform.clock.wallNow()
  return { state, meta: { gameVersion, savedAt, highWater: highWater ?? savedAt } }
}

export const createExport = ({
  core,
  runtime,
  platform,
  gameVersion,
}: {
  readonly core: Core
  readonly runtime: Pick<Runtime, 'getSaveInput'>
  readonly platform: Clocked
  readonly gameVersion: string
}) => ({
  text: (): string => {
    const { state, meta } = saveInput({ runtime, platform, gameVersion })
    return core.save.exportText(state, meta)
  },
  file: (): { readonly name: string; readonly content: string } => {
    const { state, meta } = saveInput({ runtime, platform, gameVersion })
    return { name: exportFileName(meta.savedAt), content: core.save.encode(state, meta) }
  },
})
