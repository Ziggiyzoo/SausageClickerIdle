import type { DeriveContext } from './types.ts'

// One source of the entitlement context for every derive call the core makes (Epic 2 retro F3). `createCore` builds it
// from the shell's supplier; the default is for a test of one part alone. Derive memoizes on the Set's identity, so a
// source returns the same context object for as long as its supplier returns the same set.
export type ContextSource = () => DeriveContext

// A Set that refuses every change made through its own methods: `ReadonlySet` is a type only, and `Object.freeze` does
// not stop `add` on a Set, so the shared default would otherwise be one caller's grant to every core built without a
// supplier. It stays a `Set` because the context source requires one of a supplier.
class FrozenSet extends Set<string> {
  override add(): never {
    throw new TypeError('the empty entitlement set cannot be changed')
  }
  override delete(): never {
    throw new TypeError('the empty entitlement set cannot be changed')
  }
  override clear(): never {
    throw new TypeError('the empty entitlement set cannot be changed')
  }
}
export const EMPTY_ENTITLEMENTS: ReadonlySet<string> = Object.freeze(new FrozenSet())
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
