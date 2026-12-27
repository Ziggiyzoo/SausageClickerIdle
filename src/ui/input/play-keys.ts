import type { PlayProps } from '../play.ts'
import { commandForKey } from './keymap.ts'
import type { PlayKey } from './keymap.ts'

type KeyEventLike = PlayKey & {
  readonly defaultPrevented: boolean
  readonly target: EventTarget | null
  preventDefault(): void
}

// A field takes its own characters, so a digit typed into one is not a purchase.
const isField = (target: EventTarget | null): boolean => {
  const el = target as { localName?: string; isContentEditable?: boolean } | null
  return (
    el?.isContentEditable === true ||
    el?.localName === 'input' ||
    el?.localName === 'textarea' ||
    el?.localName === 'select'
  )
}

// The keydown handler of the play area, so a shortcut can only come from a key pressed with focus inside it (WCAG 2.1.4).
// An event that something nearer already handled, such as a mini-game's play area, is left alone.
export const handlePlayKey = (event: KeyEventLike, shortcuts: boolean, play: PlayProps): void => {
  if (event.defaultPrevented || isField(event.target)) return
  const command = commandForKey(event, { shortcuts })
  if (command === null || command.kind === 'activate') return
  event.preventDefault()
  if (command.kind === 'buy') play.onBuyNth(command.index)
  else play.onCycleBuyAmount()
}
