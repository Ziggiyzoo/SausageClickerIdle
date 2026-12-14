import type { Entitlements } from '../../core/ports/index.ts'

// The web build sells nothing, so no SKU is ever owned.
export const createWebEntitlements = (): Entitlements => ({
  owned: () => false,
  restore: () => Promise.resolve(),
})
