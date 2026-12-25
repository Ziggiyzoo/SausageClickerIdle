import type { GameInput } from '../../minigames/types.ts'

export type Rect = { readonly left: number; readonly top: number; readonly width: number; readonly height: number }

// A press inside the play area, as 0..1 of its width and height. Pointer Events unify mouse, touch and pen.
export const pointToInput = (clientX: number, clientY: number, rect: Rect): GameInput | null => {
  if (![clientX, clientY, rect.left, rect.top, rect.width, rect.height].every(Number.isFinite)) return null
  if (rect.width <= 0 || rect.height <= 0) return null
  const x = (clientX - rect.left) / rect.width
  const y = (clientY - rect.top) / rect.height
  if (x < 0 || x > 1 || y < 0 || y > 1) return null
  return { kind: 'point', x, y }
}
