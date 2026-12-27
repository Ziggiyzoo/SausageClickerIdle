import { describe, expect, it } from 'vitest'
import { SLOW_4G } from './profile.ts'
import {
  CATCH_UP_LIMIT_MS,
  FIRST_LOAD_LIMIT_MS,
  FRAME_LIMIT_MS,
  FRAME_SHARE,
  frameStats,
  intervalsOf,
  judgeCatchUp,
  judgeFrames,
  judgeLoads,
  judgeSession,
  renderReport,
  reportPasses,
  splitByWindows,
  worstFrames,
} from './frame-stats.ts'

// The verdict maths of `npm run perf` (Story 10.8, architecture 7.4, GDD D14). It runs on synthetic intervals, so the
// pass and fail paths are proven without a ten minute browser session.
const repeat = (value: number, count: number) => Array.from({ length: count }, () => value)
const TEN_MINUTES = 600_000

describe('the targets are the documented ones', () => {
  it('pins 20 ms, 95%, 3 s and 1 s', () => {
    expect(FRAME_LIMIT_MS).toBe(20)
    expect(FRAME_SHARE).toBe(0.95)
    expect(FIRST_LOAD_LIMIT_MS).toBe(3000)
    expect(CATCH_UP_LIMIT_MS).toBe(1000)
  })
})

describe('intervalsOf', () => {
  it('is the gaps between consecutive timestamps', () => {
    expect(intervalsOf([0, 16, 33, 50])).toEqual([16, 17, 17])
  })
  it('is empty for fewer than two timestamps', () => {
    expect(intervalsOf([])).toEqual([])
    expect(intervalsOf([5])).toEqual([])
  })
  it('refuses timestamps that go backwards or are not finite', () => {
    expect(() => intervalsOf([10, 5])).toThrow(/not increasing/)
    // A step back of a thousandth of a millisecond is still backwards.
    expect(() => intervalsOf([10, 9.999])).toThrow(/not increasing/)
    expect(intervalsOf([10, 10])).toEqual([0])
    expect(() => intervalsOf([10, Number.NaN])).toThrow(/finite/)
  })
})

describe('frameStats', () => {
  it('counts the intervals at or under the limit, the limit itself included', () => {
    const stats = frameStats([16.7, 20, 20.001, 33.3])
    expect(stats.count).toBe(4)
    expect(stats.within).toBe(2)
    expect(stats.share).toBe(0.5)
  })
  it('reads the percentiles by nearest rank', () => {
    const stats = frameStats(Array.from({ length: 100 }, (_, i) => i + 1))
    expect(stats.p50).toBe(50)
    expect(stats.p95).toBe(95)
    expect(stats.p99).toBe(99)
    expect(stats.max).toBe(100)
  })
  it('reports the share of the time spent in intervals over the limit, which the pass rule does not judge', () => {
    // 95 frames of 10 ms and 5 of 190 ms: 95% of the intervals pass, and 5 x 190 of 1,900 ms (half the time) does not.
    const stats = frameStats([...repeat(10, 95), ...repeat(190, 5)])
    expect(stats.share).toBe(0.95)
    expect(stats.slowTimeShare).toBeCloseTo(0.5, 5)
    expect(frameStats([]).slowTimeShare).toBe(0)
  })

  it('counts the intervals over 50 ms, the point a frame is a long one', () => {
    expect(frameStats([16, 50, 51, 400]).over50).toBe(2)
  })
  it('has no share for no frames', () => {
    expect(frameStats([]).count).toBe(0)
    expect(frameStats([]).share).toBe(0)
  })
  it('refuses an interval that is negative or not finite', () => {
    expect(() => frameStats([16, -1])).toThrow(/interval/)
    expect(() => frameStats([16, Number.POSITIVE_INFINITY])).toThrow(/interval/)
  })
})

