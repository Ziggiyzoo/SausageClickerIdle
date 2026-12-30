import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { ESLint } from 'eslint'
import { cruise } from 'dependency-cruiser'
import { afterAll, describe, expect, it } from 'vitest'

// Each case is a fixture that must break exactly the rule it names. A rule nobody has seen
// fire proves nothing, so a config change that silently disables one fails here.

type ImportCase = { from: string; to: string }

// Architecture 5.1, "Must not import" column.
const FORBIDDEN_IMPORTS: ImportCase[] = [
  { from: 'core', to: 'ui' },
  { from: 'core', to: 'platform' },
  { from: 'core', to: 'runtime' },
  { from: 'core', to: 'data' },
  { from: 'core', to: 'minigames' },
  { from: 'core', to: 'sim' },
  { from: 'core', to: 'debug' },
  { from: 'core', to: 'app' },
  { from: 'data', to: 'minigames' },
  { from: 'data', to: 'platform' },
  { from: 'data', to: 'sim' },
  { from: 'data', to: 'debug' },
  { from: 'data', to: 'app' },
  { from: 'data', to: 'core/rng' },
  { from: 'data', to: 'core' },
  { from: 'data', to: 'ui' },
  { from: 'data', to: 'runtime' },
  { from: 'runtime', to: 'ui' },
  { from: 'runtime', to: 'platform' },
  { from: 'minigames', to: 'ui' },
  { from: 'minigames', to: 'platform' },
  { from: 'sim', to: 'ui' },
  { from: 'sim', to: 'runtime' },
  { from: 'sim', to: 'debug' },
  { from: 'platform', to: 'ui' },
  { from: 'platform', to: 'runtime' },
  { from: 'ui', to: 'platform' },
]

// Imports the table allows must stay clean, or the rules are too broad to trust.
const ALLOWED_IMPORTS: ImportCase[] = [
  { from: 'data', to: 'core/config' },
  { from: 'runtime', to: 'core' },
  { from: 'ui', to: 'runtime' },
  { from: 'ui', to: 'core' },
  { from: 'sim', to: 'core' },
  { from: 'app', to: 'ui' },
  { from: 'app', to: 'platform' },
]

const BANNED_GLOBALS: [name: string, code: string][] = [
  ['document', 'export const x = document.title'],
  ['window', 'export const x = window.innerWidth'],
  ['localStorage', 'export const x = localStorage.length'],
  ['Date', 'export const x = Date.now()'],
  ['performance', 'export const x = performance.now()'],
  ['setTimeout', 'export const x = setTimeout(() => {}, 1)'],
  ['setInterval', 'export const x = setInterval(() => {}, 1)'],
  ['requestAnimationFrame', 'export const x = requestAnimationFrame(() => {})'],
  ['crypto', 'export const x = crypto.randomUUID()'],
  ['navigator', 'export const x = navigator.language'],
  ['fetch', 'export const x = fetch("/")'],
  ['sessionStorage', 'export const x = sessionStorage.length'],
  ['location', 'export const x = location.href'],
  ['indexedDB', 'export const x = indexedDB.name'],
  ['queueMicrotask', 'export const x = queueMicrotask(() => {})'],
  ['clearTimeout', 'export const x = clearTimeout(1)'],
  ['clearInterval', 'export const x = clearInterval(1)'],
  ['cancelAnimationFrame', 'export const x = cancelAnimationFrame(1)'],
  ['globalThis', 'export const x = globalThis.Date'],
  ['self', 'export const x = self.name'],
  ['Math.random', 'export const x = Math.random()'],
]

