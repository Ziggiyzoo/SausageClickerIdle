// The failed-boot screen's wiring with fakes: what it hands the shell, and when it may start a game.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AppProps } from '../ui/App.tsx'
import type { BootFailed, BootReady } from './boot.ts'
import type { PreparedImport } from './transfer.ts'
import { createShowFailure } from './show-failure.ts'
import { commitToFailed } from './transfer.ts'

const mocks = vi.hoisted(() => ({ prepareImport: vi.fn(), commitToFailed: vi.fn() }))
vi.mock('./transfer.ts', () => mocks)

const prepared = { preview: {} } as PreparedImport
const game = { id: 'game' } as unknown as BootReady

const setup = () => {
  mocks.prepareImport.mockReturnValue({ ok: true, prepared })
  mocks.commitToFailed.mockReturnValue(new Promise(() => undefined))
  const builds: AppProps[] = []
  const show = vi.fn((build: () => AppProps) => void builds.push(build()))
  const setRedraw = vi.fn()
  const mount = vi.fn()
  const reportError = vi.fn()
  const platform = {} as never
  const result = { failures: [], startNewGame: vi.fn(() => game) } as unknown as BootFailed
  createShowFailure({
    core: {} as never,
    config: {} as never,
    platform,
    show,
    setRedraw,
    mount,
    copy: vi.fn(),
    download: vi.fn(),
    reload: vi.fn(),
    reportError,
  })(result)
  const failure = () => builds.at(-1)!.failure!
  return { show, setRedraw, mount, reportError, platform, result, failure }
}

beforeEach(() => vi.clearAllMocks())

describe('the all-keys-failed screen', () => {
  it('draws on creation and registers the same draw as the shell redraw', () => {
    const { show, setRedraw } = setup()
    expect(show).toHaveBeenCalledTimes(1)
    const redraw = setRedraw.mock.calls[0]![0] as () => void
    redraw()
    expect(show).toHaveBeenCalledTimes(2)
  })

  it('asks for confirmation, and drops it again on cancel', () => {
    const { failure } = setup()
    expect(failure().confirming).toBe(false)
    failure().onAskNewGame()
    expect(failure().confirming).toBe(true)
    failure().onCancel()
    expect(failure().confirming).toBe(false)
  })

  it('mounts a new game when no import is being written', () => {
    const { failure, mount } = setup()
    failure().onNewGame()
    expect(mount).toHaveBeenCalledWith(game)
  })

  it('starts no game while an import is being written, and hands the failure and reportError to the commit', () => {
    const { failure, mount, platform, result, reportError } = setup()
    const slot = failure().importSlot as unknown as { props: { onCheck(text: string): void; onConfirm(): void } }
    slot.props.onCheck('text')
    slot.props.onConfirm()
    failure().onNewGame()
    expect(mount).not.toHaveBeenCalled()
    expect(commitToFailed).toHaveBeenCalledWith(result, prepared, platform, reportError)
  })

  it('reports an import whose commit rejects', async () => {
    const { failure, reportError } = setup()
    const boom = new Error('commit failed')
    mocks.commitToFailed.mockReturnValue(Promise.reject(boom))
    const slot = failure().importSlot as unknown as { props: { onCheck(text: string): void; onConfirm(): void } }
    slot.props.onCheck('text')
    slot.props.onConfirm()
    await Promise.resolve()
    await Promise.resolve()
    expect(reportError).toHaveBeenCalledWith(boom)
  })
})
