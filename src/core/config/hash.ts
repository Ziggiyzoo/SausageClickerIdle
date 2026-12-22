import type { GameConfig } from './schema.ts'

// Keys sorted at every level, so insertion order never changes the hash. Arrays keep their
// order because it is meaning (tier order, item order).
export const canonical = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    return `{${entries.map(([k, x]) => `${JSON.stringify(k)}:${canonical(x)}`).join(',')}}`
  }
  return JSON.stringify(value)
}

// FNV-1a, 64-bit. Not cryptographic: the hash names a config in saves and reports and gates
// nothing (architecture 6.5). Pure arithmetic keeps core free of crypto and Node imports.
export const configHash = (config: GameConfig): string => {
  let h = 0xcbf29ce484222325n
  for (const byte of new TextEncoder().encode(canonical(config))) {
    h ^= BigInt(byte)
    h = (h * 0x100000001b3n) & 0xffffffffffffffffn
  }
  return h.toString(16).padStart(16, '0')
}
