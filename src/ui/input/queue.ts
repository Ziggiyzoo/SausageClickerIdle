import type { GameInput } from '../../minigames/types.ts'

export const DEFAULT_QUEUE_LIMIT = 64

// What was pressed since the last frame. The cap bounds a held key, as the host's own cap bounds an `advance`.
export const createInputQueue = (limit = DEFAULT_QUEUE_LIMIT) => {
  let items: GameInput[] = []
  return {
    push: (input: GameInput) => {
      if (items.length < limit) items.push(input)
    },
    drain: (): GameInput[] => {
      const out = items
      items = []
      return out
    },
    clear: () => {
      items = []
    },
  }
}
export type InputQueue = ReturnType<typeof createInputQueue>
