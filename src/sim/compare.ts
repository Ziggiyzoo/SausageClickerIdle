import { decodeBig, toNumber } from '../core/big/index.ts'
import { UsageError } from './args.ts'
import { REPORT_VERSION } from './report.ts'
import type { Report } from './report.ts'

const isRecord = (x: unknown): x is Record<string, unknown> => x !== null && typeof x === 'object' && !Array.isArray(x)

const isString = (x: unknown): boolean => typeof x === 'string'
const isNumber = (x: unknown): boolean => typeof x === 'number' && Number.isFinite(x)
const isOptionalNumber = (x: unknown): boolean => x === undefined || x === null || isNumber(x)

const versionMessage = (version: unknown): string =>
  `report version ${String(version)} cannot be compared (this harness writes ${REPORT_VERSION})`

const isCount = (x: unknown): boolean => x === null || (typeof x === 'number' && Number.isFinite(x))

// `--out` writes an array of reports; a single report object is accepted too. Only the fields
// compare reads are checked: a report is a file the user chose, not a trust boundary, but a wrong
// file must give a usage error rather than a crash.
export const parseReports = (text: string, name: string): Report[] => {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (e) {
    throw new UsageError(`${name} is not JSON: ${e instanceof Error ? e.message : String(e)}`)
  }
  const list = Array.isArray(parsed) ? parsed : [parsed]
  if (list.length === 0) throw new UsageError(`${name} holds no reports`)
  // The version comes first: an older file must get the version message, not a shape complaint.
  for (const r of list)
    if (isRecord(r) && typeof r.reportVersion === 'number' && r.reportVersion !== REPORT_VERSION)
      throw new UsageError(`${name}: ${versionMessage(r.reportVersion)}`)
  for (const r of list) {
    if (
      !isRecord(r) ||
      typeof r.reportVersion !== 'number' ||
      !isRecord(r.meta) ||
      !isString(r.meta.node) ||
      !isNumber(r.meta.maxSimDays) ||
      typeof r.meta.phaseExit !== 'boolean' ||
      typeof r.meta.profile !== 'string' ||
      typeof r.meta.seed !== 'number' ||
      typeof r.meta.configHash !== 'string' ||
      typeof r.meta.gameVersion !== 'string' ||
      typeof r.verdict !== 'string' ||
      !Array.isArray(r.stages) ||
      !Array.isArray(r.samples) ||
      !Array.isArray(r.targets) ||
      !isRecord(r.stats) ||
      !r.stages.every((s) => isRecord(s) && isString(s.kind) && isOptionalNumber(s.reachedAtSec)) ||
      !r.samples.every(isRecord) ||
      !r.targets.every((t) => isRecord(t) && isString(t.id) && isString(t.status)) ||
      !isCount(r.stats.decisions) ||
      !isCount(r.stats.clicks)
    )
      throw new UsageError(`${name} is not a harness report file`)
  }
  return list as Report[]
}

const key = (r: Report) => `${r.meta.profile}\u0000${r.meta.seed}`
const label = (r: Report) => `${r.meta.profile} seed ${r.meta.seed}`
const cell = (v: string | number): string => String(v).replaceAll('|', '\\|').replace(/\r?\n/g, ' ')
const row = (cells: readonly (string | number)[]) => `| ${cells.map(cell).join(' | ')} |`
const num = (n: number | null): string => (typeof n === 'number' ? String(Number(n.toPrecision(6))) : 'n/a')
const change = (a: number | null, b: number | null): string => {
  if (a === null || b === null || !Number.isFinite(a) || !Number.isFinite(b)) return 'n/a'
  const d = b - a
  return d === 0 ? '0' : `${d > 0 ? '+' : ''}${num(d)}`
}
const endIncome = (r: Report): number | null => {
  const last = r.samples[r.samples.length - 1] as { income?: unknown } | undefined
  if (typeof last?.income !== 'string') return null
  try {
    const n = toNumber(decodeBig(last.income))
    return Number.isFinite(n) ? n : null
  } catch {
    return null
  }
}

const endShare = (r: Report): number | null => {
  const last = r.samples[r.samples.length - 1] as { share?: unknown } | undefined
  return typeof last?.share === 'number' && Number.isFinite(last.share) ? last.share : null
}

// Shares held and earned are Big strings; a figure past double range is not compared.
const endShares = (r: Report, field: 'shares' | 'sharesEarned'): number | null => {
  const last = r.samples[r.samples.length - 1] as Record<string, unknown> | undefined
  const encoded = last?.[field]
  if (typeof encoded !== 'string') return null
  try {
    const n = toNumber(decodeBig(encoded))
    return Number.isFinite(n) ? n : null
  } catch {
    return null
  }
}

// Levels by upgrade id; null for a report from before the field existed.
const franchiseById = (r: Report): Record<string, number> | null => {
  const levels = (r.stats as { franchise?: unknown }).franchise
  if (levels === null || typeof levels !== 'object') return null
  return Object.fromEntries(
    Object.entries(levels as Record<string, unknown>).filter((e): e is [string, number] => typeof e[1] === 'number'),
  )
}

