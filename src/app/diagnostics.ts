import type { Core } from '../core/index.ts'
import type { Platform } from '../core/ports/index.ts'
import type { Runtime } from '../runtime/index.ts'
import type { DiagnosticsProps } from '../ui/Diagnostics.tsx'

export type DiagnosticsDeps = {
  readonly core: Core
  readonly runtime: Pick<Runtime, 'getSaveInput'>
  readonly platform: Pick<Platform, 'clock'>
  readonly gameVersion: string
  readonly userAgent: string
  // Recent error messages, newest last (see `app/problems.ts`).
  readonly errors: () => readonly string[]
}

export const createDiagnostics = (_deps: DiagnosticsDeps) => ({ text: (): string => '' })

export type DiagnosticsControllerDeps = {
  readonly diagnostics: { text(): string }
  readonly copy: (text: string) => Promise<void>
  readonly redraw: () => void
}
export const createDiagnosticsController = (_deps: DiagnosticsControllerDeps) => ({
  props: (): DiagnosticsProps => {
    throw new Error('not implemented')
  },
})
