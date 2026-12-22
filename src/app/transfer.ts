import { SaveError } from '../core/index.ts'
import type { Core, LoadedSave } from '../core/index.ts'
import type { GameConfig } from '../core/config/index.ts'
import type { Platform } from '../core/ports/index.ts'
import type { Autosave, Runtime, SaveStore, WriteOutcome } from '../runtime/index.ts'

// Export and import for the shell (architecture 9.4). The pipeline up to a loaded state is `core.save.importText`; this
// file is what surrounds it: the preview, the backup of the game being replaced, the write, and the file name.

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

// Checks the text and builds what the player is asked to confirm. Writes nothing and touches no running game. A refusal
// carries the `SaveError` message and nothing else, so no stack or library text reaches the screen.
export const prepareImport = (core: Core, config: GameConfig, input: string): PrepareResult => {
  let loaded: LoadedSave
  try {
    loaded = core.save.importText(input)
  } catch (error) {
    const reason = error instanceof SaveError ? error.message : 'This save could not be read.'
    return { ok: false, message: `${reason} ${UNCHANGED}` }
  }
  const { region, location } = loaded.state
  const place = config.regions[region]
  return {
    ok: true,
    prepared: {
      loaded,
      preview: {
        dimension: DIMENSION,
        region: place?.name ?? 'an unknown region',
        location: place?.locations[location]?.name ?? 'an unknown location',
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
}

const commitImport = async ({ store, prepared, platform, backUp, retire }: Commit): Promise<CommitResult> => {
  if (backUp !== undefined) {
    let kept: WriteOutcome | undefined
    try {
      kept = await backUp()
    } catch {
      kept = undefined
    }
    if (kept?.ok !== true) {
      return {
        ok: false,
        stage: 'backup',
        retired: false,
        message: `A copy of your current game could not be stored first, so nothing was imported. ${UNCHANGED} If the game has stopped, reload the page and try again; otherwise free some space on this device and try again.`,
      }
    }
  }
  retire?.()
  const { loaded } = prepared
  let outcome: WriteOutcome | undefined
  try {
    // `highWater` is the imported game's own, so the next load settles the time since it was last played as for any save.
    // `savedAt` is now, because it is when this envelope is written: the backups are spaced by it, and an old stamp would
    // make the next two autosaves shift the replaced game down from backup 1 to backup 3.
    outcome = await store.write(loaded.state, { savedAt: platform.clock.wallNow(), highWater: loaded.meta.highWater })
  } catch {
    outcome = undefined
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
export const commitToGame = (game: RunningGame, prepared: PreparedImport, platform: Clocked): Promise<CommitResult> =>
  commitImport({
    store: game.store,
    prepared,
    platform,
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
): Promise<CommitResult> => commitImport({ store: screen.store, prepared, platform })

// `sausage-clicker-<date>.json`, the UTC date of the wall clock; a clock that is not a date gives no date.
export const exportFileName = (wallMs: number): string => {
  const date = new Date(wallMs)
  return Number.isNaN(date.getTime())
    ? 'sausage-clicker.json'
    : `sausage-clicker-${date.toISOString().slice(0, 10)}.json`
}

// The running game as it would be saved now, as a code and as a file (the same envelope JSON). Reads only.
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
}) => {
  const input = () => {
    const { state, highWater } = runtime.getSaveInput()
    const savedAt = platform.clock.wallNow()
    return { state, meta: { gameVersion, savedAt, highWater: highWater ?? savedAt } }
  }
  return {
    text: (): string => {
      const { state, meta } = input()
      return core.save.exportText(state, meta)
    },
    file: (): { readonly name: string; readonly content: string } => {
      const { state, meta } = input()
      return { name: exportFileName(meta.savedAt), content: core.save.encode(state, meta) }
    },
  }
}
