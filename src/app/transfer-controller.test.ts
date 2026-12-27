// Story 7.4: the state behind the export and import controls, with fake dependencies and no DOM. What each button does,
// in the order a player presses them (AC 1, AC 3, AC 4, AC 6; WCAG 3.3.1, 3.3.3, 3.3.6).
import { describe, expect, it, vi } from 'vitest'
import type { CommitResult, PrepareResult, PreparedImport } from './transfer.ts'
import { createTransferController } from './transfer-controller.ts'

const prepared = {
  preview: { dimension: 1, region: 'R', location: 'L', savedAt: 5, gameVersion: '0.1.0' },
} as PreparedImport

const setup = (
  over: {
    prepare?: (text: string) => PrepareResult
    commit?: (p: PreparedImport) => Promise<CommitResult>
    replaces?: 'game' | 'saves'
    exporter?: boolean
    copy?: (text: string) => Promise<void>
    readFile?: (file: File) => Promise<string>
    onScreen?: boolean
  } = {},
) => {
  const deps = {
    prepare: vi.fn(over.prepare ?? ((): PrepareResult => ({ ok: true, prepared }))),
    commit: vi.fn(over.commit ?? (() => Promise.resolve<CommitResult>({ ok: true }))),
    replaces: over.replaces ?? ('game' as const),
    exporter:
      over.exporter === false
        ? undefined
        : {
            text: vi.fn(() => 'SC1:abc'),
            file: vi.fn(() => ({ name: 'sausage-clicker-2026-12-22.json', content: '{}' })),
          },
    readFile: vi.fn(over.readFile ?? (() => Promise.resolve('file text'))),
    copy: vi.fn(over.copy ?? (() => Promise.resolve())),
    download: vi.fn(),
    reload: vi.fn(),
    redraw: vi.fn(),
    reportError: vi.fn(),
    focus: vi.fn(),
    onScreen: vi.fn(() => over.onScreen ?? true),
  }
  return { deps, controller: createTransferController(deps) }
}
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('export', () => {
  it('shows the text only when asked, and downloads the file by its name', () => {
    const { controller, deps } = setup()
    expect(controller.exportProps()!.exported).toBeNull()
    controller.exportProps()!.onShow()
    expect(controller.exportProps()!.exported).toBe('SC1:abc')
    expect(deps.redraw).toHaveBeenCalled()
    controller.exportProps()!.onDownload()
    expect(deps.download).toHaveBeenCalledWith('sausage-clicker-2026-12-22.json', '{}')
  })

  it('copies the save as it is now, not as it was when it was last shown', async () => {
    const { controller, deps } = setup()
    deps.exporter!.text.mockReturnValueOnce('SC1:one').mockReturnValueOnce('SC1:two')
    controller.exportProps()!.onShow()
    controller.exportProps()!.onCopy()
    await flush()
    expect(deps.copy).toHaveBeenCalledWith('SC1:two')
    expect(controller.exportProps()!.exported).toBe('SC1:two')
  })

  it('says whether the copy worked, and what to do when it did not', async () => {
    const ok = setup()
    ok.controller.exportProps()!.onShow()
    ok.controller.exportProps()!.onCopy()
    await flush()
    expect(ok.deps.copy).toHaveBeenCalledWith('SC1:abc')
    expect(ok.controller.exportProps()!.notice).toMatch(/copied/i)

    const bad = setup({ copy: () => Promise.reject(new Error('denied')) })
    bad.controller.exportProps()!.onShow()
    bad.controller.exportProps()!.onCopy()
    await flush()
    expect(bad.controller.exportProps()!.notice).toMatch(/could not copy.*select/i)
  })

  it('has no export when there is no running game', () => {
    expect(setup({ exporter: false }).controller.exportProps()).toBeUndefined()
  })
})

