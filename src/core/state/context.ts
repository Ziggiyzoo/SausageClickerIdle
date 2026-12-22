import type { DeriveContext } from './types.ts'

// One source of the entitlement context for every derive call the core makes (Epic 2 retro F3). `createCore` builds it
// from the shell's supplier; the default is for a test of one part alone. Derive memoizes on the Set's identity, so a
// source returns the same context object for as long as its supplier returns the same set.
export type ContextSource = () => DeriveContext

export const EMPTY_ENTITLEMENTS: ReadonlySet<string> = new Set<string>()
const NONE: DeriveContext = Object.freeze({ entitlements: EMPTY_ENTITLEMENTS })
export const NO_CONTEXT: ContextSource = () => NONE

export const createContextSource = (supplier: () => ReadonlySet<string>): ContextSource => {
  let last: DeriveContext | undefined
  return () => {
    const set = supplier()
    // Paid unlocks are a Set from the shell (architecture 8); anything else is a wiring fault, not an empty set.
    if (!(set instanceof Set)) throw new TypeError('the entitlements supplier must return a Set of sku strings')
    if (last === undefined || last.entitlements !== set) last = Object.freeze({ entitlements: set })
    return last
  }
}
