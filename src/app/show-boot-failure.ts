import type { AppProps } from '../ui/App.tsx'
import type { DiagnosticsProps } from '../ui/Diagnostics.tsx'

export type ShowBootFailureDeps = {
  readonly show: (build: () => AppProps) => void
  // Makes this screen the one the shell's own state (problems, diagnostics) redraws.
  readonly setRedraw: (redraw: () => void) => void
  // The error goes in the log, so Copy diagnostics holds it.
  readonly record: (error: unknown) => void
  readonly reload: () => void
  readonly diagnostics: () => DiagnosticsProps
}

// A game that could not start, or whose first screen could not be built: plain words, Reload and diagnostics without a
// save, never a blank page (Epic 1 retro, Story 7.6).
export const createShowBootFailure =
  ({ show, setRedraw, record, reload, diagnostics }: ShowBootFailureDeps) =>
  (error: unknown): void => {
    const draw = (): void => show(() => ({ bootFailed: { onReload: reload }, diagnostics: diagnostics() }))
    // Set before the error is recorded: recording redraws whichever screen is current, and that must be this one.
    setRedraw(draw)
    record(error)
    draw()
  }
