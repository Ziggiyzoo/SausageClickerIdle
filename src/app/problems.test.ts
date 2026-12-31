// Story 7.6, AC 6 (owner decision OD3e) and the Story 7.2 entry about failed saves: what the shell tells the player when
// something unexpected happens, and what it keeps for the diagnostics.
import { describe, expect, it, vi } from 'vitest'
import { SaveWriteError } from '../runtime/index.ts'
import { MAX_ERROR_CHARS, MAX_LOGGED_ERRORS, createProblems } from './problems.ts'

const withStack = (message: string) => {
  const error = new Error(message)
  error.stack = `Error: ${message}\n    at secret (/home/someone/app/src/thing.ts:10:5)\n    at other (file.ts:1:1)`
  return error
}
const setup = () => {
  const redraw = vi.fn()
  return { redraw, problems: createProblems({ redraw }) }
}

describe('an unexpected error', () => {
  it('turns on a plain message and redraws', () => {
    const { problems, redraw } = setup()
    expect(problems.props().unexpected).toBe(false)
    problems.record(withStack('kaboom'))
    expect(problems.props().unexpected).toBe(true)
    expect(redraw).toHaveBeenCalled()
  })

  it('keeps the message for diagnostics and never the stack', () => {
    const { problems } = setup()
    problems.record(withStack('kaboom'))
    const kept = problems.errors().join('\n')
    expect(kept).toContain('kaboom')
    expect(kept).not.toContain('    at ')
    expect(kept).not.toContain('/home/someone')
  })

  it('keeps the text of a thrown string, a thrown object and nothing at all', () => {
    const { problems } = setup()
    problems.record('plain string')
    problems.record({ weird: true })
    problems.record(undefined)
    problems.record(null)
    expect(problems.errors()).toHaveLength(4)
    expect(problems.errors()[0]).toContain('plain string')
    for (const line of problems.errors()) expect(typeof line).toBe('string')
  })

  it('does not throw for an object whose text cannot be made', () => {
    const { problems } = setup()
    const hostile = {
      toString() {
        throw new Error('no')
      },
    }
    expect(() => problems.record(hostile)).not.toThrow()
    expect(problems.errors()).toHaveLength(1)
  })

  it('bounds each line and the number of lines, newest last', () => {
    const { problems } = setup()
    problems.record(new Error('x'.repeat(MAX_ERROR_CHARS * 3)))
    expect(problems.errors()[0]!.length).toBeLessThanOrEqual(MAX_ERROR_CHARS)
    for (let i = 0; i < MAX_LOGGED_ERRORS + 5; i++) problems.record(new Error(`error ${i}`))
    expect(problems.errors()).toHaveLength(MAX_LOGGED_ERRORS)
    expect(problems.errors().at(-1)).toContain(`error ${MAX_LOGGED_ERRORS + 4}`)
    expect(problems.errors()[0]).toContain('error 5')
  })

  it('keeps no address from a message', () => {
    const { problems } = setup()
    problems.record(new Error('Failed to fetch https://example.test/some/path?name=private from file:///home/x/y.js'))
    const kept = problems.errors().join('\n')
    expect(kept).toContain('Failed to fetch')
    expect(kept).not.toMatch(/example\.test|private|\/home\//)
  })

  it('keeps no path, e-mail address or scheme-less host from a message', () => {
    const { problems } = setup()
    for (const message of [
      'Cannot load C:\\Users\\Jo\\x.js',
      'Cannot load /home/jo/x.ts',
      'Mail a@b.c about it',
      'Cannot reach www.example.test now',
      'Cannot open data:text/plain,secret and blob:null/abc',
      'Mail to mailto:jo@example.test',
    ]) {
      problems.record(new Error(message))
    }
    const kept = problems.errors().join('\n')
    expect(kept).not.toMatch(/Jo\\|jo\/|\/home|a@b|www\.|example\.test|secret|blob:null|mailto:jo/)
    expect(kept).toContain('Cannot load')
  })

  it('drops the message of a SyntaxError, which can quote text the player pasted', () => {
    const { problems } = setup()
    try {
      JSON.parse('{"my diary": pasted text')
    } catch (error) {
      problems.record(error)
    }
    const kept = problems.errors().join('\n')
    expect(kept).toContain('SyntaxError')
    expect(kept).not.toMatch(/diary|pasted/)
  })

  it('bounds the work for a very long message', () => {
    const { problems } = setup()
    const started = Date.now()
    problems.record(new Error('a.'.repeat(50_000)))
    problems.record(new Error('a.a.a.'.repeat(100_000)))
    expect(Date.now() - started).toBeLessThan(250)
    expect(problems.errors()[0]!.length).toBeLessThanOrEqual(MAX_ERROR_CHARS)
  })

  it('redraws only when what the player sees changes', () => {
    const { problems, redraw } = setup()
    problems.record(new Error('same'))
    redraw.mockClear()
    problems.record(new Error('same'))
    problems.record(new Error('same'))
    expect(redraw).not.toHaveBeenCalled()
    problems.props().onDismiss()
    redraw.mockClear()
    problems.record(new Error('same'))
    expect(redraw).toHaveBeenCalledTimes(1)
  })

  it('does not fill the log with the same message again and again', () => {
    const { problems } = setup()
    for (let i = 0; i < 5; i++) problems.record(new Error('same'))
    expect(problems.errors()).toHaveLength(1)
  })

  it('can be dismissed, and comes back with the next error', () => {
    const { problems } = setup()
    problems.record(new Error('one'))
    problems.props().onDismiss()
    expect(problems.props().unexpected).toBe(false)
    problems.record(new Error('two'))
    expect(problems.props().unexpected).toBe(true)
  })
})

describe('a game that is not being saved (the Story 7.2 entry)', () => {
  it('shows while the last autosave failed and clears when one stores', () => {
    const { problems } = setup()
    problems.saveResult(false)
    expect(problems.props().saveFailing).toBe(true)
    problems.saveResult(true)
    expect(problems.props().saveFailing).toBe(false)
  })

  it('is not an unexpected error, but its text is kept for the diagnostics', () => {
    const { problems } = setup()
    problems.record(new SaveWriteError(['sc:save:current']))
    expect(problems.props().unexpected).toBe(false)
    expect(problems.errors().join('\n')).toContain('sc:save:current')
  })

  it('cannot be dismissed away while it is true', () => {
    const { problems } = setup()
    problems.saveResult(false)
    problems.props().onDismiss()
    expect(problems.props().saveFailing).toBe(true)
  })
})

// Story 10.1 (Epic 1 retro): a core failure halts the runtime, and the player is told the game has stopped.
describe('a stopped game', () => {
  it('turns on a stopped message, redraws, keeps the error in the log, and cannot be dismissed', () => {
    const { problems, redraw } = setup()
    expect(problems.props().stopped).toBe(false)
    problems.halted(new Error('step failed'))
    expect(problems.props().stopped).toBe(true)
    expect(redraw).toHaveBeenCalled()
    expect(problems.errors()).toEqual(['Error: step failed'])
    problems.props().onDismiss()
    expect(problems.props().stopped).toBe(true)
  })
})

// Fix one-tab-saves: a page of the game opened later took the save. Nothing went wrong, so nothing is logged.
describe('a game taken over by another page', () => {
  it('turns on the stopped message as a takeover, redraws once, logs nothing, and cannot be dismissed', () => {
    const { problems, redraw } = setup()
    expect(problems.props().superseded).toBe(false)
    problems.superseded()
    expect(problems.props()).toMatchObject({ stopped: true, superseded: true })
    expect(redraw).toHaveBeenCalledTimes(1)
    problems.superseded()
    expect(redraw).toHaveBeenCalledTimes(1)
    expect(problems.errors()).toEqual([])
    problems.props().onDismiss()
    expect(problems.props()).toMatchObject({ stopped: true, superseded: true })
  })
})
