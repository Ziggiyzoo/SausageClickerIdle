import { decodeBig, toNumber } from '../core/big/index.ts'
import { UsageError } from './args.ts'
import { REPORT_VERSION } from './report.ts'
import type { Report } from './report.ts'

const isRecord = (x: unknown): x is Record<string, unknown> => x !== null && typeof x === 'object' && !Array.isArray(x)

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
  for (const r of list) {
    if (
      !isRecord(r) ||
      typeof r.reportVersion !== 'number' ||
      !isRecord(r.meta) ||
      typeof r.meta.profile !== 'string' ||
      typeof r.meta.seed !== 'number' ||
      typeof r.meta.configHash !== 'string' ||
      typeof r.meta.gameVersion !== 'string' ||
      typeof r.verdict !== 'string' ||
      !Array.isArray(r.stages) ||
      !Array.isArray(r.samples) ||
      !Array.isArray(r.targets) ||
      !isRecord(r.stats) ||
      !r.stages.every(isRecord) ||
      !r.targets.every(isRecord) ||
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

// Metrics are numbers (with a change) or labels (shown as old -> new when they differ).
const metrics = (a: Report, b: Report): string[] => {
  const lines: string[] = []
  const label2 = (name: string, x: string | number | boolean, y: string | number | boolean, how: string) =>
    lines.push(row([a.meta.profile, a.meta.seed, name, String(x), String(y), how]))
  if (a.meta.configHash !== b.meta.configHash) label2('config hash', a.meta.configHash, b.meta.configHash, 'changed')
  if (a.meta.phaseExit !== b.meta.phaseExit) label2('phase exit', a.meta.phaseExit, b.meta.phaseExit, 'changed')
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
  numeric('decisions', a.stats.decisions, b.stats.decisions)
  numeric('clicks', a.stats.clicks, b.stats.clicks)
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
    if (r.reportVersion !== REPORT_VERSION)
      throw new UsageError(
        `report version ${String(r.reportVersion)} cannot be compared (this harness writes ${REPORT_VERSION})`,
      )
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
  const lines = ['# Balance harness comparison', '']
  const a0 = a[0]!.meta
  const b0 = b[0]!.meta
  lines.push(`Config: ${a0.configHash} -> ${b0.configHash}`, `Game version: ${a0.gameVersion} -> ${b0.gameVersion}`)
  lines.push(...dupes('A', a), ...dupes('B', b))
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
  const onlyA = a.filter((r) => !matched.has(key(r)))
  const onlyB = b.filter((r) => !matched.has(key(r)))
  if (onlyA.length > 0) lines.push('', `Only in A: ${onlyA.map(label).join(', ')}`)
  if (onlyB.length > 0) lines.push('', `Only in B: ${onlyB.map(label).join(', ')}`)
  lines.push('')
  return lines.join('\n')
}