const BANNED_EVERYWHERE: [name: string, file: string, code: string][] = [
  ['innerHTML', 'src/ui/a.ts', 'export const f = (e: { innerHTML: string }) => { e.innerHTML = "x" }'],
  ['dangerouslySetInnerHTML', 'src/ui/a.tsx', 'export const A = () => <p dangerouslySetInnerHTML={{ __html: "x" }} />'],
  ['innerHTML', 'src/ui/a.ts', 'export const o = { innerHTML: "x" }'],
  ['outerHTML', 'src/ui/a.ts', 'export const f = (e: { outerHTML: string }) => e.outerHTML'],
  ['insertAdjacentHTML', 'src/ui/a.ts', 'export const f = (e: Element) => e.insertAdjacentHTML("beforeend", "x")'],
  ['dangerouslySetInnerHTML', 'src/ui/a.ts', 'export const o = { dangerouslySetInnerHTML: { __html: "x" } }'],
  ['<style>', 'src/debug/a.tsx', 'export const A = () => <style>{"p { color: red }"}</style>'],
  ['<style>', 'src/app/a.ts', 'export const f = () => document.createElement("style")'],
  [
    '<style>',
    'src/app/a.ts',
    'import { h } from "preact"\nexport const f = () => h("style", null, "p { color: red }")',
  ],
  [
    '<style>',
    'src/app/a.ts',
    'import { createElement } from "preact"\nexport const f = () => createElement("style", null)',
  ],
  ['<style>', 'src/app/a.ts', 'export const f = () => document.createElement("STYLE")'],
  ['<style>', 'src/app/a.ts', 'export const f = () => document.createElement(`style`)'],
  [
    '<style>',
    'src/app/a.ts',
    'export const f = () => document.createElementNS("http://www.w3.org/1999/xhtml", "style")',
  ],
  ['style attribute', 'src/app/a.ts', 'export const f = (el: Element) => el.setAttribute("style", "color: red")'],
  ['Object.assign', 'src/app/a.ts', 'export const f = (a: object, b: object) => Object.assign(a, b)'],
  ['Object.assign', 'src/core/a.ts', 'export const f = (b: object) => Object.assign({}, b)'],
  ['Object.assign', 'src/ui/a.ts', 'export const f = (a: object, b: object) => { Object["assign"](a, b) }'],
  [
    '__proto__',
    'src/app/a.ts',
    'export const f = (a: object, v: object) => { (a as { __proto__: object }).__proto__ = v }',
  ],
  ['__proto__', 'src/app/a.ts', 'export const o = { __proto__: { admin: true } }'],
  ['Object.assign', 'src/app/a.ts', 'export const f = (a: object, b: object) => globalThis.Object.assign(a, b)'],
  ['__proto__', 'src/app/a.ts', 'export const f = (a: Record<string, object>, v: object) => { a["__proto__"] = v }'],
  ['__proto__', 'src/app/a.ts', 'export const o = { "__proto__": { admin: true } }'],
  ['document.write', 'src/ui/a.ts', 'export const f = () => window.document.write("x")'],
  ['document.write', 'src/ui/a.ts', 'export const f = () => globalThis.document.write("x")'],
  ['document.write', 'src/ui/a.ts', 'export const f = () => document["write"]("x")'],
  ['document.write', 'src/ui/a.ts', 'export const f = () => window.document["writeln"]("x")'],
  ['setPrototypeOf', 'src/app/a.ts', 'export const f = (a: object, b: object) => Object.setPrototypeOf(a, b)'],
  ['document.write', 'src/ui/a.ts', 'export const f = () => document.write("x")'],
  ['document.write', 'src/ui/a.ts', 'export const f = () => document.writeln("x")'],
  ['Enums are not erasable', 'src/core/a.ts', 'export enum E { A }'],
  ['no-implied-eval', 'src/ui/a.ts', 'export const x = setTimeout("1", 1)'],
  ['eval', 'src/ui/a.ts', 'export const x = eval("1")'],
  ['new Function', 'src/core/a.ts', 'export const x = new Function("return 1")'],
]

const root = process.cwd()
const eslint = new ESLint({ cwd: root })

async function lint(filePath: string, code: string) {
  const [result] = await eslint.lintText(code, { filePath: join(root, filePath) })
  const messages = result?.messages ?? []
  expect(
    messages.map((m) => m.message).filter((m) => /ignored|Parsing error/.test(m)),
    `${filePath} was not linted`,
  ).toEqual([])
  return messages
}

const importLine = ({ from, to }: ImportCase) =>
  `import { x } from '../${to}/index.ts'\nexport const y = x\n// from ${from}\n`

