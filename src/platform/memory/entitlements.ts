import type { Entitlements } from '../../core/ports/index.ts'

export type MemoryEntitlements = Entitlements & { grant(sku: string): void }

export const createMemoryEntitlements = ({
  owned = [],
  restorable = [],
}: { owned?: readonly string[]; restorable?: readonly string[] } = {}): MemoryEntitlements => {
  const held = new Set(owned)
  const toRestore = [...restorable]
  return {
    owned: (sku) => held.has(sku),
    restore: () => {
      toRestore.forEach((sku) => held.add(sku))
      return Promise.resolve()
    },
    grant: (sku) => void held.add(sku),
  }
}
