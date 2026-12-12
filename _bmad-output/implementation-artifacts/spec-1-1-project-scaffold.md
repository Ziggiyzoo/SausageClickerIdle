---
title: 'Story 1.1: Project scaffold and quality gates'
type: 'chore'
created: '2026-12-12'
status: 'draft'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-1-context.md'
  - '{project-root}/src/AGENTS.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** There is no project, so `make lint` and `make integration` cannot run real checks and CI can never go green. PR #6 added Vitest, Playwright and a `sim` stub but cannot merge for the same reason.

**Approach:** Scaffold TypeScript (strict), Vite and Preact with real gates: `tsc`, ESLint, dependency-cruiser, Prettier, Vitest. Fold PR #6 in (owner decision). `migrate` and `seed` become documented no-ops. `integration` builds, smoke-tests and runs Playwright.

## Boundaries & Constraints

**Always:** Follow `src/AGENTS.md` (`.ts` imports, type-only imports, no enums, `erasableSyntaxOnly`). Pin dependencies exactly and commit the lockfile. Each lint rule has a fixture proving it fires. UK English prose, American English in code. Every acceptance criterion is a test, seen failing first.

**Never:** Put the `sim` stub in `make integration` (it exits 3 until Story 3.1 and rejoins there). Edit `.github/workflows/`. Add the big-number library, valibot, bundle-size or release-bundle checks (Stories 1.2, 1.3, 3.3, 10.7). Edit `docs/standards/testing.md` (owner applies the exception). Skip, weaken or stub a check.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Clean install | `npm ci`, `make lint unit` | Real checks run, exit 0 | Any failure exits non-zero |
| Core imports UI | `src/core` file imports `src/ui` | `make lint` fails naming the rule | n/a |
| Banned global in core | `document`, `Date`, `setTimeout`, `Math.random` | `make lint` fails naming the rule | n/a |
| Banned API anywhere in `src/` | `innerHTML`, `dangerouslySetInnerHTML`, `eval`, `new Function` | `make lint` fails | n/a |
| No database | `make migrate seed` | Print "no database in this product", exit 0 | n/a |
| Build or smoke fails | Missing entry script or non-200 | `make integration` exits non-zero | n/a |
| Placeholder shell | Production build loaded | Renders from `app/main.ts`, no console errors | n/a |

</frozen-after-approval>

## Code Map

- `package.json`, `tsconfig.json`, `vitest.config.ts`, `playwright.config.ts`, `src/sim/cli.ts`, `tests/e2e/viewports.spec.ts`, `Makefile` -- from PR #6; keep, extend
- `AGENTS.md` -- Project commands table: replace `TODO` install and build rows
- `src/AGENTS.md` -- the TypeScript rules the tsconfig and lint must enforce
- `docs/proposed-ci/testing-standard-exception.md` -- wording for the owner; update only if the recipes differ from it
- `scripts/toolchain-check.sh` -- must pass; `engines.node` stays `>=26 <27`

## Tasks & Acceptance

**Execution:**
- [ ] `package.json` -- add vite, preact, `@preact/preset-vite`, eslint, `typescript-eslint`, `@eslint/js`, `globals`, dependency-cruiser, prettier; pin `typescript` to 6.0.3 (`typescript-eslint` supports below 6.1; PR #6 used 7.0.2); add `dev`, `build`, `lint`, `format:check` scripts -- gates
- [ ] `vite.config.ts`, `index.html`, `tsconfig.json` -- Vite with the Preact preset; `jsx` for `ui/` only; `tsconfig` keeps the four AGENTS options -- build and type check
- [ ] `src/app/main.ts`, `src/ui/App.tsx` -- placeholder shell mounted from `app/main.ts` -- AC shell
- [ ] `src/{core,data,runtime,minigames,platform,debug}/` -- one `index.ts` per module so the import rules have targets -- architecture 5
- [ ] `eslint.config.js` -- `no-restricted-imports` per directory (architecture 5.1), `no-restricted-globals` and `no-restricted-properties` for `core`, bans on `innerHTML`, `dangerouslySetInnerHTML`, `eval`, `new Function` -- AR2, AR17
- [ ] `.dependency-cruiser.cjs` -- the same import rules as a second check -- AR2
- [ ] `.prettierrc.json`, `.prettierignore` -- format check -- gate
- [ ] `tests/lint/rules.test.ts` and `tests/lint/fixtures/` -- one fixture per rule, linted through the ESLint API and dependency-cruiser; assert each is reported -- AC lint
- [ ] `scripts/smoke.mjs` -- serve `dist/`, assert `index.html` and its entry script return 200 -- AC integration
- [ ] `tests/e2e/shell.spec.ts` -- placeholder renders at both viewports, no console errors -- AC shell
- [ ] `Makefile` -- `lint` runs tsc, ESLint, dependency-cruiser, Prettier check; `unit` runs Vitest; `migrate` and `seed` print "no database in this product", exit 0; `integration` runs build, smoke, then Playwright, reporting every failure -- AC make
- [ ] `AGENTS.md` -- real install (`npm ci`) and build (`npm run build`) commands -- AC docs
- [ ] `.gitignore` -- add `dist/` -- hygiene

**Acceptance Criteria:**
- Given a clean checkout, when `npm ci` then `make lint unit`, then both run the real checks and exit 0.
- Given a fixture breaking each rule, when linted, then it fails and names that rule.
- Given `make migrate seed`, then both exit 0 and print "no database in this product".
- Given `make integration`, then it builds, smoke-tests and runs Playwright, and fails if any of them fails.
- Given the PR, then it lists new dependencies, the `break_infinity.js` inactivity note, and that `typescript` was pinned to 6.0.3.

## Implementation Notes

## Spec Change Log

## Review Triage Log

## Design Notes

TypeScript is pinned to 6.0.3 because `typescript-eslint` 8.75 declares `typescript <6.1.0`. Revisit when it supports 7. Prettier is chosen over Biome for one formatter with a stable plugin ecosystem. The `break_infinity.js` note is for the PR text only: the library is added in Story 1.2.

## Verification

**Commands:**
- `npm ci && make lint unit` -- expected: exit 0
- `make migrate seed` -- expected: exit 0, prints the no-database line
- `make integration` -- expected: exit 0, smoke and 4 Playwright tests pass
- `scripts/toolchain-check.sh` -- expected: ok
