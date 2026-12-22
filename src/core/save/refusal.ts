import type * as v from 'valibot'

// A refused save is described in fixed words. The schema library's own text carries what it received, and a key or a value
// in a pasted save is the sender's, so none of it is repeated to the player (ASVS 1.5.2; WCAG 3.3.1 says what is wrong).
const SAFE_KEY = /^\w{1,32}$/

export const where = (keys: readonly string[]): string => {
  const shown = keys.map((key) => (SAFE_KEY.test(key) ? key : '(a field with an odd name)'))
  return shown.length === 0 ? 'the save' : shown.join('.')
}

const what = (issue: v.BaseIssue<unknown>): string => {
  if (issue.input === undefined) return 'is missing'
  if (issue.kind === 'schema')
    return issue.type === 'strict_object' ? 'is not a field this game uses' : 'is the wrong kind of value'
  return 'is outside what this game allows'
}

export const describeIssue = (issue: v.BaseIssue<unknown>, prefix: readonly string[] = []): string => {
  const keys = [...prefix, ...(issue.path ?? []).map((p) => String(p.key))]
  return `${where(keys)} ${what(issue)}`
}
