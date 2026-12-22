import { readFileSync } from 'node:fs'
import * as v from 'valibot'
import { migration } from '../../../../src/core/save/migrations/index.ts'
import type { MigrationChain } from '../../../../src/core/save/migrations/index.ts'

// A made-up chain, v0 to v1 to v2, for the machinery tests of Story 7.3 until a second real schema version exists
// (H-2). It is not the game's payload: the cash text only gives the steps something to carry.
//   v0: { cash }
//   v1: { cash, label }          v0 -> v1 sets `label` to 'plain' (a default set in the migration)
//   v2: { cash, labels: [...] }  v1 -> v2 turns `label` into the list `labels`
const v0Schema = v.strictObject({ cash: v.string() })
const v1Schema = v.strictObject({ cash: v.string(), label: v.string() })

export const syntheticChain = (): MigrationChain => ({
  current: 2,
  steps: {
    0: migration(v0Schema, (old) => ({ ...old, label: 'plain' })),
    1: migration(v1Schema, ({ label, ...rest }) => ({ ...rest, labels: [label] })),
  },
})

export const readSynthetic = (version: 0 | 1 | 2): unknown =>
  JSON.parse(readFileSync(new URL(`./v${version}.json`, import.meta.url), 'utf8')) as unknown

// One step on top of the game's real version 1, so a real core can load a real save through a migration while the
// game still has a single schema version. What the step returns must pass the current reader (which refuses a payload
// with a field added), so it changes a value the reader accepts, where a test can see it.
export const CLICKS_ADDED = 1000
export const bumpChain = (
  up: (old: Record<string, unknown>) => unknown = (old) => ({ ...old, clicks: (old.clicks as number) + CLICKS_ADDED }),
  current = 2,
): MigrationChain => ({ current, steps: { 1: migration(v.record(v.string(), v.unknown()), up) } })
