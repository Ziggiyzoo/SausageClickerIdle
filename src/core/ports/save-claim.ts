import type { Unsubscribe } from './lifecycle.ts'

// Which open page of the game may write its save (fix one-tab-saves). The page that loaded last owns it, so a page left in
// the background cannot write an older game over a newer one. A platform where nothing else can write the save keys (one
// webview) holds it always.
export type SaveClaim = {
  // Makes this page the one that saves. Called before the save is read, so a page that saves after it is caught.
  take(): void
  // False once a page that loaded later has taken it. Synchronous, because a `hidden` or `pagehide` save cannot wait. True
  // when nothing says another page took it: storage that cannot be read, or a claim that was never stored.
  held(): boolean
  // Told when another page takes it, if the platform can tell at once; `held` still catches a page that was not told.
  onLost(cb: () => void): Unsubscribe
}
