export type Clock = {
  /** Epoch milliseconds. The player can edit it, so only the offline gap may use it (architecture 8.3). */
  wallNow(): number
  /** Milliseconds from an arbitrary origin; never goes backwards. Live stepping uses this. */
  monotonicNow(): number
}
