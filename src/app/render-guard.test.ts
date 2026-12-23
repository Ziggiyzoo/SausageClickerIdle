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
  vi.stubGlobal('document', { createElement: vi.fn(() => message) })
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  const mountPoint = { replaceChildren: vi.fn() }
  const problems = createProblems({ redraw: vi.fn() })
  const show = createRenderGuard({
    mountPoint: mountPoint as unknown as HTMLElement,
    problems,
    reducedMotion: () => false,
    settingsProps: () => ({}),
  })
  return { show, mountPoint, message, problems }
}
const props = {} as AppProps

beforeEach(() => {
  render.mockReset()
  vi.restoreAllMocks()
})

describe('the render guard', () => {
  it('draws the props a build makes', () => {
    const { show } = setup()
    show(() => props)
    expect(render).toHaveBeenCalledTimes(1)
  })

  it('replaces the page with a plain alert, and records the error, when a build throws', () => {
    const { show, mountPoint, message, problems } = setup()
    show(() => {
      throw new Error('bad props')
    })
    expect(render).not.toHaveBeenCalled()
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
    show(() => props)
    expect(render).not.toHaveBeenCalled()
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