describe('import', () => {
  it('a valid save goes to the preview, with what it replaces, and nothing is committed', () => {
    const { controller, deps } = setup({ replaces: 'saves' })
    controller.importProps().onCheck('SC1:abc')
    expect(deps.prepare).toHaveBeenCalledWith('SC1:abc')
    expect(controller.importProps().view).toEqual({ stage: 'preview', preview: prepared.preview, replaces: 'saves' })
    expect(deps.commit).not.toHaveBeenCalled()
  })

  it('an invalid save shows its message in the form and commits nothing', () => {
    const { controller, deps } = setup({
      prepare: () => ({ ok: false, message: 'Bad. Your game has not been changed.' }),
    })
    controller.importProps().onCheck('x')
    expect(controller.importProps().view).toEqual({
      stage: 'form',
      error: 'Bad. Your game has not been changed.',
      text: 'x',
    })
    expect(deps.commit).not.toHaveBeenCalled()
  })

  it('cancel goes back to the form with the text the player had put in, so nothing is typed twice (WCAG 3.3.7)', () => {
    const { controller } = setup()
    controller.importProps().onCheck('x')
    controller.importProps().onCancel()
    expect(controller.importProps().view).toEqual({ stage: 'form', error: null, text: 'x' })
  })

  it('a commit that failed returns to the form with the text kept', async () => {
    const { controller } = setup({
      commit: () => Promise.resolve({ ok: false, stage: 'backup', retired: false, message: 'No.' }),
    })
    controller.importProps().onCheck('pasted code')
    controller.importProps().onConfirm()
    await flush()
    expect(controller.importProps().view).toEqual({ stage: 'form', error: 'No.', text: 'pasted code' })
  })

  it('confirm commits what was previewed, once, and reloads when it worked', async () => {
    const { controller, deps } = setup()
    controller.importProps().onCheck('x')
    controller.importProps().onConfirm()
    controller.importProps().onConfirm()
    expect(controller.importProps().view).toEqual({ stage: 'working' })
    await flush()
    expect(deps.commit).toHaveBeenCalledTimes(1)
    expect(deps.commit).toHaveBeenCalledWith(prepared)
    expect(deps.reload).toHaveBeenCalledTimes(1)
  })

  it('confirm with nothing previewed does nothing', async () => {
    const { controller, deps } = setup()
    controller.importProps().onConfirm()
    await flush()
    expect(deps.commit).not.toHaveBeenCalled()
  })

  it('a backup that failed leaves the game running and the form with the reason', async () => {
    const message = 'A copy of your game could not be stored.'
    const { controller, deps } = setup({
      commit: () => Promise.resolve({ ok: false, stage: 'backup', retired: false, message }),
    })
    controller.importProps().onCheck('x')
    controller.importProps().onConfirm()
    await flush()
    expect(controller.importProps().view).toEqual({ stage: 'form', error: message, text: 'x' })
    expect(deps.reload).not.toHaveBeenCalled()
  })

  it('a write that failed after the game was stopped offers only the reload', async () => {
    const message = 'Could not be stored. Reload the page.'
    const { controller, deps } = setup({
      commit: () => Promise.resolve({ ok: false, stage: 'write', retired: true, message }),
    })
    controller.importProps().onCheck('x')
    controller.importProps().onConfirm()
    await flush()
    expect(controller.importProps().view).toEqual({ stage: 'stopped', message })
    expect(deps.reload).not.toHaveBeenCalled()
    controller.importProps().onReload()
    expect(deps.reload).toHaveBeenCalledTimes(1)
  })

  it('a write that failed with no game to stop returns to the form', async () => {
    const message = 'Could not be stored.'
    const { controller } = setup({
      commit: () => Promise.resolve({ ok: false, stage: 'write', retired: false, message }),
    })
    controller.importProps().onCheck('x')
    controller.importProps().onConfirm()
    await flush()
    expect(controller.importProps().view).toEqual({ stage: 'form', error: message, text: 'x' })
  })

  it('a commit that throws is reported plainly, with no internals', async () => {
    const { controller } = setup({ commit: () => Promise.reject(new Error('secret at x.ts:1:2')) })
    controller.importProps().onCheck('x')
    controller.importProps().onConfirm()
    await flush()
    const view = controller.importProps().view
    expect(view.stage).toBe('stopped')
    expect(JSON.stringify(view)).not.toMatch(/secret|x\.ts/)
  })

  it('a commit that throws is passed to reportError', async () => {
    const error = new Error('write blew up')
    const { controller, deps } = setup({ commit: () => Promise.reject(error) })
    controller.importProps().onCheck('x')
    controller.importProps().onConfirm()
    await flush()
    expect(deps.reportError).toHaveBeenCalledTimes(1)
    expect(deps.reportError).toHaveBeenCalledWith(error)
    expect(controller.importProps().view.stage).toBe('stopped')
  })

  it('a commit that throws is reported before the stopped screen is drawn, so a failing draw cannot lose it', async () => {
    const { controller, deps } = setup({ commit: () => Promise.reject(new Error('write blew up')) })
    controller.importProps().onCheck('x')
    controller.importProps().onConfirm()
    deps.redraw.mockClear()
    await flush()
    expect(deps.reportError.mock.invocationCallOrder[0]).toBeLessThan(deps.redraw.mock.invocationCallOrder[0]!)
  })

  it('a commit that fails in the ordinary way reports nothing: its message is the report', async () => {
    const { controller, deps } = setup({
      commit: () =>
        Promise.resolve<CommitResult>({ ok: false, stage: 'write', retired: false, message: 'Free some space.' }),
    })
    controller.importProps().onCheck('x')
    controller.importProps().onConfirm()
    await flush()
    expect(deps.reportError).not.toHaveBeenCalled()
  })
})