const franchiseLevels = (r: Report): number | null => {
  const levels = franchiseById(r)
  return levels === null ? null : Object.values(levels).reduce((a, n) => a + n, 0)
}

// The offline section of a nightly report (`mixed`, `longAbsence`). A side without it, or with a field of the wrong type,
// reads as n/a, so a hollow file is a row of n/a and not a crash. Cash totals are Big strings; one past double range is n/a.
type OfflineFigures = Record<
  'absences' | 'away' | 'shareLost' | 'cash' | 'boost' | 'bonus' | 'regionWall' | 'regionPlay',
  number | null
>
const finiteOrNull = (x: unknown): number | null => (typeof x === 'number' && Number.isFinite(x) ? x : null)
const bigOrNull = (x: unknown): number | null => {
  if (typeof x !== 'string') return null
  try {
    return finiteOrNull(toNumber(decodeBig(x)))
  } catch {
    return null
  }
}
const offlineFigures = (r: Report): OfflineFigures | null => {
  // `parseReports` does not validate `offline`, so the cast is deliberate: a hollow section reads as n/a, not a crash.
  const o: unknown = (r as { offline?: unknown }).offline
  if (o === undefined || o === null) return null
  const f = (isRecord(o) ? o : {}) as Record<string, unknown>
  const region = isRecord(f.regionComplete) ? f.regionComplete : null
  return {
    absences: Array.isArray(f.absences) ? f.absences.length : null,
    away: finiteOrNull(f.awaySeconds),
    shareLost: finiteOrNull(f.shareLost),
    cash: bigOrNull(f.cashEarned),
    boost: bigOrNull(f.boostCashEarned),
    bonus: bigOrNull(f.welcomeBonus),
    regionWall: finiteOrNull(region?.wallSeconds),
    regionPlay: finiteOrNull(region?.playSeconds),
  }
}

// Null for a report from before report version 8, or a hollow section, so it reads as n/a and not a crash.
const unlockedCount = (r: Report): number | null => {
  const section: unknown = (r.stats as { achievements?: unknown }).achievements
  return isRecord(section) ? finiteOrNull(section.unlocked) : null
}

// Null for a report from before report version 9 (Story 8.4), as `unlockedCount` is for one from before 8.
const familyUnlocks = (r: Report): number | null => {
  const section: unknown = (r.stats as { achievements?: { families?: unknown } }).achievements?.families
  return isRecord(section) ? finiteOrNull(section.total) : null
}

// Metrics are numbers (with a change) or labels (shown as old -> new when they differ).
const metrics = (a: Report, b: Report): string[] => {
  const lines: string[] = []
  const label2 = (name: string, x: string | number | boolean, y: string | number | boolean, how: string) =>
    lines.push(row([a.meta.profile, a.meta.seed, name, String(x), String(y), how]))
  if (a.meta.configHash !== b.meta.configHash) label2('config hash', a.meta.configHash, b.meta.configHash, 'changed')
  if (a.meta.phaseExit !== b.meta.phaseExit) label2('phase exit', a.meta.phaseExit, b.meta.phaseExit, 'changed')
  if ((a.meta.autoCounter ?? false) !== (b.meta.autoCounter ?? false))
    label2('auto-counter', a.meta.autoCounter ?? false, b.meta.autoCounter ?? false, 'changed')
  const numeric = (name: string, x: number | null, y: number | null) =>
    lines.push(row([a.meta.profile, a.meta.seed, name, num(x), num(y), change(x, y)]))
  if (a.meta.maxSimDays !== b.meta.maxSimDays)
    label2(
      'max sim days',
      a.meta.maxSimDays,
      b.meta.maxSimDays,
      change(a.meta.maxSimDays ?? null, b.meta.maxSimDays ?? null),
    )
  const first = (r: Report) => r.stages.find((s) => s.kind === 'firstPurchase')?.reachedAtSec ?? null
  numeric('first purchase (s)', first(a), first(b))
  numeric('end income (/s)', endIncome(a), endIncome(b))
  numeric('end share', endShare(a), endShare(b))
  numeric('end Shares held', endShares(a, 'shares'), endShares(b, 'shares'))
  numeric('end Shares earned', endShares(a, 'sharesEarned'), endShares(b, 'sharesEarned'))
  numeric('Franchise levels bought', franchiseLevels(a), franchiseLevels(b))
  const byIdA = franchiseById(a)
  const byIdB = franchiseById(b)
  const levelOf = (by: Record<string, number> | null, id: string): number | null =>
    by === null ? null : Object.hasOwn(by, id) ? by[id]! : 0
  for (const id of [...new Set([...Object.keys(byIdA ?? {}), ...Object.keys(byIdB ?? {})])].sort())
    numeric(`Franchise level of ${id}`, levelOf(byIdA, id), levelOf(byIdB, id))
  // Only when a side has the section, so a per-PR report (the CI summary and the golden compare) gains no row.
  const offA = offlineFigures(a)
  const offB = offlineFigures(b)
  if (offA !== null || offB !== null) {
    const rows: readonly [string, keyof OfflineFigures][] = [
      ['offline absences', 'absences'],
      ['offline away (s)', 'away'],
      ['offline share lost', 'shareLost'],
      ['offline cash earned away', 'cash'],
      ['offline boost cash', 'boost'],
      ['offline welcome bonus (x2)', 'bonus'],
      ['offline region complete, wall (s)', 'regionWall'],
      ['offline region complete, game (s)', 'regionPlay'],
    ]
    for (const [name, field] of rows) numeric(name, offA?.[field] ?? null, offB?.[field] ?? null)
  }
  numeric('achievements unlocked', unlockedCount(a), unlockedCount(b))
  numeric('family achievements unlocked', familyUnlocks(a), familyUnlocks(b))
  numeric('decisions', a.stats.decisions, b.stats.decisions)
  numeric('clicks', a.stats.clicks, b.stats.clicks)
  // Why a run fails is in the reports; the count shows when it changed without a verdict change.
  const reasonCount = (r: Report) => (r.reasons?.length ?? 0) + (r.failures?.length ?? 0)
  if (reasonCount(a) !== reasonCount(b)) numeric('failure reasons', reasonCount(a), reasonCount(b))
  if (a.stats.stoppedEarly !== b.stats.stoppedEarly)
    label2('stopped early', a.stats.stoppedEarly ?? 'no', b.stats.stoppedEarly ?? 'no', 'changed')
  const ids = [...new Set([...a.targets, ...b.targets].map((t) => t.id))]
  for (const id of ids) {
    const x = a.targets.find((t) => t.id === id)
    const y = b.targets.find((t) => t.id === id)
    numeric(`target ${id}`, x?.actual ?? null, y?.actual ?? null)
    const from = x?.status ?? 'absent'
    const to = y?.status ?? 'absent'
    if (from !== to) {
      const why = y?.detail ? `: ${y.detail}` : ''
      lines.push(row([a.meta.profile, a.meta.seed, `target ${id} status`, from, to, `${from} -> ${to}${why}`]))
    }
  }
  if (a.verdict !== b.verdict)
    lines.push(row([a.meta.profile, a.meta.seed, 'verdict', a.verdict, b.verdict, `${a.verdict} -> ${b.verdict}`]))
  return lines
}

