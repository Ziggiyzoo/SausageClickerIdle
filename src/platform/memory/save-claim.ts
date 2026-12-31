import type { SaveClaim } from '../../core/ports/index.ts'

export type FakeSaveClaim = SaveClaim & {
  // Another page takes the claim and this one is told at once, as the web `storage` event tells an open page.
  takeElsewhere(): void
  // Another page takes it and this one is not told, as a frozen or cached page is not: only `held` shows it.
  takeElsewhereQuietly(): void
  takes(): number
}

export const createFakeSaveClaim = (): FakeSaveClaim => {
  let held = true
  let takes = 0
  const lost = new Set<() => void>()
  return {
    take: () => {
      takes++
      held = true
    },
    held: () => held,
    onLost: (cb) => {
      // Wrapped so subscribing one function twice gives two independent subscriptions.
      const entry = () => cb()
      lost.add(entry)
      return () => void lost.delete(entry)
    },
    // Runs every subscriber still subscribed and rethrows the first error, like the lifecycle fake.
    takeElsewhere: () => {
      held = false
      let failure: { error: unknown } | undefined
      for (const cb of [...lost]) {
        if (!lost.has(cb)) continue
        try {
          cb()
        } catch (error) {
          failure ??= { error }
        }
      }
      if (failure !== undefined) throw failure.error
    },
    takeElsewhereQuietly: () => {
      held = false
    },
    takes: () => takes,
  }
}