describe('judgeFrames', () => {
  const frames = TEN_MINUTES / 16.7

  it('passes a steady 60 fps session', () => {
    const verdict = judgeFrames(repeat(16.7, Math.round(frames)), { durationMs: TEN_MINUTES })
    expect(verdict.pass).toBe(true)
    expect(verdict.reasons).toEqual([])
  })

  it('passes at exactly 95% within the limit', () => {
    const intervals = [...repeat(16.7, 950), ...repeat(40, 50)]
    expect(judgeFrames(intervals, { durationMs: 1000 * 20 }).pass).toBe(true)
  })

  it('fails just under 95%, and says the share', () => {
    const intervals = [...repeat(16.7, 949), ...repeat(40, 51)]
    const verdict = judgeFrames(intervals, { durationMs: 1000 * 20 })
    expect(verdict.pass).toBe(false)
    expect(verdict.reasons.join(' ')).toMatch(/94\.9%/)
  })

  it('fails no frames at all, rather than passing nothing', () => {
    const verdict = judgeFrames([], { durationMs: TEN_MINUTES })
    expect(verdict.pass).toBe(false)
    expect(verdict.reasons.join(' ')).toMatch(/no frames/)
  })

  it('fails a sampler that saw far fewer frames than the session lasted (a throttled or hidden page)', () => {
    const verdict = judgeFrames(repeat(16.7, 100), { durationMs: TEN_MINUTES })
    expect(verdict.pass).toBe(false)
    expect(verdict.reasons.join(' ')).toMatch(/100 frames/)
  })

  it.each([0, -5, Number.NaN])('fails a session length of %s rather than skipping the frame floor', (durationMs) => {
    const verdict = judgeFrames(repeat(16.7, 100), { durationMs })
    expect(verdict.pass).toBe(false)
    expect(verdict.reasons.join(' ')).toMatch(/session length/)
  })

  it('passes a sampler that saw exactly the 30 frames a second it is owed, and fails one frame short', () => {
    expect(judgeFrames(repeat(16.7, 600), { durationMs: 20_000 }).pass).toBe(true)
    expect(judgeFrames(repeat(16.7, 599), { durationMs: 20_000 }).pass).toBe(false)
  })

  // The floor is on the count of frames, not on time: it does not bound how much of the session the slow intervals take.
  it('does not bound the time share: 900 intervals of a third of a second pass both rules, half the session slow', () => {
    const intervals = [...repeat(16.7, 18_000), ...repeat(333, 900)]
    const verdict = judgeFrames(intervals, { durationMs: TEN_MINUTES })
    expect(verdict.pass).toBe(true)
    expect(verdict.stats.slowTimeShare).toBeGreaterThan(0.49)
  })

  it('reports the stats it judged', () => {
    expect(judgeFrames(repeat(16.7, 2000), { durationMs: 40_000 }).stats.count).toBe(2000)
  })
})

describe('judgeLoads', () => {
  it('passes loads within 3 s, 3000 ms included, and reports the worst', () => {
    const verdict = judgeLoads([2100, 3000, 2500])
    expect(verdict.pass).toBe(true)
    expect(verdict.worstMs).toBe(3000)
  })
  it('fails when any load is over 3 s', () => {
    const verdict = judgeLoads([2100, 3001])
    expect(verdict.pass).toBe(false)
    expect(verdict.reasons.join(' ')).toMatch(/3001/)
  })
  it('fails a load quicker than the throttle latency: the network throttle did not apply', () => {
    const verdict = judgeLoads([2000, SLOW_4G.latency - 1])
    expect(verdict.pass).toBe(false)
    expect(verdict.reasons.join(' ')).toMatch(/throttle/)
    expect(judgeLoads([SLOW_4G.latency]).pass).toBe(true)
  })
  it('fails when there was no load to judge', () => {
    expect(judgeLoads([]).pass).toBe(false)
  })
  it('fails a load that never completed (NaN)', () => {
    expect(judgeLoads([2000, Number.NaN]).pass).toBe(false)
  })
})

describe('judgeCatchUp', () => {
  it('passes at exactly the 1,000 ms limit (only over 1,000 ms fails) and fails just over it', () => {
    expect(judgeCatchUp(CATCH_UP_LIMIT_MS)).toEqual({ ms: 1000, pass: true })
    expect(judgeCatchUp(1000.001).pass).toBe(false)
    expect(judgeCatchUp(164).pass).toBe(true)
  })
  it('fails a time that is not a duration', () => {
    expect(judgeCatchUp(Number.NaN).pass).toBe(false)
    expect(judgeCatchUp(0).pass).toBe(false)
  })
})

describe('judgeSession', () => {
  const stats = {
    clicks: 5000,
    sausageCatchKeys: 600,
    idleTicks: 0,
    ticks: 6000,
    buys: 400,
    tabSwitches: 19,
    sausageCatchOpened: 2,
  }
  const good = { durationMs: TEN_MINUTES, full: true, everHidden: false, overflowed: false, stats }
  const reasons = (patch: object) => judgeSession({ ...good, ...patch }).join(' | ')

  it('has no reason against a session that played, stayed visible and used every control', () => {
    expect(judgeSession(good)).toEqual([])
  })
  it('fails a page that was hidden at any time, not only at the end', () => {
    expect(reasons({ everHidden: true })).toMatch(/hidden/)
  })
  it('fails a frame buffer that overflowed, whose later frames were dropped', () => {
    expect(reasons({ overflowed: true })).toMatch(/overflow/)
  })
  it('fails a driver that played under half the session, and passes one that played exactly half', () => {
    const half = TEN_MINUTES / 100 / 2
    expect(reasons({ stats: { ...stats, clicks: half - 600, sausageCatchKeys: 600 } })).toBe('')
    expect(reasons({ stats: { ...stats, clicks: half - 601, sausageCatchKeys: 600 } })).toMatch(/under half/)
  })
  it('fails a driver stuck on a dialog for more than a tenth of its ticks, and passes exactly a tenth', () => {
    expect(reasons({ stats: { ...stats, idleTicks: 600 } })).toBe('')
    expect(reasons({ stats: { ...stats, idleTicks: 601 } })).toMatch(/stuck/)
  })
  it.each([
    ['buys', /Buy /],
    ['tabSwitches', /role="tab"/],
    ['sausageCatchOpened', /Mini-game/],
  ])('fails a full run in which the driver never used its %s control, naming the selector', (key, selector) => {
    expect(reasons({ stats: { ...stats, [key]: 0 } })).toMatch(selector)
  })
  it('does not ask a smoke run for every control', () => {
    expect(reasons({ full: false, stats: { ...stats, buys: 0, tabSwitches: 0, sausageCatchOpened: 0 } })).toBe('')
  })
})

