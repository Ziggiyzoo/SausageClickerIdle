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

// An error caught by the shell's boundary (Story 10.2), such as a selector that throws on a store-driven redraw: the game is
// stopped at once so it saves nothing more, and the player is told after the draw that failed has finished, because telling
// redraws the page and the boundary is still inside a draw.
export const routeShellError = ({
  stop,
  problems,
  defer = (fn) => void setTimeout(fn, 0),
}: {
  readonly stop: () => void
  readonly problems: Pick<ReturnType<typeof createProblems>, 'halted'>
  readonly defer?: (fn: () => void) => void
}): ((error: unknown) => void) => {
  return (error) => {
    try {
      stop()
    } finally {
      defer(() => problems.halted(error))
    }
  }
}
