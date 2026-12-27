import type { KeyLike } from './keys.ts'

export type PlayCommand =
  { readonly kind: 'activate' } | { readonly kind: 'buy'; readonly index: number } | { readonly kind: 'cycleBuyAmount' }

export type KeyBinding = {
  readonly keys: readonly string[]
  // A single-character shortcut: it follows the "Keyboard shortcuts" setting and works only while the play area has focus
  // (WCAG 2.1.4, GDD D20). Space and Enter are not, because they only do what the browser does on a focused control.
  readonly shortcut: boolean
  readonly command: (key: string) => PlayCommand
}

// The one table of the shell's keys. The mini-game keys are a separate map (keys.ts) because they become `GameInput`.
export const KEYMAP: readonly KeyBinding[] = [
  { keys: [' ', 'Enter'], shortcut: false, command: () => ({ kind: 'activate' }) },
  {
    keys: ['1', '2', '3', '4', '5', '6', '7', '8', '9'],
    shortcut: true,
    command: (key) => ({ kind: 'buy', index: Number(key) - 1 }),
  },
  { keys: ['b', 'B'], shortcut: true, command: () => ({ kind: 'cycleBuyAmount' }) },
]

export type PlayKey = KeyLike & { readonly repeat?: boolean }

// `activate` is a name for what the browser does with Space or Enter on a focused control. Nothing dispatches it, so a press
// cannot count twice; a held Enter repeats the click, and the core's cap bounds those.
export const commandForKey = (event: PlayKey, { shortcuts }: { readonly shortcuts: boolean }): PlayCommand | null => {
  if (event.ctrlKey === true || event.altKey === true || event.metaKey === true) return null
  const row = KEYMAP.find((binding) => binding.keys.includes(event.key))
  if (row === undefined) return null
  if (row.shortcut && (!shortcuts || event.repeat === true)) return null
  return row.command(event.key)
}