describe('splitByWindows', () => {
  it('puts a frame on the edge of a window inside it, at either edge', () => {
    const { inside, outside } = splitByWindows([0, 10, 20, 30, 40], [{ from: 20, to: 30 }])
    expect(inside).toEqual([10, 10])
    expect(outside).toEqual([10, 10])
  })
  it('puts a frame just outside either edge outside', () => {
    const { inside } = splitByWindows([0, 10, 20, 30, 40], [{ from: 20.001, to: 29.999 }])
    expect(inside).toEqual([])
  })
  it('puts a frame in a window by the time it was drawn', () => {
    const timestamps = [0, 10, 20, 30, 40, 50]
    const { inside, outside } = splitByWindows(timestamps, [{ from: 15, to: 35 }])
    expect(inside).toEqual([10, 10])
    expect(outside).toEqual([10, 10, 10])
  })
  it('keeps every interval on one side', () => {
    const timestamps = [0, 10, 20, 30, 40]
    const { inside, outside } = splitByWindows(timestamps, [{ from: 5, to: 15 }])
    expect(inside.length + outside.length).toBe(timestamps.length - 1)
  })
  it('is all outside for no windows', () => {
    expect(splitByWindows([0, 10, 20], []).inside).toEqual([])
  })
})

describe('worstFrames', () => {
  it('lists the longest intervals first, each with the time of the frame that ended it', () => {
    const timestamps = [1000, 1017, 1034, 1534, 1551, 1568, 1668]
    expect(worstFrames(timestamps, 2)).toEqual([
      { atMs: 1534, ms: 500 },
      { atMs: 1668, ms: 100 },
    ])
  })
  it('lists fewer when there are fewer intervals, and none for none', () => {
    expect(worstFrames([1, 2], 5)).toHaveLength(1)
    expect(worstFrames([], 5)).toEqual([])
  })
})

describe('renderReport', () => {
  const frames = judgeFrames(repeat(16.7, 4000), { durationMs: 60_000 })
  const loads = judgeLoads([2400, 2600])
  const base = {
    full: false,
    durationMs: 60_000,
    frames,
    loads,
    catchUp: { ms: 160, pass: true },
    notes: ['Chromium 1.2.3'],
  }

  it('says PASS and the numbers, and that a short run is not the gate', () => {
    const text = renderReport(base)
    expect(text).toMatch(/PASS/)
    expect(text).toMatch(/100\.0%/)
    expect(text).toMatch(/2600/)
    expect(text).toMatch(/smoke/i)
  })
  it('says FAIL with the reasons when a verdict failed', () => {
    const text = renderReport({ ...base, loads: judgeLoads([4000]) })
    expect(text).toMatch(/FAIL/)
    expect(text).toMatch(/4000/)
  })
  it('says a run that never got to its session did not finish', () => {
    expect(renderReport({ ...base, durationMs: 0, frames: judgeFrames([], { durationMs: 1 }) })).toMatch(
      /did not finish/,
    )
  })
  it('does not call a full run a smoke run', () => {
    expect(renderReport({ ...base, full: true, durationMs: TEN_MINUTES })).not.toMatch(/smoke/i)
  })
})

describe('reportPasses', () => {
  const frames = judgeFrames(repeat(16.7, 4000), { durationMs: 60_000 })
  const loads = judgeLoads([2400])
  const base = { full: true, durationMs: 60_000, frames, loads, catchUp: null, notes: [] as string[] }

  it('passes when frames, loads and the catch-up all pass', () => {
    expect(reportPasses({ ...base, catchUp: { ms: 160, pass: true } })).toBe(true)
  })
  it('fails when the catch-up case never ran, and says so', () => {
    expect(reportPasses(base)).toBe(false)
    expect(renderReport(base)).toMatch(/catch-up: FAIL\. The case did not run/)
  })
  it('fails on a slow catch-up alone, and says so with its figure', () => {
    const slow = { ...base, catchUp: { ms: 1500, pass: false } }
    expect(reportPasses(slow)).toBe(false)
    expect(renderReport(slow)).toMatch(/8 hour catch-up: FAIL\. 1500 ms/)
  })
  it('fails on frames alone and on loads alone', () => {
    expect(reportPasses({ ...base, frames: judgeFrames(repeat(40, 4000), { durationMs: 60_000 }) })).toBe(false)
    expect(reportPasses({ ...base, loads: judgeLoads([4000]) })).toBe(false)
  })
})
