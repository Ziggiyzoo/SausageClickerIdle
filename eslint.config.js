import js from '@eslint/js'
import globals from 'globals'
import tseslint from 'typescript-eslint'

// Architecture 5.1. dependency-cruiser enforces the same table from its own rules file, so
// one tool's blind spot is not the only guard.
const forbid = (...dirs) => ({
  patterns: [
    {
      group: dirs.flatMap((d) => [`**/${d}`, `**/${d}/**`]),
      message: `Import rule (architecture 5.1): this module must not import ${dirs.join(', ')}.`,
    },
  ],
})

const everythingBut = (...keep) =>
  ['app', 'core', 'data', 'debug', 'minigames', 'platform', 'runtime', 'sim', 'ui'].filter((d) => !keep.includes(d))

// AR3: only src/core/big imports the big-number libraries, so a swap is a one-folder change.
const bigLibs = ['break_infinity.js', 'break_eternity.js']
const withBigLibs = (rule) => ({
  paths: [
    ...(rule.paths ?? []),
    ...bigLibs.map((name) => ({ name, message: `Import Big from core/big, never ${name} (architecture 4.2).` })),
  ],
  patterns: [
    ...(rule.patterns ?? []),
    // The facade's public surface is core/big/index.ts; big.ts exposes the representation.
    { group: ['**/big/*', '!**/big/index.ts'], message: 'Import from core/big/index.ts only (architecture 4.2).' },
    ...bigLibs.map((name) => ({ group: [`${name}/**`], message: 'Import Big from core/big (architecture 4.2).' })),
  ],
})

// Story 10.7: a `*.testing.ts` helper holds things a release build must not (a reward band named by a test, a fixture game), so
// only a test or another testing file may import one. `no-restricted-imports` does not read `import()`, which is how the debug
// build loads its test game, so the same ban is a selector below, and the one legitimate caller carries a reasoned disable. Not seen:
// an `import()` whose path is built at run time, `import.meta.glob`, a bare `require()`, and a helper not named `*.testing.ts`.
const TESTING_FILES = ['**/*.testing', '**/*.testing.ts']
const TESTING_MESSAGE =
  'A *.testing.ts helper is for tests only: import it from a *.test.ts or *.testing.ts file, so it cannot reach a release build.'
const noTestingImports = (rule) => ({
  ...rule,
  patterns: [...(rule.patterns ?? []), { group: TESTING_FILES, message: TESTING_MESSAGE }],
})
const testFiles = ['**/*.test.{ts,tsx}', '**/*.testing.ts']

const importRules = {
  app: { patterns: [] },
  debug: { patterns: [] },
  core: forbid(...everythingBut('core')),
  data: {
    patterns: [
      forbid(...everythingBut('data', 'core')).patterns[0],
      { regex: '/core(/(?!config(/|$))|$)', message: 'data may import core/config types only.' },
    ],
  },
  runtime: forbid('ui', 'platform'),
  minigames: forbid('ui', 'platform'),
  sim: forbid('ui', 'runtime', 'debug'),
  platform: forbid('ui', 'runtime'),
  ui: forbid('platform'),
}

const coreGlobals = [
  'window',
  'globalThis',
  'crypto',
  'navigator',
  'fetch',
  'sessionStorage',
  'location',
  'indexedDB',
  'queueMicrotask',
  'self',
  'document',
  'localStorage',
  'Date',
  'performance',
  'setTimeout',
  'setInterval',
  'clearTimeout',
  'clearInterval',
  'requestAnimationFrame',
  'cancelAnimationFrame',
]

