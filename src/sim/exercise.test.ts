import { describe, expect, it } from 'vitest'
import { applyOverrides, createCore } from '../core/index.ts'
import type { Core } from '../core/index.ts'
import { config } from '../data/index.ts'
import { probeFormulas } from './exercise.ts'

const core = createCore(config)

describe('probeFormulas', () => {
  it('counts the click cap truncating a burst the bucket cannot pass', () => {
    const { clickCap } = probeFormulas(core)
    expect(clickCap.count).toBeGreaterThan(0)
    expect(clickCap.of).toBe(1)
  })

  it('counts nothing when the bucket passes every click or none', () => {
    const passAll = {
      ...core,
      apply: (s, a) => ({ ...s, clicks: s.clicks + (a.type === 'clickBatch' ? a.count : 0) }),
    } as Core
    const passNone = { ...core, apply: (s) => s } as Core
    expect(probeFormulas(passAll).clickCap.count).toBe(0)
    expect(probeFormulas(passNone).clickCap.count).toBe(0)
  })

  it('counts every signature effect through the real derive', () => {
    expect(probeFormulas(core).signatureEffects).toEqual({ count: 5, of: 5 })
  })

  it('counts one fewer when an effect is neutral', () => {
    const neutral = createCore(applyOverrides(core.config, { SIG_URN_EVENT: 1 }))
    expect(probeFormulas(neutral).signatureEffects).toEqual({ count: 4, of: 5 })
    const flat = createCore(applyOverrides(core.config, { SIG_BUN_GLOBAL: 1, SIG_GM_COUNTER: 1 }))
    expect(probeFormulas(flat).signatureEffects.count).toBe(3)
  })

  it('sizes the burst from the bucket, so a large CLICK_BURST is still truncated', () => {
    const big = createCore(applyOverrides(core.config, { CLICK_BURST: 500 }))
    expect(probeFormulas(big).clickCap.count).toBe(1)
  })

  it('counts nothing, without throwing, when the huge tier is missing', () => {
    const noTier = { ...core, config: { ...core.config, milestoneTiers: [] } } as Core
    expect(probeFormulas(noTier).signatureEffects).toEqual({ count: 0, of: 5 })
  })
})

describe('probeFormulas on extreme or trimmed configs', () => {
  it('fails the click cap cleanly, without throwing, when the burst cannot be asked for', () => {
    const huge = createCore(applyOverrides(core.config, { CLICK_BURST: 5_000_000 }))
    expect(probeFormulas(huge).clickCap).toEqual({ count: 0, of: 1 })
    const fast = createCore(applyOverrides(core.config, { CLICK_CAP: 1e9 }))
    expect(probeFormulas(fast).clickCap).toEqual({ count: 0, of: 1 })
  })

  it('reports signature effects not exercised when a signature item is missing', () => {
    const trimmed = {
      ...core,
      config: { ...core.config, items: core.config.items.filter((i) => i.id !== 'tea-urn') },
    } as Core
    expect(() => probeFormulas(trimmed)).not.toThrow()
    expect(probeFormulas(trimmed).signatureEffects).toEqual({ count: 0, of: 5 })
  })

  it('does not throw when switching an effect off is refused by the config', () => {
    // SIG_URN_EVENT is out of range, so every merged config except the one that resets it is invalid.
    const broken = {
      ...core,
      config: { ...core.config, balance: { ...core.config.balance, SIG_URN_EVENT: 5 } },
    } as Core
    expect(() => probeFormulas(broken)).not.toThrow()
    expect(probeFormulas(broken).signatureEffects.count).toBeLessThan(5)
  })
})
