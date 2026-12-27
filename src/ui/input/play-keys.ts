import type { PlayProps } from '../play.ts'
import { commandForKey } from './keymap.ts'
import type { PlayKey } from './keymap.ts'

type KeyEventLike = PlayKey & {
  readonly defaultPrevented: boolean
  readonly isComposing?: boolean
  readonly target: EventTarget | null
  preventDefault(): void
}

const isField = (target: EventTarget | null): boolean => {
  const el = target as { localName?: string; isContentEditable?: boolean } | null
  return (
    el?.isContentEditable === true ||
    el?.localName === 'input' ||
    el?.localName === 'textarea' ||
    el?.localName === 'select'
  )
}

// Trap: a mini-game's play area marks the keys it plays with preventDefault, and a `defaultPrevented` event must never also buy.
// Only a key that did something is marked handled, so a digit with no row or B while locked is not swallowed.
export const handlePlayKey = (event: KeyEventLike, shortcuts: boolean, play: PlayProps): void => {
  if (event.defaultPrevented || event.isComposing === true || isField(event.target)) return
  const command = commandForKey(event, { shortcuts })
  if (command === null || command.kind === 'activate') return
  const acted = command.kind === 'buy' ? play.onBuyNth(command.index) : play.onCycleBuyAmount()
  if (acted) event.preventDefault()
}
