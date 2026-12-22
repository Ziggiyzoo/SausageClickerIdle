import { SaveWriteError } from '../runtime/index.ts'
import type { ProblemsProps } from '../ui/Problems.tsx'

export const MAX_LOGGED_ERRORS = 10
export const MAX_ERROR_CHARS = 300

// The text of an error as the diagnostics keep it: the message and nothing else. A stack names files and lines the player
// cannot use and a developer does not need from a report (ASVS 16.5.1: no internal detail in what a user is shown or sends).
const describe = (error: unknown): string => {
  let text: string
  try {
    text = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
  } catch {
    text = 'An error that could not be described'
  }
  // An address can carry a path, a query or a name that is the player's own, so the diagnostics keep none.
  return text
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/\S+/gi, '[address]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_ERROR_CHARS)
}

// What the shell knows has gone wrong. An unexpected error is shown as a fixed plain message (owner decision OD3e); a game
// that is not being saved has its own, which clears when a save stores. Both leave their text in the log for the
// diagnostics. Boot failure and fatal-error routing are Story 10.1.
export const createProblems = ({ redraw }: { readonly redraw: () => void }) => {
  const log: string[] = []
  let unexpected = false
  let saveFailing = false

  return {
    record: (error: unknown): void => {
      const line = describe(error)
      // The same failure every 30 seconds would push every other message out.
      if (log.at(-1) !== line) {
        log.push(line)
        if (log.length > MAX_LOGGED_ERRORS) log.shift()
      }
      if (!(error instanceof SaveWriteError)) unexpected = true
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
      onDismiss: () => {
        unexpected = false
        redraw()
      },
    }),
  }
}
