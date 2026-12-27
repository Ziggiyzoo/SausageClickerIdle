// Where an error nobody can act on goes: the console, and the problems log that the player message and Copy diagnostics read.
// One function, passed to every consumer, so a test can pin what it does (the wiring in main.ts was once unchecked). It
// never throws: the callers call it from catch blocks.
export const createReportError =
  ({ log, record }: { readonly log: (error: unknown) => void; readonly record: (error: unknown) => void }) =>
  (error: unknown): void => {
    try {
      log(error)
    } catch {
      // A console that throws must not stop the record.
    }
    try {
      record(error)
    } catch {
      // A record that throws (a redraw that fails) must not turn a caught error into an uncaught one.
    }
  }
