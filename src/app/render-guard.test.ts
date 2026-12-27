// The render guard's two latches (re-entrancy and a failed draw) with Preact and the DOM faked: the e2e only sees the message.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type * as Preact from 'preact'
import type { AppProps } from '../ui/App.tsx'
import { createProblems } from './problems.ts'
import { createRenderGuard } from './render-guard.ts'

const render = vi.hoisted(() => vi.fn())
vi.mock('preact', async (importOriginal) => ({ ...(await importOriginal<typeof Preact>()), render }))

const setup = () => {
  const message = { setAttribute: vi.fn(), textContent: '' }
  const toggle = vi.fn()
  vi.stubGlobal('document', { createElement: vi.fn(() => message), documentElement: { classList: { toggle } } })
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  const mountPoint = { replaceChildren: vi.fn() }
  const problems = createProblems({ redraw: vi.fn() })
  const show = createRenderGuard({
    mountPoint: mountPoint as unknown as HTMLElement,
    problems,
    reducedMotion: () => false,
    settingsProps: () => ({}),
  })
  return { show, mountPoint, message, problems, toggle }
}
const props = {} as AppProps

beforeEach(() => {
  render.mockReset()
  vi.restoreAllMocks()
})

describe('reduced motion on the root (Story 10.6, AC 8)', () => {
  const guardWith = (reduced: () => boolean) => {
    const toggle = vi.fn()
    vi.stubGlobal('document', { createElement: vi.fn(), documentElement: { classList: { toggle } } })
    const show = createRenderGuard({
      mountPoint: {} as HTMLElement,
      problems: createProblems({ redraw: vi.fn() }),
      reducedMotion: reduced,
      settingsProps: () => ({}),
    })
    return { show, toggle }
  }

  it('puts the reduced-motion class on document.documentElement when the setting or the device asks, so an overlay or the debug panel outside <main> is covered', () => {
    const { show, toggle } = guardWith(() => true)
    show(() => props)
    expect(toggle).toHaveBeenCalledWith('reduced-motion', true)
  })

  it('takes the class off again when motion is wanted, on the next draw', () => {
    let reduced = true
    const { show, toggle } = guardWith(() => reduced)
    show(() => props)
    reduced = false
    show(() => props)
    expect(toggle).toHaveBeenLastCalledWith('reduced-motion', false)
  })
})

describe('the render guard', () => {
  it('draws the props a build makes', () => {
    const { show } = setup()
    show(() => props)
    expect(render).toHaveBeenCalledTimes(1)
  })

  it('hands App the play props, the shell error handler and the page reload', () => {
    const { mountPoint, problems } = setup()
    const onShellError = vi.fn()
    const reload = vi.fn()
    const play = {} as never
    const show = createRenderGuard({
      mountPoint: mountPoint as unknown as HTMLElement,
      problems,
      reducedMotion: () => false,
      settingsProps: () => ({}),
      playProps: () => ({ play }),
      onShellError,
      reload,
    })
    show(() => props)
    const drawn = render.mock.calls[0]![0] as { props: AppProps }
    expect(drawn.props.play).toBe(play)
    expect(drawn.props.onShellError).toBe(onShellError)
    expect(drawn.props.problems?.onReload).toBe(reload)
  })

  it('replaces the page with a plain alert, and records the error, when a build throws', () => {
    const { show, mountPoint, message, problems } = setup()
    show(() => {
      throw new Error('bad props')
    })
    // The only render is the unmount of the old tree.
    expect(render.mock.calls.map(([vnode]) => vnode)).toEqual([null])
    expect(message.setAttribute).toHaveBeenCalledWith('role', 'alert')
    expect(message.textContent).toMatch(/Something unexpected went wrong/)
    expect(mountPoint.replaceChildren).toHaveBeenCalledWith(message)
    expect(problems.errors()).toHaveLength(1)
  })

  it('draws nothing more once a draw has failed', () => {
    const { show } = setup()
    show(() => {
      throw new Error('bad props')
    })
    const rendersAfterFailure = render.mock.calls.length
    show(() => props)
    expect(render).toHaveBeenCalledTimes(rendersAfterFailure)
  })

  it('drops a draw requested from inside a draw', () => {
    const { show } = setup()
    const inner = vi.fn(() => props)
    show(() => {
      show(inner)
      return props
    })
    expect(inner).not.toHaveBeenCalled()
    expect(render).toHaveBeenCalledTimes(1)
  })

  it('allows a draw after a good one has finished', () => {
    const { show } = setup()
    show(() => props)
    show(() => props)
    expect(render).toHaveBeenCalledTimes(2)
  })
})

// Story 10.1 (7.6 carry): a render that throws must not leave the runtime and autosave overwriting the last good save.
describe('onBroken', () => {
  it('is called once, with the error, when a draw fails, and not again', () => {
    const onBroken = vi.fn()
    const message = { setAttribute: vi.fn(), textContent: '' }
    const toggle = vi.fn()
    vi.stubGlobal('document', { createElement: vi.fn(() => message), documentElement: { classList: { toggle } } })
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const show = createRenderGuard({
      mountPoint: { replaceChildren: vi.fn() } as unknown as HTMLElement,
      problems: createProblems({ redraw: vi.fn() }),
      reducedMotion: () => false,
      settingsProps: () => ({}),
      onBroken,
    })
    const boom = new Error('bad props')
    show(() => {
      throw boom
    })
    show(() => {
      throw boom
    })
    expect(onBroken).toHaveBeenCalledTimes(1)
    expect(onBroken).toHaveBeenCalledWith(boom)
  })

  it('is not called for a draw that succeeds', () => {
    const onBroken = vi.fn()
    const show = createRenderGuard({
      mountPoint: {} as unknown as HTMLElement,
      problems: createProblems({ redraw: vi.fn() }),
      reducedMotion: () => false,
      settingsProps: () => ({}),
      onBroken,
    })
    show(() => props)
    expect(onBroken).not.toHaveBeenCalled()
  })

  it('stops the game before it records the error, so a failing record cannot leave it saving', () => {
    const { mountPoint, problems } = setup()
    const order: string[] = []
    vi.spyOn(problems, 'record').mockImplementation(() => void order.push('record'))
    const show = createRenderGuard({
      mountPoint: mountPoint as unknown as HTMLElement,
      problems,
      reducedMotion: () => false,
      settingsProps: () => ({}),
      onBroken: () => void order.push('onBroken'),
    })
    show(() => {
      throw new Error('bad props')
    })
    expect(order).toEqual(['onBroken', 'record'])
  })
})

// After the page is replaced, the Preact tree and its useGame subscriptions would stay alive on detached nodes.
describe('a failed draw', () => {
  it('unmounts the tree before it replaces the page, and replaces it even if the unmount throws', () => {
    const { show, mountPoint } = setup()
    const order: string[] = []
    render.mockImplementation((vnode: unknown) => {
      order.push(vnode === null ? 'unmount' : 'draw')
      if (vnode === null) throw new Error('unmount failed')
    })
    mountPoint.replaceChildren.mockImplementation(() => void order.push('replace'))
    show(() => props)
    show(() => {
      throw new Error('bad props')
    })
    expect(render.mock.calls.at(-1)).toEqual([null, mountPoint])
    expect(order).toEqual(['draw', 'unmount', 'replace'])
  })
})
