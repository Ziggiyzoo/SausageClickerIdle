// Story 10.1 (Epic 1 retro, post-epic 7 carry): where a listener or import error goes. The wiring in main.ts was a no-op
// away from passing every test (mutant M9), so it is a function with its own tests.
import { describe, expect, it, vi } from 'vitest'
import { createReportError } from './report-error.ts'

describe('reportError', () => {
  it('logs the error and records it for the player message and the diagnostics', () => {
    const log = vi.fn()
    const record = vi.fn()
    const boom = new Error('listener broke')
    createReportError({ log, record })(boom)
    expect(log).toHaveBeenCalledWith(boom)
    expect(record).toHaveBeenCalledWith(boom)
  })

  it('never throws, even when the log or the record does, and still records', () => {
    const record = vi.fn()
    const report = createReportError({
      log: () => {
        throw new Error('console gone')
      },
      record,
    })
    expect(() => report(new Error('x'))).not.toThrow()
    expect(record).toHaveBeenCalledTimes(1)
  })

  it('never throws when the record does either, and still logs', () => {
    const log = vi.fn()
    const report = createReportError({
      log,
      record: () => {
        throw new Error('redraw failed')
      },
    })
    expect(() => report(new Error('x'))).not.toThrow()
    expect(log).toHaveBeenCalledTimes(1)
  })
})
