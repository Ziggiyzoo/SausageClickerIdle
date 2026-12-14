export type Entitlements = {
  owned(sku: string): boolean
  restore(): Promise<void>
}