export default tseslint.config(
  {
    ignores: [
      'dist/',
      'dist-e2e/',
      'dist-perf/',
      'node_modules/',
      'reports/',
      'playwright-report/',
      'test-results/',
      '_bmad/',
      '.claude/',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.es2023 } },
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-namespace': 'error',
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      'no-restricted-syntax': [
        'error',
        {
          selector: "MemberExpression[property.name='innerHTML']",
          message: 'innerHTML is banned (ASVS V1): render through Preact.',
        },
        {
          selector: "Property[key.name='innerHTML']",
          message: 'innerHTML is banned (ASVS V1): render through Preact.',
        },
        {
          selector: 'MemberExpression[property.name=/^(outerHTML|insertAdjacentHTML)$/]',
          message: 'outerHTML and insertAdjacentHTML are banned (ASVS V1): render through Preact.',
        },
        {
          selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
          message: 'dangerouslySetInnerHTML is banned (ASVS V1).',
        },
        {
          selector: "Property[key.name='dangerouslySetInnerHTML']",
          message: 'dangerouslySetInnerHTML is banned (ASVS V1).',
        },
        // The CSP in public/_headers has no 'unsafe-inline', so the browser blocks a <style> element and a style attribute
        // written as text in the hosted game. tests/e2e/csp.spec.ts sees a violation only in the flows it drives; these
        // catch the literal forms elsewhere at lint time. A tag name computed at run time still gets through.
        {
          selector: "JSXOpeningElement[name.name='style']",
          message: '<style> elements are blocked by the CSP (ASVS 3.4.3): use a .css file or a style object.',
        },
        {
          selector:
            ':matches(CallExpression[callee.property.name=/^(createElement|createElementNS)$/], CallExpression[callee.name=/^(h|createElement)$/]):matches([arguments.0.value=/^style$/i], [arguments.0.quasis.0.value.raw=/^style$/i], [arguments.1.value=/^style$/i])',
          message: '<style> elements are blocked by the CSP (ASVS 3.4.3): use a .css file or a style object.',
        },
        {
          selector:
            'CallExpression[callee.property.name=/^(setAttribute|setAttributeNS)$/]:matches([arguments.0.value=/^style$/i], [arguments.1.value=/^style$/i])',
          message:
            'A style attribute set as text is blocked by the CSP (ASVS 3.4.3): set el.style properties or use a style object.',
        },
        // Imported data is untrusted (ASVS 1.5.2, 2.2.1, 5.2.1): it is never merged into a live object, never given a
        // prototype, and never written into the page as markup. Build a new object field by field from checked values.
        {
          selector: "CallExpression[callee.object.name='Object'][callee.property.name='assign']",
          message:
            'Object.assign is banned (ASVS 1.5.2): copy checked fields into a new object, never merge parsed data.',
        },
        {
          selector: "CallExpression[callee.object.property.name='Object'][callee.property.name='assign']",
          message:
            'Object.assign is banned (ASVS 1.5.2): copy checked fields into a new object, never merge parsed data.',
        },
        {
          selector: "CallExpression[callee.property.name='setPrototypeOf']",
          message: 'setPrototypeOf is banned (ASVS 1.5.2): a parsed save never chooses a prototype.',
        },
        {
          selector: "CallExpression[callee.object.name='Object'][callee.property.value='assign']",
          message:
            'Object.assign is banned (ASVS 1.5.2): copy checked fields into a new object, never merge parsed data.',
        },
        {
          selector:
            "MemberExpression[property.name='__proto__'], MemberExpression[property.value='__proto__'], Property[key.name='__proto__'], Property[key.value='__proto__']",
          message: '__proto__ is banned (ASVS 1.5.2): it is how a parsed save would pollute a prototype.',
        },
        // Not caught: `const { assign } = Object` and `reduce(Object.assign)`, which name no call on `Object`. Spreading parsed
        // data into a new object is safe (it defines properties, never invokes a setter) and is not banned.
        {
          selector:
            "CallExpression[callee.object.name='document'][callee.property.name=/^(write|writeln)$/], CallExpression[callee.object.property.name='document'][callee.property.name=/^(write|writeln)$/], CallExpression[callee.object.name='document'][callee.property.value=/^(write|writeln)$/], CallExpression[callee.object.property.name='document'][callee.property.value=/^(write|writeln)$/]",
          message: 'document.write is banned (ASVS V1): render through Preact.',
        },
        {
          selector:
            "ImportExpression[source.value=/\\.testing(\\.ts)?([?#].*)?$/], ImportExpression[source.type='TemplateLiteral'][source.quasis.0.value.raw=/\\.testing(\\.ts)?([?#].*)?$/]",
          message: TESTING_MESSAGE,
        },
        { selector: 'TSEnumDeclaration', message: 'Enums are not erasable: use a const object (src/AGENTS.md).' },
        // fast-check 5's runners always return a promise, so an un-awaited one lets a failing property pass its test. Typed
        // linting (no-floating-promises) is not configured; this catches the bare-statement form, not one stored in a variable.
        {
          selector:
            "ExpressionStatement > CallExpression[callee.object.name='fc'][callee.property.name=/^(assert|sample|statistics)$/]",
          message:
            'Await fc.assert, fc.sample and fc.statistics: fast-check 5 returns a promise, so a floating one cannot fail the test.',
        },
      ],
    },
  },
  // Every other file, including scripts, root configs and tests. Later per-module entries
  // replace this one for src/, each carrying the same ban through withBigLibs.
  {
    files: ['**/*.{ts,tsx,js,mjs,cjs}'],
    ignores: ['src/core/big/**'],
    rules: { 'no-restricted-imports': ['error', withBigLibs({})] },
  },
  ...Object.entries(importRules).map(([dir, rule]) => ({
    files: [`src/${dir}/**/*.{ts,tsx}`],
    rules: { 'no-restricted-imports': ['error', withBigLibs(rule)] },
  })),
  // Later entries win: core/big keeps core's own import rules but may import the libraries.
  {
    files: ['src/core/big/**/*.{ts,tsx}'],
    rules: { 'no-restricted-imports': ['error', importRules.core] },
  },
  // A later entry replaces an earlier one's `no-restricted-imports` rather than merging, so these repeat every pattern above.
  ...Object.entries(importRules).map(([dir, rule]) => ({
    files: [`src/${dir}/**/*.{ts,tsx}`],
    ignores: [...testFiles, ...(dir === 'core' ? ['src/core/big/**'] : [])],
    rules: { 'no-restricted-imports': ['error', noTestingImports(withBigLibs(rule))] },
  })),
  {
    files: ['src/core/big/**/*.{ts,tsx}'],
    ignores: testFiles,
    rules: { 'no-restricted-imports': ['error', noTestingImports(importRules.core)] },
  },
  {
    files: ['src/core/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-globals': [
        'error',
        ...coreGlobals.map((name) => ({
          name,
          message: `core is pure: ${name} is banned (architecture 5.1). Use a port.`,
        })),
      ],
      'no-restricted-properties': [
        'error',
        {
          object: 'Math',
          property: 'random',
          message: 'Math.random is banned: draw from a seeded stream (architecture 6).',
        },
      ],
    },
  },
  // AC1 (Story 9.3): a game reads no DOM event, wall clock or random source. The test game is a testing file and is scanned by
  // host.test.ts instead.
  {
    files: ['src/minigames/**/*.ts'],
    ignores: ['src/minigames/**/*.test.ts', 'src/minigames/**/*.testing.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        ...coreGlobals.map((name) => ({
          name,
          message: `a mini-game is pure: ${name} is banned (architecture 11). Time and input arrive through step.`,
        })),
      ],
      'no-restricted-properties': [
        'error',
        {
          object: 'Math',
          property: 'random',
          message: 'Math.random is banned: a game draws from its seed (architecture 11).',
        },
      ],
    },
  },
  {
    files: [
      'src/ui/**/*.{ts,tsx}',
      'src/app/**/*.ts',
      'src/platform/**/*.ts',
      'src/runtime/**/*.ts',
      'src/debug/**/*.ts',
      'src/sim/**/*.ts',
      'tests/**/*.ts',
      '*.config.{js,ts}',
      '*.cjs',
      'scripts/**/*.mjs',
    ],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
  },
)