describe('ESLint import rules', () => {
  it.each(FORBIDDEN_IMPORTS)('$from importing $to is reported', async (c) => {
    const messages = await lint(`src/${c.from}/a.ts`, importLine(c))
    expect(messages.map((m) => m.ruleId)).toContain('no-restricted-imports')
  })

  it.each(ALLOWED_IMPORTS)('$from importing $to is not reported', async (c) => {
    const messages = await lint(`src/${c.from}/a.ts`, importLine(c))
    expect(messages.filter((m) => m.ruleId === 'no-restricted-imports')).toEqual([])
  })
})

// Story 10.7 (spec-9-6 finding 14): a `*.testing.ts` helper names things a release build must not hold, such as a reward band, so
// only a test or another testing file may import one. A comment saying so was the whole guard before.
const SOURCE_DIRS = ['app', 'core', 'data', 'debug', 'minigames', 'platform', 'runtime', 'sim', 'ui']
const TESTING_IMPORT = "import { helper } from './helper.testing.ts'\nexport const x = helper\n"
const restrictedImport = (messages: Awaited<ReturnType<typeof lint>>) =>
  messages.filter((m) => m.ruleId === 'no-restricted-imports')

describe('ESLint testing-file import ban', () => {
  it.each(SOURCE_DIRS)('a source file in src/%s importing a *.testing.ts file is reported', async (dir) => {
    const hit = restrictedImport(await lint(`src/${dir}/a.ts`, TESTING_IMPORT))
    expect(hit.map((m) => m.message).join('\n')).toMatch(/testing/i)
  })

  it('a .tsx source file and a bare specifier without the extension are reported too', async () => {
    expect(restrictedImport(await lint('src/ui/a.tsx', TESTING_IMPORT))).not.toEqual([])
    expect(
      restrictedImport(
        await lint('src/ui/a.ts', "import { helper } from './helper.testing'\nexport const x = helper\n"),
      ),
    ).not.toEqual([])
  })

  it('a type import and a re-export of one are reported too', async () => {
    const forms = [
      "import type { Helper } from './helper.testing.ts'\nexport type X = Helper\n",
      "export { helper } from './helper.testing.ts'\n",
      "export * from './helper.testing.ts'\n",
    ]
    for (const form of forms) expect(restrictedImport(await lint('src/ui/a.ts', form)), form).not.toEqual([])
  })

  it('src/core/big has its own import rules, so it is checked on its own', async () => {
    expect(restrictedImport(await lint('src/core/big/a.ts', TESTING_IMPORT))).not.toEqual([])
    expect(restrictedImport(await lint('src/core/big/a.test.ts', TESTING_IMPORT))).toEqual([])
  })

  // The selector sits in the block every `src` file shares, so a test file's `import()` of one is reported too: a test
  // imports it statically, as every one does today.
  it.each(['src/app/a.ts', 'src/ui/a.tsx', 'src/ui/a.test.ts'])(
    'a dynamic import of one in %s is reported, because ESLint does not read it as an import',
    async (file) => {
      const messages = await lint(file, "export const load = () => import('../minigames/fixture.testing.ts')\n")
      expect(messages.filter((m) => m.ruleId === 'no-restricted-syntax' && /testing/.test(m.message))).not.toEqual([])
    },
  )

  // Forms of the same call a path-only match missed: no extension, a static template literal, and a query or hash suffix.
  it.each([
    "import('./fixture.testing')",
    'import(`./fixture.testing.ts`)',
    'import(`./fixture.testing`)',
    "import('./fixture.testing.ts?raw')",
    "import('./fixture.testing#x')",
  ])('the dynamic import form %s is reported', async (call) => {
    const messages = await lint('src/ui/a.ts', `export const load = () => ${call}\n`)
    expect(messages.filter((m) => m.ruleId === 'no-restricted-syntax' && /testing/.test(m.message))).not.toEqual([])
  })

  it.each(["import('./testing-notes.ts')", 'import(`./testing-notes.ts`)', "import('./fixture.testing.json')"])(
    'the dynamic import %s of an ordinary file is allowed',
    async (call) => {
      const messages = await lint('src/ui/a.ts', `export const load = () => ${call}\n`)
      expect(messages.filter((m) => m.ruleId === 'no-restricted-syntax' && /testing/.test(m.message))).toEqual([])
    },
  )

  it.each(['src/ui/a.test.ts', 'src/ui/a.test.tsx', 'src/core/a.test.ts', 'src/ui/a.testing.ts', 'tests/a.ts'])(
    '%s may import one',
    async (file) => {
      expect(restrictedImport(await lint(file, TESTING_IMPORT))).toEqual([])
    },
  )

  it('an ordinary import from a source file is still allowed', async () => {
    expect(
      restrictedImport(await lint('src/ui/a.ts', "import { x } from './testing-notes.ts'\nexport const y = x\n")),
    ).toEqual([])
  })
})

