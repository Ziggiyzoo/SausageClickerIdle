
## Deferred from: code review of spec-1-1-project-scaffold (2026-12-12)

- Root `AGENTS.md` Project commands row says integration tests run "locally if the database is installed". The product has no database, so the wording is stale. Agent-context file: the owner updates it.

## Deferred from: code review of spec-1-2-big-number-facade-and-codec (2026-12-14)

- source_spec: `_bmad-output/implementation-artifacts/spec-1-2-big-number-facade-and-codec.md`
  summary: Prove in a production Vite build that `break_infinity.js` default import is the class, not the namespace.
  evidence: `core/big/library.ts` casts the default import for typing only. Nothing in `src/app` imports core yet, so `npm run build` cannot exercise it; Story 1.7 (runtime) is the first story that bundles core. Add a smoke assertion there.
- source_spec: `_bmad-output/implementation-artifacts/spec-1-2-big-number-facade-and-codec.md`
  summary: Decide where NaN is rejected when it enters through `fromNumber`/`fromString`/`div` by zero.
  evidence: `fromNumber(NaN)` returns a NaN Big silently and division by zero returns zero silently (pinned in `big.test.ts`); `isFinite` catches only the NaN case and nothing calls it. Story 1.3 (config validation) and 1.5 (state) are where an input boundary exists; `decodeBig` already never returns NaN.
- source_spec: `_bmad-output/implementation-artifacts/spec-1-2-big-number-facade-and-codec.md`
  summary: Contract round-trip for break_eternity.js is epsilon-only and positive-only.
  evidence: break_eternity's `fromMantissaExponent` perturbs the mantissa by an ulp, so exactness cannot be asserted for it. Zero and negatives are covered for the facade in `codec.test.ts` only.

## Deferred from: code review of spec-1-3-config-schema-data-modules-and-validation (2026-12-14)

- source_spec: `_bmad-output/implementation-artifacts/spec-1-3-config-schema-data-modules-and-validation.md`
  summary: Add upper bounds to config values.
  evidence: Every range is open-ended above, so a huge cost or rate validates. Pick limits once the harness shows real ranges (Epic 3).
- source_spec: `_bmad-output/implementation-artifacts/spec-1-3-config-schema-data-modules-and-validation.md`
  summary: Guard `core/config/fixture.ts` against drifting from `data/balance.ts`.
  evidence: Core tests cannot import `data`, so the fixture copies every balance value by hand. Only its keys are type-checked.

## Deferred from: code review of spec-1-4-seeded-rng-with-named-streams (2026-12-14)

- source_spec: `_bmad-output/implementation-artifacts/spec-1-4-seeded-rng-with-named-streams.md`
  summary: Decide how a save from before a new RNG stream was added restores it.
  evidence: `restoreRng` requires exactly the five known streams and throws on a missing or extra one, and the snapshot carries no version. Story 7.1 (save envelope) and 7.3 (migrations) own the policy, for example deriving a missing stream from the seed. Unverified until a stream is added.

## Deferred from: code review of spec-1-5-game-state-and-exact-stepping (2026-12-14)

- source_spec: `_bmad-output/implementation-artifacts/spec-1-5-game-state-and-exact-stepping.md`
  summary: Decide how a handler that reschedules itself at the current time is stopped, and whether `schedule` rejects past times or unregistered kinds.
  evidence: Only `MAX_BOUNDARIES_PER_STEP` bounds it, so a live loop would burn one cap per frame with `pending` never clearing. No real handler exists yet; settle it with the first story that adds a kind (Epic 4 or 9).
- source_spec: `_bmad-output/implementation-artifacts/spec-1-5-game-state-and-exact-stepping.md`
  summary: Bound or drain the outbox in long runs.
  evidence: `emit` appends without a cap and copies the array; a long offline or harness run with no drain grows it. Story 1.7 (runtime) owns draining; the harness must drain too (Epic 3).
- source_spec: `_bmad-output/implementation-artifacts/spec-1-5-game-state-and-exact-stepping.md`
  summary: Write the reader for `serializeState` and validate `owned` counts and ids.
  evidence: `derive` trusts `owned` (negative, fractional or unknown ids give wrong income). Story 7.1 owns the envelope and validation of untrusted saves (ASVS V2.2.1).

## Deferred from: code review of spec-1-6-platform-ports-and-adapters (2026-12-14)

- source_spec: `_bmad-output/implementation-artifacts/spec-1-6-platform-ports-and-adapters.md`
  summary: Add a controllable fake `AdProvider` to `platform/memory`.
  evidence: The memory platform has no `ads`, so a test cannot reach the available, rewarded, dismissed or failed paths. Add it with the first story that consumes ads (Epic 6 or 9).
- source_spec: `_bmad-output/implementation-artifacts/spec-1-6-platform-ports-and-adapters.md`
  summary: Test the default browser-global wiring of the web adapters.
  evidence: Every web test injects its dependencies, so a wrong default (wall clock as monotonic, unbound `requestAnimationFrame`) would pass `make unit`. Story 1.7 is the first caller; add a `globalThis`-stub test or a Playwright check there.

## From Story 1.6 second review

- Done in the Epic 1 cleanup: `cancel` releases the fallback frame timer; `createWebPlatform({ storage })` writes through the injected store. Widen overrides (clock, frames, lifecycle) only when a story needs them.
- Memory storage hooks to fail `read` and `remove`, with the first load-failure test (1.7 or Epic 7).
- Decide whether frame time and `Clock.monotonicNow` share an origin in the fake platform (1.7).
- bfcache restore signal (`pageshow`) and `persist` retry after denial, if the shell needs them.

## From Story 1.7

- Resolved here: the outbox is drained by the runtime (`onEvents`); the Vite-bundle check of `core/big` runs through the Playwright shell test; frame time is ignored in favour of `Clock.monotonicNow`; the default web wiring is exercised by the shell test in a real browser.
- Still open from 1.6: memory storage failure hooks for `read` and `remove` (Epic 7); `pageshow` bfcache signal.
- The `Lifecycle` port cannot report current visibility, so `start()` assumes visible. Add a query if the shell can start in a background tab (Epic 6.2).
- `Action` has one member. Click and buy (Epic 2) widen it, and `apply` then needs the `rng` parameter back if they draw.

## Deferred from: code review of spec-1-7-runtime-loop-and-store (2026-12-15)

- Owner to confirm the reworded Story 1.7 AC ("state unchanged" instead of "revision unchanged") in `epics.md` and architecture 7.3.
- A step that fails mid-tick-loop leaves earlier ticks unpublished and halts the loop; decide how a fatal error reaches the UI.
- `stop()` does not publish pending throttled state or flush queued events.
- Events emitted while no `onEvents` listener exists are discarded; settle when Epic 2 adds the first consumer.
- `dispatch` throws after applying the action when a subscriber throws; needs an error-reporting hook.
- Done in the Epic 1 cleanup: tests for hide/show from inside a subscriber during a wake, `start()` after `stop()` (drops the gap, assumes visible) and `dispatch` on a stopped runtime (steps to now, applies, schedules nothing); `main.ts` stops the runtime on hot reload.
- `main.ts`: blank page on boot failure (Story 10.1, per the Epic 1 retro).
