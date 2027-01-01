import * as v from 'valibot'
import { v3PayloadSchema } from './v3.schema.ts'

export const v4PayloadSchema = v.strictObject({
  ...v3PayloadSchema.entries,
  familyCounts: v.custom<Record<string, unknown>>(
    (value) => typeof value === 'object' && value !== null && !Array.isArray(value),
    'family counts must be an object',
  ),
})
