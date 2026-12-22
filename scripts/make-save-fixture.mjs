// Writes tests/fixtures/saves/v<SCHEMA_VERSION>.json from a real run of the core over the shipped config
// (src/sim/save-fixture.ts). `npm run fixture:save`. It refuses to replace a file: the fixture of a released schema
// version is frozen, and a new version adds its own. `--overwrite` is for a version that has not shipped.
import { existsSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import * as prettier from 'prettier'
import { SCHEMA_VERSION } from '../src/core/index.ts'
import { buildSaveFixture } from '../src/sim/save-fixture.ts'

const path = fileURLToPath(new URL(`../tests/fixtures/saves/v${SCHEMA_VERSION}.json`, import.meta.url))
if (existsSync(path) && !process.argv.includes('--overwrite')) {
  console.error(
    `${path} exists. Fixtures of released versions are frozen; pass --overwrite only for one that has not shipped.`,
  )
  process.exit(1)
}
const json = JSON.stringify(JSON.parse(buildSaveFixture()), null, 2)
const options = (await prettier.resolveConfig(path)) ?? {}
writeFileSync(path, await prettier.format(json, { ...options, parser: 'json' }))
console.log(`wrote ${path}`)