// Architecture 4.2: the libraries are reachable only from src/core/big.
const BIG_LIBRARIES = ['break_infinity.js', 'break_eternity.js']
const OUTSIDE_CORE_BIG = [
  'src/core/a.ts',
  'src/core/save/a.ts',
  'src/data/a.ts',
  'src/runtime/a.ts',
  'src/minigames/a.ts',
  'src/sim/a.ts',
  'src/ui/a.tsx',
  'src/app/a.ts',
  'src/debug/a.ts',
  'tests/a.ts',
  'scripts/a.mjs',
  'vite.config.ts',
]

describe('ESLint big-number library ban', () => {
  const cases = BIG_LIBRARIES.flatMap((lib) => OUTSIDE_CORE_BIG.map((file) => [lib, file] as const))
  it.each(cases)('importing %s from %s is reported', async (lib, file) => {
    const messages = await lint(file, `import Decimal from '${lib}'\nexport const x = Decimal\n`)
    const hit = messages.find((m) => m.ruleId === 'no-restricted-imports')
    expect(hit?.message).toContain('core/big')
  })

  it('a subpath import is reported too', async () => {
    const messages = await lint(
      'src/runtime/a.ts',
      "import x from 'break_infinity.js/dist/index.js'\nexport const y = x\n",
    )
    expect(messages.map((m) => m.ruleId)).toContain('no-restricted-imports')
  })

  it.each(BIG_LIBRARIES)('importing %s inside core/big is allowed', async (lib) => {
    const messages = await lint('src/core/big/a.ts', `import Decimal from '${lib}'\nexport const x = Decimal\n`)
    expect(messages.filter((m) => m.ruleId === 'no-restricted-imports')).toEqual([])
  })

  it.each(['src/runtime/a.ts', 'src/core/save/a.ts', 'src/ui/a.tsx'])(
    'a deep import of core/big internals from %s is reported',
    async (file) => {
      const messages = await lint(file, "import { fromParts } from '../big/big.ts'\nexport const x = fromParts\n")
      expect(messages.find((m) => m.ruleId === 'no-restricted-imports')?.message).toContain('index.ts')
    },
  )

  it('importing core/big/index.ts is allowed', async () => {
    const messages = await lint('src/core/save/a.ts', "import { add } from '../big/index.ts'\nexport const x = add\n")
    expect(messages.filter((m) => m.ruleId === 'no-restricted-imports')).toEqual([])
  })

  it('core/big still obeys the core import rules', async () => {
    const messages = await lint('src/core/big/a.ts', "import { x } from '../../ui/index.ts'\nexport const y = x\n")
    expect(messages.map((m) => m.ruleId)).toContain('no-restricted-imports')
  })
})

describe('ESLint banned globals in core', () => {
  it.each(BANNED_GLOBALS)('%s is reported', async (name, code) => {
    const messages = await lint('src/core/a.ts', code)
    const hit = messages.find((m) => m.ruleId === 'no-restricted-globals' || m.ruleId === 'no-restricted-properties')
    expect(hit?.message).toContain(name.split('.').at(-1))
  })

  it('the same globals are allowed outside core', async () => {
    const messages = await lint('src/runtime/a.ts', 'export const x = Date.now() + performance.now()')
    expect(messages).toEqual([])
  })
})

