# Epic 1 Context: Core engine

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

The owner can run a deterministic, headless game core and a bare shell on a clean checkout, with every lint, type and test gate working. Epic 1 is not player-facing: it builds the foundation every later story is checked against, and it adds no features beyond the core and its gates.

## Stories

- Story 1.1: Project scaffold and quality gates
- Story 1.2: Big-number facade and codec
- Story 1.3: Config schema, data modules and validation
- Story 1.4: Seeded RNG with named streams
- Story 1.5: Game state and exact stepping
- Story 1.6: Platform ports and adapters
- Story 1.7: Runtime loop and store

## Requirements & Constraints

- The core is plain data advanced by pure transitions `(state, dt, rng) -> state`, shared by UI, tests and the balance harness.
- Any `dt` must step exactly, so one function serves the live loop, background timers, offline and the harness.
- All randomness is seeded and serialisable; `Math.random` is banned under `src/`.
- All tunables live in `src/data/`, never hard-coded.
- No backend, accounts, telemetry or network calls after load; avoid APIs that break in a Capacitor WebView.
- CI must never pass without running tests: unconfigured `make` targets fail on purpose. The owner approved a documented exception: `migrate` and `seed` are no-ops printing "no database in this product" because the product has no database.
- Prose in UK English; identifiers and comments in American English. Comments record decisions and traps only.

## Technical Decisions

- Stack: TypeScript strict, Vite, Preact 11; no game engine; valibot for config and save validation.
- Module layout `core, data, runtime, minigames, sim, platform, ui, debug, app`, with import rules enforced twice, by ESLint `no-restricted-imports` and by dependency-cruiser. `core` also bans `window`, `document`, `localStorage`, `Date`, `performance`, timers, `requestAnimationFrame` and `Math.random`.
- `innerHTML`, `dangerouslySetInnerHTML`, `eval` and `new Function` are lint failures.
- Node 26 runs `.ts` directly through type stripping, so `src/` code must use `.ts` import extensions, type-only imports and no enums, namespaces or parameter properties; `tsconfig` sets `erasableSyntaxOnly`, `allowImportingTsExtensions`, `verbatimModuleSyntax` and `strict`. Fallback is a pinned `tsx`, only with owner approval.
- Big numbers go through a `core/big` facade over break_infinity.js 2.2.0 (inactive since 2023-02, to be noted in the PR dependency note); nothing else imports the library.
- Fixed 100 ms shell tick; store snapshot at most 10 Hz; hidden tabs switch to a 1 s timer.
- Platform adapters (storage, clock, RNG, lifecycle, frame scheduler) sit behind ports in `core/ports`; the web build has no ad provider and owns no entitlements.
- Testing: Vitest (node) for core and runtime with fake ports; Playwright for end-to-end; the release-bundle check (Story 3.3) and the size check (Story 10.7) join `make lint` later.

## Cross-Story Dependencies

- Story 1.1 gates everything else: `make lint unit` must run real checks before any later story can be verified.
- Story 1.2 (Big) and 1.4 (RNG) feed 1.3 (config) and 1.5 (state and stepping); 1.6 ports feed 1.7 runtime.
- Epic 3 adds the balance harness to `make integration`; Epic 10 adds the app Playwright specs. Story 1.1's `integration` is build, smoke test and the Playwright shell tests until then.
