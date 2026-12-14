export type Unsubscribe = () => void

export type Lifecycle = {
  onHidden(cb: () => void): Unsubscribe
  onVisible(cb: () => void): Unsubscribe
  onPageHide(cb: () => void): Unsubscribe
}