describe('ESLint banned APIs anywhere in src', () => {
  it.each(BANNED_EVERYWHERE)('%s is reported', async (name, file, code) => {
    const messages = await lint(file, code)
    const hit = messages.find((m) =>
      ['no-restricted-syntax', 'no-eval', 'no-new-func', 'no-implied-eval'].includes(m.ruleId ?? ''),
    )
    expect(hit, JSON.stringify(messages)).toBeDefined()
    expect(`${hit?.ruleId} ${hit?.message}`).toContain(
      name === 'new Function' ? 'no-new-func' : name === 'eval' ? 'no-eval' : name,
    )
  })
})

describe('dependency-cruiser import rules', () => {
  const require = createRequire(import.meta.url)
  const ruleSet = require(join(root, '.dependency-cruiser.cjs'))
  const dirs: string[] = []
  afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })))

  async function cruiseCase(c: ImportCase) {
    const dir = mkdtempSync(join(tmpdir(), 'depcruise-'))
    dirs.push(dir)
    for (const [file, body] of [
      [`src/${c.from}/a.ts`, importLine(c)],
      [`src/${c.to}/index.ts`, 'export const x = 1\n'],
    ] as const) {
      mkdirSync(dirname(join(dir, file)), { recursive: true })
      writeFileSync(join(dir, file), body)
    }
    const { output } = await cruise(['src'], {
      baseDir: dir,
      ruleSet,
      validate: true,
      exclude: { path: 'node_modules' },
    })
    if (typeof output === 'string') throw new Error('expected object output')
    return output.summary.violations.map((v) => ({ rule: v.rule.name, from: v.from, to: v.to }))
  }

  it.each(FORBIDDEN_IMPORTS)('$from importing $to is reported', async (c) => {
    const violations = await cruiseCase(c)
    // The edge itself must be the one reported, by a rule written for the source module.
    const hit = violations.find((v) => v.from === `src/${c.from}/a.ts` && v.to === `src/${c.to}/index.ts`)
    expect(hit, JSON.stringify(violations)).toBeDefined()
    expect(hit?.rule.startsWith(c.from)).toBe(true)
  })

  describe('big-number libraries', () => {
    async function cruiseLibrary(lib: string, file: string) {
      const dir = mkdtempSync(join(tmpdir(), 'depcruise-'))
      dirs.push(dir)
      for (const [name, body] of [
        [file, `import x from '${lib}'\nexport const y = x\n`],
        [`node_modules/${lib}/package.json`, `{"name":"${lib}","main":"index.js"}`],
        [`node_modules/${lib}/index.js`, 'module.exports = {}\n'],
      ] as const) {
        mkdirSync(dirname(join(dir, name)), { recursive: true })
        writeFileSync(join(dir, name), body)
      }
      const { output } = await cruise(['src'], { baseDir: dir, ruleSet, validate: true })
      if (typeof output === 'string') throw new Error('expected object output')
      return output.summary.violations.map((v) => v.rule.name)
    }

    it.each(
      BIG_LIBRARIES.flatMap((lib) =>
        OUTSIDE_CORE_BIG.filter((f) => f.startsWith('src/')).map((f) => [lib, f] as const),
      ),
    )('importing %s from %s is reported', async (lib, file) => {
      expect(await cruiseLibrary(lib, file)).toContain('big-libraries-only-in-core-big')
    })

    it.each(BIG_LIBRARIES)('importing %s inside core/big is allowed', async (lib) => {
      expect(await cruiseLibrary(lib, 'src/core/big/a.ts')).toEqual([])
    })
  })

  it('an import cycle is reported', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'depcruise-'))
    dirs.push(dir)
    mkdirSync(join(dir, 'src/ui'), { recursive: true })
    writeFileSync(join(dir, 'src/ui/a.ts'), "import './b.ts'\n")
    writeFileSync(join(dir, 'src/ui/b.ts'), "import './a.ts'\n")
    const { output } = await cruise(['src'], { baseDir: dir, ruleSet, validate: true })
    if (typeof output === 'string') throw new Error('expected object output')
    expect(output.summary.violations.map((v) => v.rule.name)).toContain('no-circular')
  })

  it.each(ALLOWED_IMPORTS)('$from importing $to is not reported', async (c) => {
    expect(await cruiseCase(c)).toEqual([])
  })
})
