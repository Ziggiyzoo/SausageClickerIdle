// Story 9.3: the controller runs one session on the frame scheduler and the monotonic clock, pauses it when the page hides or
// the window blurs, and never pays. Everything is faked, so time moves only when a test moves it.
import { describe, expect, it, vi } from 'vitest'
import type { Claim } from '../minigames/host.ts'
import { tapGame, TAP_TARGET } from '../minigames/fixture.testing.ts'
import type { GameInput, MiniGame } from '../minigames/types.ts'
import { createFakeClock, createFakeLifecycle, createManualFrameScheduler } from '../platform/memory/index.ts'
import { createMiniGameController } from './minigame-controller.ts'

const primary: GameInput = { kind: 'action', name: 'primary' }
const entry = { game: tapGame as MiniGame, name: 'Tap test' }

const setup = ({ scale = 1, hidden = false, characterKeys = true } = {}) => {
  const clock = createFakeClock()
  const frames = createManualFrameScheduler()
  const lifecycle = createFakeLifecycle({ hidden })
  const blurs = new Set<() => void>()
  let currentScale = scale
  const focus = vi.fn<(target: string) => void>()
  const redraw = vi.fn()
  const controller = createMiniGameController({
    frames,
    clock,
    lifecycle,
    onBlur: (cb) => {
      blurs.add(cb)
      return () => void blurs.delete(cb)
    },
    timeScale: () => currentScale,
    characterKeys: () => characterKeys,
    redraw,
    focus,
  })
  const frame = (ms: number) => {
    clock.advance(ms)
    frames.tick(clock.monotonicNow())
  }
  return {
    controller,
    clock,
    frames,
    lifecycle,
    focus,
    redraw,
    frame,
    blur: () => blurs.forEach((cb) => cb()),
    setScale: (n: number) => void (currentScale = n),
  }
}
const noClaim = { seed: 1, rewards: 'none' } as const

describe('opening and closing (Story 9.3, AC 3 and 5)', () => {
  it('has no props until a session opens, and focuses the play area when one does', () => {
    const { controller, focus } = setup()
    expect(controller.props()).toBeNull()
    expect(controller.isOpen()).toBe(false)
    controller.open(entry, noClaim)
    expect(controller.isOpen()).toBe(true)
    expect(controller.props()).toMatchObject({ gameId: 'tap-test', name: 'Tap test', status: 'playing', score: 0 })
    expect(controller.props()!.hint).toEqual(tapGame.hint)
    expect(focus).toHaveBeenLastCalledWith('playArea')
  })

  it('tells a listener when a session opens and closes (what Story 9.5 needs for OD6)', () => {
    const { controller } = setup()
    const seen: boolean[] = []
    const off = controller.onOpenChange((open) => seen.push(open))
    controller.open(entry, noClaim)
    controller.close()
    controller.close()
    expect(seen).toEqual([true, false])
    off()
    controller.open(entry, noClaim)
    expect(seen).toEqual([true, false])
  })

  it('refuses a second session while one is open', () => {
    const { controller } = setup()
    controller.open(entry, noClaim)
    expect(() => controller.open(entry, noClaim)).toThrow(/already open/)
  })

  it('closing stops the frame loop, gives focus back and leaves no session', () => {
    const { controller, frames } = setup()
    const returnFocus = vi.fn()
    controller.open(entry, { ...noClaim, returnFocus })
    expect(frames.pending()).toBe(1)
    controller.close()
    expect(frames.pending()).toBe(0)
    expect(returnFocus).toHaveBeenCalledOnce()
    expect(controller.props()).toBeNull()
  })

  it('a reloaded tab is a new controller: no session, so nothing to pay or cool down', () => {
    const first = setup()
    first.controller.open(entry, { seed: 1, rewards: 'claim', onClaim: () => {} })
    first.frame(1000)
    const second = setup()
    expect(second.controller.isOpen()).toBe(false)
    expect(second.controller.props()).toBeNull()
  })
})

describe('stepping on the frame loop (Story 9.3, AC 3)', () => {
  it('steps by the monotonic time between frames and shows the score and the seconds left', () => {
    const { controller, frame } = setup()
    controller.open(entry, noClaim)
    controller.props()!.onInput(primary)
    frame(500)
    expect(controller.props()).toMatchObject({ score: 1, secondsLeft: Math.ceil((tapGame.maxDurationMs - 500) / 1000) })
  })

  it('finishes at the limit, stops asking for frames, announces the score and focuses the result', () => {
    const { controller, frames, focus, frame } = setup()
    controller.open(entry, noClaim)
    frame(tapGame.maxDurationMs)
    expect(controller.props()).toMatchObject({ status: 'finished', result: { score: 0, claimable: false } })
    expect(controller.props()!.announcement).toBe('Finished. Your score is 0.')
    expect(frames.pending()).toBe(0)
    expect(focus).toHaveBeenLastCalledWith('result')
    expect(controller.isOpen()).toBe(true)
  })

  it('stretches the limit by the time scale read when the session opened, not by a later change', () => {
    const { controller, frame, setScale } = setup({ scale: 2 })
    controller.open(entry, noClaim)
    setScale(1)
    frame(tapGame.maxDurationMs)
    expect(controller.props()!.status).toBe('playing')
    frame(tapGame.maxDurationMs)
    expect(controller.props()!.status).toBe('finished')
  })

  it('delivers the queued input once and then clears it', () => {
    const { controller, frame } = setup()
    controller.open(entry, noClaim)
    controller.props()!.onInput(primary)
    frame(16)
    frame(16)
    expect(controller.props()!.score).toBe(1)
  })

  it('passes the character-keys setting to the view', () => {
    const off = setup({ characterKeys: false })
    off.controller.open(entry, noClaim)
    expect(off.controller.props()!.characterKeys).toBe(false)
    const on = setup()
    on.controller.open(entry, noClaim)
    expect(on.controller.props()!.characterKeys).toBe(true)
  })
})

