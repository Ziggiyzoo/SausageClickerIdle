// Story 10.1 (Epic 1 retro, 7.6 carry): a boot that fails leaves a plain screen with Reload and Copy diagnostics, not a blank page.
import { describe, expect, it, vi } from 'vitest'
import type { AppProps } from '../ui/App.tsx'
import { createShowBootFailure } from './show-boot-failure.ts'

const setup = () => {
  const builds: AppProps[] = []
  const show = vi.fn((build: () => AppProps) => void builds.push(build()))
  const setRedraw = vi.fn()
  const record = vi.fn()
  const reload = vi.fn()
  const diagnostics = { shown: null, notice: null, noticeSeq: 0, onCopy: vi.fn() }
  const showBootFailure = createShowBootFailure({ show, setRedraw, record, reload, diagnostics: () => diagnostics })
  return { builds, show, setRedraw, record, reload, diagnostics, showBootFailure }
}

describe('the boot failure screen', () => {
  it('records the error, then draws a reload action and the diagnostics without a save', () => {
    const { builds, record, showBootFailure, diagnostics } = setup()
    const boom = new Error('storage blocked')
    showBootFailure(boom)
    expect(record).toHaveBeenCalledWith(boom)
    expect(builds.at(-1)!.bootFailed).toBeDefined()
    expect(builds.at(-1)!.diagnostics).toBe(diagnostics)
  })

  it('makes the screen the current one before it records the error, so recording redraws this screen', () => {
    const { setRedraw, record, showBootFailure } = setup()
    showBootFailure(new Error('x'))
    expect(setRedraw.mock.invocationCallOrder[0]!).toBeLessThan(record.mock.invocationCallOrder[0]!)
  })

  it('reloads the page from its action', () => {
    const { builds, reload, showBootFailure } = setup()
    showBootFailure(new Error('x'))
    builds.at(-1)!.bootFailed!.onReload()
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('makes itself the screen that later redraws draw', () => {
    const { show, setRedraw, showBootFailure } = setup()
    showBootFailure(new Error('one'))
    const redraw = setRedraw.mock.calls[0]![0] as () => void
    const before = show.mock.calls.length
    redraw()
    expect(show.mock.calls.length).toBe(before + 1)
  })

  it('draws once for each failure and registers its redraw each time, so a second failure is not lost', () => {
    const { show, setRedraw, record, showBootFailure } = setup()
    showBootFailure(new Error('one'))
    showBootFailure(new Error('two'))
    expect(show).toHaveBeenCalledTimes(2)
    expect(setRedraw).toHaveBeenCalledTimes(2)
    expect(record).toHaveBeenCalledTimes(2)
  })
})