describe('busy', () => {
  it('is true only from the confirmation, so a screen can refuse to start a game meanwhile', async () => {
    const { controller } = setup({ commit: () => new Promise<CommitResult>(() => undefined) })
    expect(controller.busy()).toBe(false)
    controller.importProps().onCheck('x')
    expect(controller.busy()).toBe(false)
    controller.importProps().onConfirm()
    expect(controller.busy()).toBe(true)
  })
})

describe('leave and unlessBusy', () => {
  it('leave lets a file that was being read finish without drawing anything, so a screen that was left stays left', async () => {
    let finish: (text: string) => void = () => undefined
    const { controller, deps } = setup({ readFile: () => new Promise<string>((resolve) => (finish = resolve)) })
    controller.importProps().onFile({ size: 10 } as File)
    deps.redraw.mockClear()
    const left = vi.fn()
    expect(controller.leave(left)).toBe(true)
    expect(left).toHaveBeenCalledTimes(1)
    finish('file text')
    await flush()
    expect(deps.prepare).not.toHaveBeenCalled()
    expect(deps.redraw).not.toHaveBeenCalled()
  })

  it('a leave whose action throws propagates the error and leaves the screen live', async () => {
    const { controller, deps } = setup()
    const boom = new Error('startNewGame failed')
    expect(() =>
      controller.leave(() => {
        throw boom
      }),
    ).toThrow(boom)
    expect(controller.busy()).toBe(false)
    deps.redraw.mockClear()
    controller.importProps().onCheck('x')
    expect(deps.prepare).toHaveBeenCalledWith('x')
    expect(deps.redraw).toHaveBeenCalled()
    controller.importProps().onConfirm()
    await flush()
    expect(deps.commit).toHaveBeenCalledTimes(1)
    expect(deps.reload).toHaveBeenCalledTimes(1)
  })

  it('a leave whose action throws still accepts a file that was being read', async () => {
    let finish: (text: string) => void = () => undefined
    const { controller, deps } = setup({ readFile: () => new Promise<string>((resolve) => (finish = resolve)) })
    controller.importProps().onFile({ size: 10 } as File)
    expect(() =>
      controller.leave(() => {
        throw new Error('startNewGame failed')
      }),
    ).toThrow()
    finish('file text')
    await flush()
    expect(deps.prepare).toHaveBeenCalledWith('file text')
  })

  it('after leave, a confirmation, a check and a file do nothing', async () => {
    const { controller, deps } = setup()
    controller.importProps().onCheck('x')
    controller.leave(() => undefined)
    deps.redraw.mockClear()
    controller.importProps().onConfirm()
    controller.importProps().onCheck('y')
    controller.importProps().onFile({ size: 10 } as File)
    await flush()
    expect(deps.commit).not.toHaveBeenCalled()
    expect(deps.readFile).not.toHaveBeenCalled()
    expect(deps.prepare).toHaveBeenCalledTimes(1)
    expect(deps.redraw).not.toHaveBeenCalled()
  })

  it('while the import is being written neither leave nor unlessBusy runs its action', () => {
    const { controller } = setup({ commit: () => new Promise<CommitResult>(() => undefined) })
    controller.importProps().onCheck('x')
    controller.importProps().onConfirm()
    const act = vi.fn()
    expect(controller.leave(act)).toBe(false)
    expect(controller.unlessBusy(act)).toBe(false)
    expect(act).not.toHaveBeenCalled()
  })

  it('when idle, unlessBusy runs its action', () => {
    const { controller } = setup()
    const act = vi.fn()
    expect(controller.unlessBusy(act)).toBe(true)
    expect(act).toHaveBeenCalledTimes(1)
  })
})

