// The verdict maths of `npm run perf` (Story 10.8). Pure, so the pass and fail paths are tested on synthetic intervals
// (frame-stats.test.ts) and not only by a ten minute browser session.

import { SLOW_4G } from './profile.ts'

// GDD D14 and architecture 7.4: 60 fps is read as at least 95% of `requestAnimationFrame` intervals at 20 ms or less, and the
// first load completes in 3 s. The catch-up target is the same section's 8 hours in under 1 s.
export const FRAME_LIMIT_MS = 20
export const FRAME_SHARE = 0.95
export const FIRST_LOAD_LIMIT_MS = 3000
export const CATCH_UP_LIMIT_MS = 1000
// A frame this long is a long one (a long task is 50 ms), counted for the report only.
const LONG_FRAME_MS = 50
// The sampler must have seen at least this many frames per second of the session, or the run fails whatever the share says: a
// page that was hidden, or whose frames were dropped wholesale, yields few frames. It does not bound the time the slow
// intervals take (18,900 frames, 900 of them a third of a second long, pass both rules with about half the session slow;
// frame-stats.test.ts pins that), so `slowTimeShare` is reported and a bound on it is the owner's to add. 30 is half of 60 fps.
const MIN_FRAMES_PER_SECOND = 30

export type FrameStats = {
  readonly count: number
  readonly within: number
  readonly share: number
  readonly p50: number
  readonly p95: number
  readonly p99: number
  readonly max: number
  readonly over50: number
  // The share of the time between the first and last frame spent in intervals over the limit. Reported, not judged: the target
  // counts intervals (GDD D14).
  readonly slowTimeShare: number
}

export const intervalsOf = (timestamps: readonly number[]): number[] => {
  const out: number[] = []
  for (let i = 0; i < timestamps.length; i++) {
    const t = timestamps[i]!
    if (!Number.isFinite(t)) throw new Error(`frame timestamp ${i} is not finite`)
    if (i > 0) {
      const gap = t - timestamps[i - 1]!
      if (gap < 0) throw new Error(`frame timestamps are not increasing at ${i}`)
      out.push(gap)
    }
  }
  return out
}

const rank = (sorted: readonly number[], p: number): number =>
  sorted.length === 0 ? 0 : sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1))]!

export const frameStats = (intervals: readonly number[]): FrameStats => {
  for (const x of intervals) if (!Number.isFinite(x) || x < 0) throw new Error(`frame interval ${x} is not a duration`)
  const sorted = [...intervals].sort((a, b) => a - b)
  const within = intervals.filter((x) => x <= FRAME_LIMIT_MS).length
  const total = intervals.reduce((sum, x) => sum + x, 0)
  return {
    count: intervals.length,
    within,
    share: intervals.length === 0 ? 0 : within / intervals.length,
    p50: rank(sorted, 0.5),
    p95: rank(sorted, 0.95),
    p99: rank(sorted, 0.99),
    max: sorted.length === 0 ? 0 : sorted[sorted.length - 1]!,
    over50: intervals.filter((x) => x > LONG_FRAME_MS).length,
    slowTimeShare: total === 0 ? 0 : intervals.filter((x) => x > FRAME_LIMIT_MS).reduce((sum, x) => sum + x, 0) / total,
  }
}

export type Verdict<S> = { readonly pass: boolean; readonly reasons: readonly string[]; readonly stats: S }

// Rounded down, so 94.96% is never shown as 95.0% beside a verdict that failed it.
const percent = (share: number) => `${(Math.floor(share * 1000) / 10).toFixed(1)}%`

export const judgeFrames = (
  intervals: readonly number[],
  { durationMs }: { durationMs: number },
): Verdict<FrameStats> => {
  const stats = frameStats(intervals)
  const reasons: string[] = []
  if (!Number.isFinite(durationMs) || durationMs <= 0) reasons.push('the session length is not a positive number')
  if (stats.count === 0) reasons.push('no frames were sampled')
  else {
    if (stats.share < FRAME_SHARE)
      reasons.push(
        `${percent(stats.share)} of ${stats.count} frames were ${FRAME_LIMIT_MS} ms or less; ${percent(FRAME_SHARE)} are required`,
      )
    const wanted = (durationMs / 1000) * MIN_FRAMES_PER_SECOND
    if (!(stats.count >= wanted))
      reasons.push(
        `the sampler saw ${stats.count} frames in ${durationMs / 1000} s; at least ${Math.ceil(wanted)} are expected`,
      )
  }
  return { pass: reasons.length === 0, reasons, stats }
}

export type LoadVerdict = Verdict<{ readonly loadsMs: readonly number[] }> & { readonly worstMs: number }

export const judgeLoads = (loadsMs: readonly number[]): LoadVerdict => {
  const reasons: string[] = []
  if (loadsMs.length === 0) reasons.push('no load was measured')
  for (const ms of loadsMs) {
    if (!Number.isFinite(ms)) reasons.push('a load never completed')
    else if (ms < SLOW_4G.latency)
      reasons.push(
        `a first load took ${Math.round(ms)} ms, under the ${SLOW_4G.latency} ms latency of the throttle: the network throttle did not apply`,
      )
    else if (ms > FIRST_LOAD_LIMIT_MS)
      reasons.push(`a first load took ${Math.round(ms)} ms; ${FIRST_LOAD_LIMIT_MS} ms is the limit`)
  }
  const finite = loadsMs.filter(Number.isFinite)
  return {
    pass: reasons.length === 0,
    reasons,
    stats: { loadsMs },
    worstMs: finite.length === 0 ? Number.NaN : Math.max(...finite),
  }
}

export type Window = { readonly from: number; readonly to: number }

