export type Unsubscribe = () => void

export type Lifecycle = {
  onHidden(cb: () => void): Unsubscribe
  onVisible(cb: () => void): Unsubscribe
  onPageHide(cb: () => void): Unsubscribe
  /** Current visibility, for a game that starts in a background tab and so gets no `onHidden` first. */
  isHidden(): boolean
}
