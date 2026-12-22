import type { ProblemsProps } from '../ui/Problems.tsx'

export const MAX_LOGGED_ERRORS = 10
export const MAX_ERROR_CHARS = 300

export const createProblems = (_deps: { readonly redraw: () => void }) => ({
  record: (_error: unknown): void => {},
  saveResult: (_stored: boolean): void => {},
  errors: (): readonly string[] => [],
  props: (): ProblemsProps => {
    throw new Error('not implemented')
  },
})