// A pair of frames belongs to a window by the time of the later frame, so each interval lands on exactly one side.
export const splitByWindows = (
  timestamps: readonly number[],
  windows: readonly Window[],
): { inside: number[]; outside: number[] } => {
  const inside: number[] = []
  const outside: number[] = []
  for (let i = 1; i < timestamps.length; i++) {
    const t = timestamps[i]!
    const gap = t - timestamps[i - 1]!
    ;(windows.some((w) => t >= w.from && t <= w.to) ? inside : outside).push(gap)
  }
  return { inside, outside }
}

export const worstFrames = (timestamps: readonly number[], count: number): { atMs: number; ms: number }[] =>
  intervalsOf(timestamps)
    .map((ms, i) => ({ atMs: timestamps[i + 1]!, ms }))
    .sort((a, b) => b.ms - a.ms)
    .slice(0, count)

export type CatchUpResult = { readonly ms: number; readonly pass: boolean }

// "Under 1 s" is read as: over 1,000 ms fails, so 1,000.0 passes, as the first load's 3,000 does.
export const judgeCatchUp = (ms: number): CatchUpResult => ({
  ms,
  pass: Number.isFinite(ms) && ms > 0 && ms <= CATCH_UP_LIMIT_MS,
})

export type SessionFacts = {
  readonly durationMs: number
  readonly full: boolean
  // The page was not visible at some point while sampling, or the frame buffer filled and later frames were dropped.
  readonly everHidden: boolean
  readonly overflowed: boolean
  readonly stats: {
    readonly clicks: number
    readonly sausageCatchKeys: number
    readonly idleTicks: number
    readonly ticks: number
    readonly buys: number
    readonly tabSwitches: number
    readonly sausageCatchOpened: number
  }
}

// What must be true of the session for its frames to mean anything: the page was visible and fully sampled, and the driver played
// for most of it (a page that stopped answering would pass the frame share by sitting still). A full run must also have used each
// control the driver is meant to work, so a renamed button fails the run instead of quietly shrinking what it plays.
export const judgeSession = ({ durationMs, full, everHidden, overflowed, stats }: SessionFacts): string[] => {
  const reasons: string[] = []
  if (everHidden) reasons.push('the page was hidden during the session, so its frames are not a measure')
  if (overflowed) reasons.push('the frame buffer overflowed and later frames were dropped')
  if (stats.clicks + stats.sausageCatchKeys < durationMs / 100 / 2)
    reasons.push('the driver played for under half the session')
  if (stats.idleTicks > stats.ticks / 10) reasons.push('the driver was stuck on a dialog or mini-game')
  if (full) {
    if (stats.buys === 0) reasons.push('the driver bought nothing: no enabled button named "Buy ..." was found')
    if (stats.tabSwitches === 0) reasons.push('the driver opened no tab: no [role="tab"] was found')
    if (stats.sausageCatchOpened === 0)
      reasons.push('Sausage Catch never opened: no section[aria-label="Mini-game"] appeared')
  }
  return reasons
}

export type Report = {
  // True only for the full 10 minute session; a shorter one is a smoke run and says so.
  readonly full: boolean
  readonly durationMs: number
  readonly frames: Verdict<FrameStats>
  readonly miniGameFrames?: FrameStats
  readonly loads: LoadVerdict
  readonly catchUp: CatchUpResult | null
  readonly notes: readonly string[]
}

const line = (s: FrameStats) =>
  `${s.count} frames, ${percent(s.share)} at ${FRAME_LIMIT_MS} ms or less, p50 ${s.p50.toFixed(1)}, p95 ${s.p95.toFixed(1)}, p99 ${s.p99.toFixed(1)}, max ${s.max.toFixed(1)} ms, ${s.over50} over ${LONG_FRAME_MS} ms, ${percent(s.slowTimeShare)} of the time in intervals over ${FRAME_LIMIT_MS} ms`

// A missing catch-up result is a failure: a run that never reached the case must not pass for lack of evidence.
export const reportPasses = (r: Report): boolean =>
  r.frames.pass && r.loads.pass && r.catchUp !== null && r.catchUp.pass

export const renderReport = (r: Report): string => {
  const out = [
    `# Performance run: ${reportPasses(r) ? 'PASS' : 'FAIL'}`,
    '',
    r.durationMs === 0
      ? 'Session: it did not finish.'
      : r.full
        ? `Session: ${(r.durationMs / 60_000).toFixed(1)} minutes, the full gate.`
        : `Session: ${Math.round(r.durationMs / 1000)} s. This is a smoke run, not the 10 minute gate.`,
    '',
    `- Frames: ${r.frames.pass ? 'PASS' : 'FAIL'}. ${line(r.frames.stats)}.`,
  ]
  if (r.miniGameFrames !== undefined) out.push(`- Frames while Sausage Catch was open: ${line(r.miniGameFrames)}.`)
  out.push(
    `- First load: ${r.loads.pass ? 'PASS' : 'FAIL'}. Loads ${r.loads.stats.loadsMs.map((ms) => Math.round(ms)).join(', ')} ms; the limit is ${FIRST_LOAD_LIMIT_MS} ms; worst ${Math.round(r.loads.worstMs)} ms.`,
  )
  if (r.catchUp === null) out.push('- 8 hour catch-up: FAIL. The case did not run.')
  else
    out.push(
      `- 8 hour catch-up: ${r.catchUp.pass ? 'PASS' : 'FAIL'}. ${r.catchUp.ms.toFixed(0)} ms; the limit is ${CATCH_UP_LIMIT_MS} ms.`,
    )
  for (const reason of [...r.frames.reasons, ...r.loads.reasons]) out.push(`- Reason: ${reason}.`)
  if (r.notes.length > 0) out.push('', ...r.notes.map((n) => `- ${n}`))
  return out.join('\n') + '\n'
}
