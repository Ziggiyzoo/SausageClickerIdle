import { BALANCE_KEYS, type GameConfig } from './schema.ts'
import { ConfigError } from './error.ts'
import { validateConfig } from './validate.ts'

export type Overrides = Record<string, unknown>

const BLOCKED = new Set(['__proto__', 'constructor', 'prototype'])
const BALANCE = new Set<string>(BALANCE_KEYS)

// `KEY=value` pairs for `--set`. Values are JSON when they parse and strings otherwise.
export const parseOverridePairs = (pairs: readonly string[]): Overrides => {
  const out: Overrides = {}
  for (const pair of pairs) {
    const eq = pair.indexOf('=')
    if (eq < 1) throw new ConfigError(pair, 'override must look like KEY=value')
    const key = pair.slice(0, eq)
    key.split('.').forEach((part) => safeKey(part, key))
    if (Object.hasOwn(out, key)) throw new ConfigError(key, 'override given twice')
    const raw = pair.slice(eq + 1)
    let value: unknown = raw
    try {
      value = JSON.parse(raw)
    } catch {
      // Not JSON: keep the string, which validation will reject if a number was meant.
    }
    out[key] = value
  }
  return out
}

const isPlain = (x: unknown): x is Record<string, unknown> => x !== null && typeof x === 'object' && !Array.isArray(x)

const safeKey = (key: string, where: string): void => {
  if (BLOCKED.has(key)) throw new ConfigError(where, `key "${key}" is not allowed`)
}

// Objects merge key by key; arrays and scalars replace.
const merge = (base: unknown, patch: unknown, where: string): unknown => {
  if (!isPlain(base) || !isPlain(patch)) return patch
  const out: Record<string, unknown> = { ...base }
  for (const [key, value] of Object.entries(patch)) {
    safeKey(key, where)
    out[key] = Object.hasOwn(base, key) ? merge(base[key], value, `${where}.${key}`) : value
  }
  return out
}

// Applies overrides to a copy of `base` and re-validates. A bare balance key (`CLICK_CAP`),
// a dotted path (`items.0.baseCost`) or a nested object (from a JSON file) are all accepted.
export const applyOverrides = (base: GameConfig, overrides: Overrides): GameConfig => {
  let draft: unknown = structuredClone(base)
  // `CLICK_CAP`, `balance.CLICK_CAP` and `{balance:{CLICK_CAP}}` are one target; the later would
  // silently win. Overlap is a prefix match on whole path segments.
  const targets: string[] = []
  for (const [key, value] of Object.entries(overrides)) {
    const parts = BALANCE.has(key) ? ['balance', key] : key.split('.')
    const target = parts.join('.')
    if (targets.some((t) => t === target || t.startsWith(`${target}.`) || target.startsWith(`${t}.`))) {
      throw new ConfigError(key, 'override given twice')
    }
    targets.push(target)
    draft = writePath(draft, parts, value, key)
  }
  try {
    return validateConfig(draft)
  } catch (e) {
    if (e instanceof ConfigError) {
      throw new ConfigError(e.path, `${e.detail} (override ${describe(overrides, e.path)})`)
    }
    throw e
  }
}

const describe = (overrides: Overrides, path: string): string => {
  const hit = Object.keys(overrides).find((k) => path === k || path === `balance.${k}` || path.startsWith(`${k}.`))
  return hit ?? 'merged config'
}

const writePath = (root: unknown, parts: string[], value: unknown, key: string): unknown => {
  if (!isPlain(root) && !Array.isArray(root)) throw new ConfigError(key, 'path does not exist in the config')
  const [head, ...rest] = parts
  safeKey(head!, key)
  const holder = root as Record<string, unknown>
  if (
    Array.isArray(root)
      ? !/^(0|[1-9][0-9]*)$/.test(head!) || Number(head) >= root.length
      : !Object.hasOwn(holder, head!)
  ) {
    throw new ConfigError(key, 'unknown override key')
  }
  const next = rest.length === 0 ? merge(holder[head!], value, key) : writePath(holder[head!], rest, value, key)
  if (Array.isArray(root)) {
    const copy = [...root]
    copy[Number(head)] = next
    return copy
  }
  return { ...holder, [head!]: next }
}
