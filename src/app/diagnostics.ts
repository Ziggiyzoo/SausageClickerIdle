import { SCHEMA_VERSION } from '../core/index.ts'
import type { Core } from '../core/index.ts'
import type { Platform } from '../core/ports/index.ts'
import type { Runtime } from '../runtime/index.ts'
import type { DiagnosticsProps } from '../ui/Diagnostics.tsx'
import { saveInput } from './transfer.ts'

export type DiagnosticsDeps = {
  readonly core: Core
  readonly runtime: Pick<Runtime, 'getSaveInput'>
  readonly platform: Pick<Platform, 'clock'>
  readonly gameVersion: string
  readonly userAgent: string
  // Recent error messages, newest last (see `app/problems.ts`).
  readonly errors: () => readonly string[]
}

const MAX_USER_AGENT_CHARS = 300

// The text "Copy diagnostics" gives (architecture 9.4): the game and schema versions, the config hash, the browser's own
// user-agent string, whether the debug panel was used, the clock marks, the save as the export text, and the recent error
// messages. Nothing about the player: no settings, no other storage, no address. It is the player's to read before sending,
// and the interface says it includes the save. Fixed fields from one snapshot, so the save and the marks agree.
export const createDiagnostics = ({ core, runtime, platform, gameVersion, userAgent, errors }: DiagnosticsDeps) => ({
  text: (): string => {
    const { state, meta } = saveInput({ runtime, platform, gameVersion })
    return JSON.stringify(
      {
        gameVersion,
        schemaVersion: SCHEMA_VERSION,
        configHash: core.configHash,
        userAgent: userAgent.slice(0, MAX_USER_AGENT_CHARS),
        debugUsed: state.debugUsed,
        highWater: meta.highWater,
        savedAt: meta.savedAt,
        errors: errors(),
        saveExport: core.save.exportText(state, meta),
      },
      null,
      2,
    )
  },
})

export type DiagnosticsControllerDeps = {
  readonly diagnostics: { text(): string }
  readonly copy: (text: string) => Promise<void>
  readonly redraw: () => void
}

export const createDiagnosticsController = ({ diagnostics, copy, redraw }: DiagnosticsControllerDeps) => {
  let notice: string | null = null
  let shown: string | null = null
  const say = (next: string, text: string | null) => {
    notice = next
    shown = text
    redraw()
  }
  return {
    props: (): DiagnosticsProps => ({
      notice,
      shown,
      onCopy: () => {
        // Made when pressed, so a clock or state that cannot be written is a message and not a silent click.
        let text: string
        try {
          text = diagnostics.text()
        } catch {
          say('The diagnostics could not be prepared. Reload the page and try again.', null)
          return
        }
        copy(text).then(
          () => say('Copied.', null),
          () => say('Could not copy. Select the text in the box and copy it yourself.', text),
        )
      },
    }),
  }
}