// Informational only (architecture 13.6): pacing changes on purpose, so compare never gates.
// `meta.node` is shown but not compared: it differs across patch releases without meaning anything.
export const compareReports = (a: readonly Report[], b: readonly Report[]): string => {
  if (a.length === 0 || b.length === 0) throw new UsageError('compare needs at least one report on each side')
  for (const r of [...a, ...b])
    if (r.reportVersion !== REPORT_VERSION) throw new UsageError(versionMessage(r.reportVersion))
  // The last of a repeated profile and seed is the one compared.
  const byKey = new Map(b.map((r) => [key(r), r]))
  const dupes = (side: string, list: readonly Report[]): string[] => {
    const seen = new Set<string>()
    const out = new Set<string>()
    for (const r of list) (seen.has(key(r)) ? out : seen).add(key(r))
    return [...out].map(
      (k) => `Warning: ${side} holds ${label(list.find((r) => key(r) === k)!)} more than once; the last is compared.`,
    )
  }
  // The header shows the first report's meta, so a file that mixes runs would mislead.
  const mixed = (side: string, list: readonly Report[]): string[] =>
    (['configHash', 'gameVersion', 'node'] as const)
      .filter((f) => list.some((r) => r.meta[f] !== list[0]!.meta[f]))
      .map((f) => `Warning: ${side} holds reports with different ${f}; the header shows the first.`)
  const lines = ['# Balance harness comparison', '']
  const a0 = a[0]!.meta
  const b0 = b[0]!.meta
  lines.push(`Config: ${a0.configHash} -> ${b0.configHash}`, `Game version: ${a0.gameVersion} -> ${b0.gameVersion}`)
  lines.push(...dupes('A', a), ...dupes('B', b), ...mixed('A', a), ...mixed('B', b))
  lines.push(a0.node === b0.node ? `Node: ${a0.node}` : `Node: ${a0.node} -> ${b0.node} (not compared)`, '')
  lines.push(row(['Profile', 'Seed', 'Metric', 'A', 'B', 'Change']), row(['---', '---', '---', '---', '---', '---']))
  const matched = new Set<string>()
  const lastA = new Map(a.map((r) => [key(r), r]))
  for (const r of lastA.values()) {
    const other = byKey.get(key(r))
    if (other === undefined) continue
    matched.add(key(r))
    lines.push(...metrics(r, other))
  }
  if (matched.size === 0) lines.push('', 'Warning: no run is present in both files; nothing compared.')
  const onlyA = a.filter((r) => !matched.has(key(r)))
  const onlyB = b.filter((r) => !matched.has(key(r)))
  if (onlyA.length > 0) lines.push('', `Only in A: ${onlyA.map(label).join(', ')}`)
  if (onlyB.length > 0) lines.push('', `Only in B: ${onlyB.map(label).join(', ')}`)
  lines.push('')
  return lines.join('\n')
}
