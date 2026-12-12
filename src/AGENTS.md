# AGENTS.md (src/)

Rules for TypeScript under `src/`. They add to the root `AGENTS.md`; they do not replace it.
Architecture: `_bmad-output/planning-artifacts/game-architecture.md`.

## Run TypeScript directly on Node

The balance harness (`src/sim/cli.ts`) and other scripts run as `node file.ts` with Node's
type stripping: no build step, no `tsx`. Node only deletes types, so it cannot transform
TypeScript-only syntax. Breaking these rules passes the Vite build and fails the harness.

- **Relative imports end in `.ts`:** `import { step } from './step.ts'`.
  `./step` fails at runtime with `ERR_MODULE_NOT_FOUND`.
- **Use type-only imports for types:** `import type { GameState } from './state.ts'`.
- **No enums, namespaces or constructor parameter properties** (`constructor(private x)`).
  Use a `const` object with `as const`, a union of string literals, or a plain field.
- **No path aliases, `.tsx` or decorators** in any module the harness, `core/`, `data/`,
  `minigames/` or `sim/` imports. Only `ui/` may use `.tsx`.
- `tsconfig.json` sets `erasableSyntaxOnly`, `allowImportingTsExtensions`, `verbatimModuleSyntax`
  and `strict`, so `tsc --noEmit` (part of `make lint`) rejects these mistakes.
  Do not turn those options off.

If a rule gets in the way, tell the owner. The fallback is a pinned `tsx` dev dependency
(architecture §13.1); do not add it on your own.

## Module boundaries

`core/` imports nothing from `ui/`, `platform/`, `runtime/` or the DOM, and uses no `Date`,
`Math.random`, timers or `window`. Import rules are in architecture §5.1 and enforced by lint.
All currency is `Big` from `core/big`; never import `break_infinity.js` anywhere else.