describe('export that cannot be prepared', () => {
  it('says so instead of doing nothing, for each button', () => {
    const { controller, deps } = setup()
    deps.exporter!.text.mockImplementation(() => {
      throw new Error('clock')
    })
    deps.exporter!.file.mockImplementation(() => {
      throw new Error('clock')
    })
    for (const press of ['onShow', 'onCopy', 'onDownload'] as const) {
      controller.exportProps()![press]()
      expect(controller.exportProps()!.notice, press).toMatch(/could not be prepared/i)
    }
    expect(deps.copy).not.toHaveBeenCalled()
    expect(deps.download).not.toHaveBeenCalled()
  })
})

describe('import from a file', () => {
  it('checks the text of the file like pasted text', async () => {
    const { controller, deps } = setup()
    controller.importProps().onFile({ size: 10 } as File)
    await flush()
    expect(deps.prepare).toHaveBeenCalledWith('file text')
    expect(controller.importProps().view.stage).toBe('preview')
  })

  it('refuses a file far over the limit without reading it', async () => {
    const { controller, deps } = setup()
    controller.importProps().onFile({ size: 5 * 1024 * 1024 } as File)
    await flush()
    expect(deps.readFile).not.toHaveBeenCalled()
    const view = controller.importProps().view
    expect(view).toMatchObject({ stage: 'form' })
    expect((view as { error: string }).error).toMatch(/1,048,576/)
  })

  it('drops a file that arrives after something else was taken in', async () => {
    let finish: (text: string) => void = () => undefined
    const { controller, deps } = setup({ readFile: () => new Promise<string>((resolve) => (finish = resolve)) })
    controller.importProps().onFile({ size: 10 } as File)
    controller.importProps().onCheck('pasted')
    controller.importProps().onCancel()
    finish('file text')
    await flush()
    expect(deps.prepare).toHaveBeenCalledTimes(1)
    expect(deps.prepare).toHaveBeenCalledWith('pasted')
    expect(controller.importProps().view).toEqual({ stage: 'form', error: null, text: 'pasted' })
  })

  it('drops a file that arrives while the import is already being written', async () => {
    let finish: (text: string) => void = () => undefined
    const { controller, deps } = setup({
      readFile: () => new Promise<string>((resolve) => (finish = resolve)),
      commit: () => new Promise<CommitResult>(() => undefined),
    })
    controller.importProps().onFile({ size: 10 } as File)
    controller.importProps().onCheck('pasted')
    controller.importProps().onConfirm()
    finish('file text')
    await flush()
    expect(deps.prepare).toHaveBeenCalledTimes(1)
    expect(controller.importProps().view).toEqual({ stage: 'working' })
  })

  it('says so when a file cannot be read', async () => {
    const { controller } = setup({ readFile: () => Promise.reject(new Error('io')) })
    controller.importProps().onFile({ size: 10 } as File)
    await flush()
    expect(controller.importProps().view).toMatchObject({
      stage: 'form',
      error: expect.stringMatching(/could not be read/i),
    })
  })
})

// Story 10.1 (post-epic 7 carry): an error the message cannot carry still reaches the diagnostics.
describe('swallowed errors reach reportError', () => {
  it('reports the cause when a file cannot be read, and still shows the message', async () => {
    const boom = new Error('read failed')
    const { controller, deps } = setup({ readFile: () => Promise.reject(boom) })
    controller.importProps().onFile({ size: 1 } as File)
    await flush()
    expect(deps.reportError).toHaveBeenCalledWith(boom)
    expect(controller.importProps().view).toMatchObject({
      stage: 'form',
      error: expect.stringMatching(/could not be read/i),
    })
  })

  it('reports the cause when an export throws, and still shows the message', () => {
    const boom = new Error('encode failed')
    const { controller, deps } = setup()
    deps.exporter!.text.mockImplementation(() => {
      throw boom
    })
    controller.exportProps()!.onShow()
    expect(deps.reportError).toHaveBeenCalledWith(boom)
    expect(controller.exportProps()!.notice).toMatch(/could not be prepared/i)
  })
})

