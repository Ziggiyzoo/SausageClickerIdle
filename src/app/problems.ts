import { SaveWriteError } from '../runtime/index.ts'
import type { FocusRow } from '../ui/focus.ts'
import type { ProblemsProps } from '../ui/Problems.tsx'

export const MAX_LOGGED_ERRORS = 10
export const MAX_ERROR_CHARS = 300

// Work on at most this much of a message: the scrubbing patterns below are not linear on a long run of dots.
const MAX_SCRUBBED_CHARS = MAX_ERROR_CHARS * 4

// The text of an error as the diagnostics keep it (architecture 9.4: no personal data). A stack names files and lines the
// player cannot use (ASVS 16.5.1), so only the name and message stay. A SyntaxError keeps its name alone: JSON.parse quotes
// the text it choked on, and that can be what the player pasted into Import. A message can also carry an address, a path or
// an e-mail address, which are the player's own, so each becomes a marker.
const describe = (error: unknown): string => {
  let text: string
  try {
    text =
      error instanceof SyntaxError
        ? error.name
        : error instanceof Error
          ? `${error.name}: ${error.message}`
          : String(error)
  } catch {
    text = 'An error that could not be described'
  }
  return text
    .slice(0, MAX_SCRUBBED_CHARS)
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/\S+/gi, '[address]')
    .replace(/\b(?:data|blob|mailto|javascript):\S*/gi, '[address]')
    .replace(/\bwww\.\S+/gi, '[address]')
    .replace(/\S+@\S+/g, '[address]')
    .replace(/(?:[A-Za-z]:\\|\/)\S*[\\/]\S*/g, '[path]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_ERROR_CHARS)
}

// What the shell knows has gone wrong. An unexpected error is shown as a fixed plain message (owner decision OD3e); a game
// that is not being saved has its own, which clears when a save stores. Both leave their text in the log for the
// diagnostics. A core failure that halted the runtime is its own message (Story 10.1).
export const createProblems = ({
  redraw,
  focus,
}: {
  readonly redraw: () => void
  // Dismissing the message removes the button that held focus (WCAG 2.4.3).
  readonly focus?: (row: FocusRow) => void
}) => {
  const log: string[] = []
  let unexpected = false
  let saveFailing = false
  let stopped = false
  let superseded = false
  const remember = (line: string) => {
    log.push(line)
    if (log.length > MAX_LOGGED_ERRORS) log.shift()
  }

  return {
    record: (error: unknown): void => {
      const line = describe(error)
      const wasUnexpected = unexpected
      if (!(error instanceof SaveWriteError)) unexpected = true
      // The same failure every 30 seconds would push every other message out, and a redraw for it would show nothing new.
      if (log.at(-1) === line && unexpected === wasUnexpected) return
      if (log.at(-1) !== line) remember(line)
      redraw()
    },
    // The runtime halted after a core failure (Story 10.1). The error is logged like any other, and the message stays until
    // the page is reloaded.
    halted: (error: unknown): void => {
      stopped = true
      const line = describe(error)
      if (log.at(-1) !== line) remember(line)
      redraw()
    },
    // A page of the game opened later has taken the save, and this one has stopped (fix one-tab-saves). Nothing went wrong,
    // so nothing is logged, and the message stays until the page is reloaded.
    superseded: (): void => {
      if (superseded) return
      stopped = true
      superseded = true
      redraw()
    },
    saveResult: (stored: boolean): void => {
      if (saveFailing === !stored) return
      saveFailing = !stored
      redraw()
    },
    errors: (): readonly string[] => [...log],
    props: (): ProblemsProps => ({
      unexpected,
      saveFailing,
      stopped,
      superseded,
      onDismiss: () => {
        unexpected = false
        redraw()
        focus?.('problemDismissed')
      },
    }),
  }
}
