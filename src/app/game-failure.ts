import type { Autosave, Runtime } from '../runtime/index.ts'
import type { createProblems } from './problems.ts'

// What a running game does when it fails (Story 10.1). A core failure halts the runtime: the autosave stops, so nothing
// more is written, and the player is told the game has stopped. The returned function does the same stop for a draw that
// throws, so the state that broke the render is not saved over the last good game. The runtime is stopped even if the
// autosave's stop throws.
export const routeFailures = ({
  runtime,
  autosave,
  problems,
}: {
  readonly runtime: Pick<Runtime, 'onFailure' | 'stop'>
  readonly autosave: Pick<Autosave, 'stop'>
  readonly problems: Pick<ReturnType<typeof createProblems>, 'halted'>
}): (() => void) => {
  runtime.onFailure((error) => {
    try {
      autosave.stop()
    } finally {
      problems.halted(error)
    }
  })
  return () => {
    try {
      autosave.stop()
    } finally {
      runtime.stop()
    }
  }
}

// A mount that throws leaves a game running and saving that nothing can show: stop it. If a screen was already drawn the
// page looks live, so it says the game has stopped instead of leaving a dismissable generic message over it.
export const mountOrStop = <
  Game extends { readonly runtime: Pick<Runtime, 'stop'>; readonly autosave: Pick<Autosave, 'stop'> },
>({
  ready,
  mount,
  drawn,
  problems,
}: {
  readonly ready: Game
  readonly mount: (ready: Game) => void
  readonly drawn: () => boolean
  readonly problems: Pick<ReturnType<typeof createProblems>, 'halted'>
}): void => {
  try {
    mount(ready)
  } catch (error) {
    try {
      ready.autosave.stop()
    } finally {
      ready.runtime.stop()
    }
    if (drawn()) problems.halted(error)
    throw error
  }
}

// The player is told after the failed draw has finished, because telling redraws the page and the boundary is still inside
// that draw. A stop that throws is reported, not rethrown: it would escape the boundary's componentDidCatch.
export const routeShellError = ({
  stop,
  report,
  problems,
  defer = (fn) => void setTimeout(fn, 0),
}: {
  readonly stop: () => void
  readonly report: (error: unknown) => void
  readonly problems: Pick<ReturnType<typeof createProblems>, 'halted'>
  readonly defer?: (fn: () => void) => void
}): ((error: unknown) => void) => {
  return (error) => {
    try {
      stop()
    } catch (stopError) {
      report(stopError)
    } finally {
      defer(() => problems.halted(error))
    }
  }
}