describe('focus after a control leaves (Story 10.6, AC 4)', () => {
  it('goes to the preview heading when the preview opens, and to the import heading after Cancel', () => {
    const { controller, deps } = setup()
    controller.importProps().onCheck('SC1:abc')
    expect(deps.focus).toHaveBeenLastCalledWith('importPreview')
    controller.importProps().onCancel()
    expect(deps.focus).toHaveBeenLastCalledWith('importCanceled')
  })

  it('goes to the import heading while the import is written, and again if it is refused or stopped', async () => {
    const refused = setup({
      commit: () => Promise.resolve<CommitResult>({ ok: false, stage: 'backup', retired: false, message: 'No.' }),
    })
    refused.controller.importProps().onCheck('SC1:abc')
    refused.controller.importProps().onConfirm()
    expect(refused.deps.focus).toHaveBeenLastCalledWith('importWorking')
    await flush()
    expect(refused.deps.focus).toHaveBeenLastCalledWith('importFailed')
    const stopped = setup({
      commit: () => Promise.resolve<CommitResult>({ ok: false, stage: 'write', retired: true, message: 'Stopped.' }),
    })
    stopped.controller.importProps().onCheck('SC1:abc')
    stopped.controller.importProps().onConfirm()
    await flush()
    expect(stopped.deps.focus).toHaveBeenLastCalledWith('importFailed')
  })

  it('does not move focus for a check that is refused: the form and its button stay where they are', () => {
    const { controller, deps } = setup({ prepare: () => ({ ok: false, message: 'Bad.' }) })
    controller.importProps().onCheck('x')
    expect(deps.focus).not.toHaveBeenCalled()
  })
})

describe('focus after the player has left the Settings tab (Story 10.6, review finding 20)', () => {
  it('does not take focus for a file read that finishes on another tab', async () => {
    const { controller, deps } = setup({ onScreen: false })
    controller.importProps().onFile(new File(['x'], 'save.json'))
    await flush()
    expect(deps.focus).not.toHaveBeenCalled()
  })

  it('does not take focus when a refused or stopped commit settles on another tab', async () => {
    const refused = setup({
      onScreen: false,
      commit: () => Promise.resolve<CommitResult>({ ok: false, stage: 'backup', retired: false, message: 'No.' }),
    })
    refused.controller.importProps().onCheck('SC1:abc')
    refused.controller.importProps().onConfirm()
    await flush()
    expect(refused.deps.focus).not.toHaveBeenCalled()
    const thrown = setup({ onScreen: false, commit: () => Promise.reject(new Error('boom')) })
    thrown.controller.importProps().onCheck('SC1:abc')
    thrown.controller.importProps().onConfirm()
    await flush()
    expect(thrown.deps.focus).not.toHaveBeenCalled()
  })
})

describe('notices and a stale commit (Story 10.6)', () => {
  it('counts a second identical Copied notice as a new message, so it is announced again (AC 3)', async () => {
    const { controller } = setup()
    controller.exportProps()!.onCopy()
    await flush()
    const first = controller.exportProps()!.noticeSeq!
    expect(controller.exportProps()!.notice).toBe('Copied.')
    controller.exportProps()!.onCopy()
    await flush()
    expect(controller.exportProps()!.notice).toBe('Copied.')
    expect(controller.exportProps()!.noticeSeq!).toBeGreaterThan(first)
  })

  it('puts focus on the import heading when the commit itself throws, as for any other stop (AC 4)', async () => {
    const { controller, deps } = setup({ commit: () => Promise.reject(new Error('boom')) })
    controller.importProps().onCheck('SC1:abc')
    controller.importProps().onConfirm()
    await flush()
    expect(deps.focus).toHaveBeenLastCalledWith('importFailed')
  })
})
