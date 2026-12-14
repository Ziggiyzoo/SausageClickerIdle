import * as v from 'valibot'
import { ConfigError } from './error.ts'
import { ConfigSchema, type GameConfig } from './schema.ts'

export const validateConfig = (input: unknown): GameConfig => {
  const result = v.safeParse(ConfigSchema, input)
  if (result.success) return result.output
  const issue = result.issues[0]!
  const path = (v.getDotPath(issue) ?? '').replace(/^\./, '')
  throw new ConfigError(path, issue.message)
}
