import type { ActionName, GameInput } from '../../minigames/types.ts'

export type KeyLike = {
  readonly key: string
  readonly ctrlKey?: boolean
  readonly altKey?: boolean
  readonly metaKey?: boolean
}

// Arrows, Space, Enter and Escape always work. Letters and digits are single-character shortcuts, so they follow the
// "Keyboard shortcuts" setting (WCAG 2.1.4, GDD D20), and a game stays completable with it off.
const ALWAYS: Readonly<Record<string, ActionName>> = {
  ' ': 'primary',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
  Enter: 'confirm',
  Escape: 'cancel',
}
const LETTERS: Readonly<Record<string, ActionName>> = { a: 'left', d: 'right', w: 'up', s: 'down' }

export const keyToInput = (
  event: KeyLike,
  { characterKeys }: { readonly characterKeys: boolean },
): GameInput | null => {
  if (event.ctrlKey === true || event.altKey === true || event.metaKey === true) return null
  const always = Object.hasOwn(ALWAYS, event.key) ? ALWAYS[event.key] : undefined
  if (always !== undefined) return { kind: 'action', name: always }
  if (!characterKeys) return null
  const letter = Object.hasOwn(LETTERS, event.key.toLowerCase()) ? LETTERS[event.key.toLowerCase()] : undefined
  if (letter !== undefined) return { kind: 'action', name: letter }
  if (/^[1-9]$/.test(event.key)) return { kind: 'select', index: Number(event.key) - 1 }
  return null
}