describe('pausing (Story 9.3, AC 4)', () => {
  it('pauses on hidden, announces it, and stops asking for frames', () => {
    const { controller, lifecycle, frames, frame } = setup()
    controller.open(entry, noClaim)
    frame(1000)
    lifecycle.hide()
    expect(controller.props()).toMatchObject({ status: 'paused', announcement: 'Paused. Choose Resume to carry on.' })
    expect(frames.pending()).toBe(0)
  })

  it('pauses on window blur too', () => {
    const { controller, blur } = setup()
    controller.open(entry, noClaim)
    blur()
    expect(controller.props()!.status).toBe('paused')
  })

  it('loses no time: a long pause, then resume, carries on from where it stopped', () => {
    const { controller, lifecycle, clock, frame } = setup()
    controller.open(entry, noClaim)
    frame(1000)
    lifecycle.hide()
    clock.advance(10 * 60_000)
    lifecycle.show()
    expect(controller.props()!.status).toBe('paused')
    controller.props()!.onResume()
    frame(500)
    expect(controller.props()).toMatchObject({
      status: 'playing',
      secondsLeft: Math.ceil((tapGame.maxDurationMs - 1500) / 1000),
    })
  })

  it('counts the time played up to the moment of the pause, not the frame before it', () => {
    const { controller, lifecycle, clock } = setup()
    controller.open(entry, noClaim)
    clock.advance(1000)
    lifecycle.hide()
    controller.props()!.onResume()
    expect(controller.props()!.secondsLeft).toBe(Math.ceil((tapGame.maxDurationMs - 1000) / 1000))
  })

  it('focuses the Resume button when the page is back, and the play area after Resume', () => {
    const { controller, lifecycle, focus } = setup()
    controller.open(entry, noClaim)
    lifecycle.hide()
    lifecycle.show()
    expect(focus).toHaveBeenLastCalledWith('resume')
    controller.props()!.onResume()
    expect(focus).toHaveBeenLastCalledWith('playArea')
  })

  it('does not resume by itself when the page comes back', () => {
    const { controller, lifecycle, frames } = setup()
    controller.open(entry, noClaim)
    lifecycle.hide()
    lifecycle.show()
    expect(controller.props()!.status).toBe('paused')
    expect(frames.pending()).toBe(0)
  })

  it('opens paused when the page is hidden at the start', () => {
    const { controller } = setup({ hidden: true })
    controller.open(entry, noClaim)
    expect(controller.props()!.status).toBe('paused')
  })

  it('ignores hidden and blur when no session is open or it has finished', () => {
    const { controller, lifecycle, blur, frame } = setup()
    lifecycle.hide()
    blur()
    lifecycle.show()
    controller.open(entry, noClaim)
    controller.props()!.onResume()
    frame(tapGame.maxDurationMs)
    blur()
    expect(controller.props()!.status).toBe('finished')
  })

  it('a second hidden or blur while paused does nothing more', () => {
    const { controller, lifecycle, blur } = setup()
    controller.open(entry, noClaim)
    lifecycle.hide()
    blur()
    controller.props()!.onResume()
    expect(controller.props()!.status).toBe('playing')
  })

  it('drops input pressed while paused', () => {
    const { controller, lifecycle, frame } = setup()
    controller.open(entry, noClaim)
    lifecycle.hide()
    controller.props()!.onInput(primary)
    lifecycle.show()
    controller.props()!.onResume()
    frame(16)
    expect(controller.props()!.score).toBe(0)
  })
})

describe('claiming (Story 9.3, AC 6)', () => {
  const finish = (c: ReturnType<typeof setup>) => {
    for (let i = 0; i < TAP_TARGET; i++) c.controller.props()!.onInput(primary)
    c.frame(100)
  }

  it('offers no claim in none mode, and the props carry no claim handler', () => {
    const c = setup()
    c.controller.open(entry, noClaim)
    finish(c)
    expect(c.controller.props()!.result).toEqual({ score: TAP_TARGET, claimable: false })
    expect(c.controller.props()!.onClaim).toBeUndefined()
  })

  it('hands the claim to the caller once in claim mode, then closes', () => {
    const c = setup()
    const onClaim = vi.fn<(claim: Claim) => void>()
    c.controller.open(entry, { seed: 1, rewards: 'claim', onClaim })
    finish(c)
    expect(c.controller.props()!.result).toEqual({ score: TAP_TARGET, claimable: true })
    const props = c.controller.props()!
    props.onClaim!()
    expect(onClaim).toHaveBeenCalledExactlyOnceWith({ gameId: 'tap-test', score: TAP_TARGET })
    expect(c.controller.isOpen()).toBe(false)
    expect(() => props.onClaim!()).not.toThrow()
    expect(onClaim).toHaveBeenCalledOnce()
  })

  it('closes even if the claim handler throws, so it cannot be claimed twice', () => {
    const c = setup()
    const onClaim = vi.fn(() => {
      throw new Error('boom')
    })
    c.controller.open(entry, { seed: 1, rewards: 'claim', onClaim })
    finish(c)
    expect(() => c.controller.props()!.onClaim!()).toThrow('boom')
    expect(c.controller.isOpen()).toBe(false)
  })

  it('offers no claim for a session closed before it finished', () => {
    const c = setup()
    const onClaim = vi.fn()
    c.controller.open(entry, { seed: 1, rewards: 'claim', onClaim })
    expect(c.controller.props()!.onClaim).toBeUndefined()
    c.controller.close()
    expect(onClaim).not.toHaveBeenCalled()
  })
})
