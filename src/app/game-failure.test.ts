// Story 10.1: what a running game does when it fails, with fakes (main.ts cannot be imported under vitest).
import { describe, expect, it, vi } from 'vitest'
import { routeFailures } from './game-failure.ts'

const setup = () => {
  const failures: ((error: unknown) => void)[] = []
  const runtime = { onFailure: vi.fn((l: (error: unknown) => void) => void failures.push(l)), stop: vi.fn() }
  const autosave = { stop: vi.fn() }
  const problems = { halted: vi.fn() }
  const stopGame = routeFailures({ runtime: runtime as never, autosave, problems })
  return { runtime, autosave, problems, stopGame, fail: (e: unknown) => failures.forEach((l) => l(e)) }
}

describe('routeFailures', () => {
  it('stops the autosave and tells the player when the runtime fails', () => {
    const { autosave, problems, fail, runtime } = setup()
    const boom = new Error('step failed')
    fail(boom)
    expect(autosave.stop).toHaveBeenCalledTimes(1)
    expect(problems.halted).toHaveBeenCalledWith(boom)
    expect(runtime.stop).not.toHaveBeenCalled()
  })

  it('stops the autosave and the runtime for a draw that failed', () => {
    const { autosave, runtime, stopGame } = setup()
    stopGame()
    expect(autosave.stop).toHaveBeenCalledTimes(1)
    expect(runtime.stop).toHaveBeenCalledTimes(1)
  })

  it('stops the runtime even when the autosave cannot be stopped', () => {
    const { autosave, runtime, stopGame } = setup()
    autosave.stop.mockImplementation(() => {
      throw new Error('timer gone')
    })
    expect(() => stopGame()).toThrow('timer gone')
    expect(runtime.stop).toHaveBeenCalledTimes(1)
  })
})
