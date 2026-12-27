// Story 10.1: what a running game does when it fails, with fakes (main.ts cannot be imported under vitest).
import { describe, expect, it, vi } from 'vitest'
import { mountOrStop, routeFailures } from './game-failure.ts'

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

  it('still tells the player the game has stopped when the autosave cannot be stopped', () => {
    const { autosave, problems, fail } = setup()
    autosave.stop.mockImplementation(() => {
      throw new Error('timer gone')
    })
    const boom = new Error('step failed')
    expect(() => fail(boom)).toThrow('timer gone')
    expect(problems.halted).toHaveBeenCalledWith(boom)
  })
})

describe('mountOrStop', () => {
  const game = () => ({ runtime: { stop: vi.fn() }, autosave: { stop: vi.fn() } })

  it('mounts the game and leaves it running', () => {
    const ready = game()
    const mount = vi.fn()
    const problems = { halted: vi.fn() }
    mountOrStop({ ready: ready as never, mount, drawn: () => true, problems })
    expect(mount).toHaveBeenCalledWith(ready)
    expect(ready.autosave.stop).not.toHaveBeenCalled()
    expect(problems.halted).not.toHaveBeenCalled()
  })

  it('stops the game and rethrows when the mount fails before anything is drawn', () => {
    const ready = game()
    const boom = new Error('mount failed')
    const problems = { halted: vi.fn() }
    expect(() =>
      mountOrStop({
        ready: ready as never,
        mount: () => {
          throw boom
        },
        drawn: () => false,
        problems,
      }),
    ).toThrow(boom)
    expect(ready.autosave.stop).toHaveBeenCalledTimes(1)
    expect(ready.runtime.stop).toHaveBeenCalledTimes(1)
    expect(problems.halted).not.toHaveBeenCalled()
  })

  it('tells the player the game has stopped when the mount fails after the first draw', () => {
    const ready = game()
    const boom = new Error('mount failed late')
    const problems = { halted: vi.fn() }
    expect(() =>
      mountOrStop({
        ready: ready as never,
        mount: () => {
          throw boom
        },
        drawn: () => true,
        problems,
      }),
    ).toThrow(boom)
    expect(ready.runtime.stop).toHaveBeenCalledTimes(1)
    expect(problems.halted).toHaveBeenCalledWith(boom)
  })
})
