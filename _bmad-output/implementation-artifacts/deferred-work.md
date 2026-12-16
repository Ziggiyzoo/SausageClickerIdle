
## Deferred from: code review of spec-1-1-project-scaffold (2026-12-12)

- Resolved: the `AGENTS.md` Project commands row no longer mentions a database.

## Deferred from: code review of spec-1-2-big-number-facade-and-codec (2026-12-14)

- source_spec: `_bmad-output/implementation-artifacts/spec-1-2-big-number-facade-and-codec.md`
  summary: Prove in a production Vite build that `break_infinity.js` default import is the class, not the namespace.
  evidence: `core/big/library.ts` casts the default import for typing only. Nothing in `src/app` imports core yet, so `npm run build` cannot exercise it; Story 1.7 (runtime) is the first story that bundles core. Add a smoke assertion there.
- Decided in the Epic 1 cleanup: NaN is rejected at the input boundaries, not in the `Big` facade. Config validation rejects NaN and Infinity for every number (`v.finite()`, tested for balance, items, locations and overrides) and `decodeBig` never returns NaN. Still to do at the remaining boundaries: `owned` counts when saves load (Story 7.1) and action payloads (Epic 2).
- source_spec: `_bmad-output/implementation-artifacts/spec-1-2-big-number-facade-and-codec.md`
  summary: Contract round-trip for break_eternity.js is epsilon-only and positive-only.
  evidence: break_eternity's `fromMantissaExponent` perturbs the mantissa by an ulp, so exactness cannot be asserted for it. Zero and negatives are covered for the facade in `codec.test.ts` only.

## Deferred from: code review of spec-1-3-config-schema-data-modules-and-validation (2026-12-14)

- source_spec: `_bmad-output/implementation-artifacts/spec-1-3-config-schema-data-modules-and-validation.md`
  summary: Add upper bounds to config values.
  evidence: Every range is open-ended above, so a huge cost or rate validates. Pick limits once the harness shows real ranges (Epic 3).
- Closed by design in the Epic 1 cleanup: `core/config/fixture.ts` is deliberately not kept equal to `data/balance.ts`, so retuning does not break core tests. Its keys are type-checked and its validity is tested; the fixture comment says so.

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

- Done: the owner confirmed the reworded Story 1.7 AC on 2026-12-15.
- A step that fails mid-tick-loop leaves earlier ticks unpublished and halts the loop; decide how a fatal error reaches the UI (Story 10.1). Events queued by those earlier ticks are never delivered.
- Done in the Epic 1 cleanup: `stop()` publishes pending throttled state (not after a failure).
- Events emitted while no `onEvents` listener exists are discarded; settle when Epic 2 adds the first consumer.
- Done in the Epic 1 cleanup: subscriber and `onEvents` listener errors go to the `reportError` dependency, so `dispatch` no longer throws for an applied action.
- Done in the Epic 1 cleanup: tests for hide/show from inside a subscriber during a wake, `start()` after `stop()` (drops the gap, assumes visible) and `dispatch` on a stopped runtime (steps to now, applies, schedules nothing); `main.ts` stops the runtime on hot reload.
- `main.ts`: blank page on boot failure (Story 10.1, per the Epic 1 retro).
- `main.ts` passes `console.error` as `reportError`, so subscriber and listener failures are effectively silent in production until Story 10.1 routes them to the UI.
- Open items with no home in `epics.md` yet: fatal-error routing and stranded events (Story 10.1), `owned` count validation (Story 7.1), action payload validation (Epic 2). The agent left `epics.md` alone because planning is the owner's; add pointers there if wanted.

## Deferred from: code review of spec-2-1-buy-items-and-earn-cash (2026-12-16)

- source_spec: `_bmad-output/implementation-artifacts/spec-2-1-buy-items-and-earn-cash.md`
  summary: Events raised with no `onEvents` listener are still discarded and the core outbox is only drained by the runtime.
  evidence: Story 2.1 raises `buy` events but the first consumer is audio (Phase 5); decide then whether to buffer.
- source_spec: `_bmad-output/implementation-artifacts/spec-2-1-buy-items-and-earn-cash.md`
  summary: `core.applyResult` has no production caller; the runtime's `dispatch` returns void, so the UI cannot yet see `insufficient` or `unknown`.
  evidence: Epic 10 UI should use `applyResult` or derive affordability from `derive`.

## Deferred from: code review of spec-2-2-grill-master-click-item (2026-12-16)

- source_spec: `_bmad-output/implementation-artifacts/spec-2-2-grill-master-click-item.md`
  summary: The `buy` event carries no item id, so audio or UI cannot tell what was bought.
  evidence: `GameEvent` payloads are added by the consuming story (Phase 5 audio); add the id then.
- source_spec: `_bmad-output/implementation-artifacts/spec-2-2-grill-master-click-item.md`
  summary: Validate `grillMaster` and `clicks` when saves load.
  evidence: A negative, fractional or NaN level gives a NaN cost; Story 7.1 owns untrusted save validation.

## Deferred from: Story 2.3 (2026-12-16)

- source_spec: `_bmad-output/implementation-artifacts/spec-2-3-core-enforced-click-cap.md`
  summary: Story 7.1 must reset `clickTokenAt` to the loaded `time` and start a full bucket when loading a save.
  evidence: The bucket is not saved; a stale `clickTokenAt` of 0 would only over-fill to `CLICK_BURST`, but should be explicit.
- source_spec: `_bmad-output/implementation-artifacts/spec-2-3-core-enforced-click-cap.md`
  summary: Owner to confirm the `clickBatch` window direction (ends at `state.time`) and the 1,000,000 count bound.
  evidence: The epic does not say which side of `state.time` the window lies on.

## Deferred from: Story 2.4 (2026-12-16)

- source_spec: `_bmad-output/implementation-artifacts/spec-2-4-milestone-tiers.md`
  summary: `click` and `buy` still derive with an empty `NO_ENTITLEMENTS` set, and `step` and the runtime use constant empty contexts.
  evidence: No story-2.4 criterion or derived value depends on entitlements. Thread the runtime's entitlements through `apply` and `step` with the first story whose derived value reads them (Epic 5 or 9).
- source_spec: `_bmad-output/implementation-artifacts/spec-2-4-milestone-tiers.md`
  summary: Owner to confirm that Grill Master Big milestones count towards the global `MILESTONE_BIG_GLOBAL` factor and that the factor does not multiply the flat click part.
  evidence: The epic says each Big milestone multiplies "all income"; Grill Master has the same milestone rules but earns no income itself.
- source_spec: `_bmad-output/implementation-artifacts/spec-2-4-milestone-tiers.md`
  summary: `milestone` events carry no level or tier.
  evidence: Payloads are added by the consuming story (Phase 5 audio).

- source_spec: `_bmad-output/implementation-artifacts/spec-2-5-signature-effects-at-level-1000.md`
  summary: Validate that the signature item ids (bun-tray, condiment-station, second-griddle, tea-urn) exist in config, and decide whether SIG_* values need bounds.
  evidence: Edge-case and blind reviewers; ids are fixed in core and a rename would silently disable an effect.
  resolved: done in the Epic 2 retro fixes. Config validation requires the four ids and bounds `SIG_CONDIMENT_INTERVAL` and `SIG_URN_EVENT` to (0, 1] and `CLICK_INCOME_SHARE * SIG_GRIDDLE_SHARE` to at most 1. Upper bounds for the other keys still wait for the harness (Story 1.3 entry).

## Deferred from: Epic 2 retrospective (2026-12-16)

- source_spec: `_bmad-output/implementation-artifacts/epic-2-retro-2026-12-16.md` (F3)
  summary: Entitlements are still not threaded through `apply`, `step` and the runtime; three separate empty contexts remain (`NO_ENTITLEMENTS` in `apply.ts`, `STEP_CONTEXT` in `step.ts`, `DERIVE_CONTEXT` in `runtime.ts`).
  evidence: No story reads entitlements yet, so nothing can disagree. Deferred unchanged. With the first story whose derived value reads them (Epic 5 or 9), pass one context through all three and add a test that `apply` and `derive` agree on cost. The memo-key guard in `derive.test.ts` (F15) already fails if `derive` reads a new state field without a key change; entitlements are keyed by Set identity.
- Done (Epic 1 retro item 6): `tests/e2e/runtime.spec.ts` reads a probe that exists only in the `e2e` Vite mode build; `scripts/smoke.mjs` fails if the probe is in `dist/`. Hidden-tab time is not asserted: a hidden runtime still wakes once a second, so the test checks `attention` instead.
- source_spec: `_bmad-output/implementation-artifacts/epic-1-retro-2026-12-15.md` (item 7)
  summary: Gates are not checked on Windows in CI.
  evidence: Needs a `windows-latest` job in `.github/workflows/ci.yaml`, which agents may not edit. Proposed in the Epic 2 retro fixes PR for the owner.
- source_spec: `_bmad-output/implementation-artifacts/epic-1-retro-2026-12-15.md` (items 8 and 9, remaining)
  summary: A handler that reschedules itself at the current time is still bounded only by `MAX_BOUNDARIES_PER_STEP`.
  evidence: Handler invariants are now checked in `step` (time, `pending`, boundary order; tested with fake handlers). `BACKGROUND_MAX_GAP_SECONDS` is homed in Story 6.2's criteria in `epics.md`, so no code waits on it here. The self-rescheduling handler waits for the first boundary kind (Epic 4); see the Story 1.5 entry.
- Done (Epic 1 retro item 5): the Story 1.7 open items (fatal-error routing, blank page on boot failure, silent `console.error`, events discarded with no listener) are noted in `epics.md` under Stories 10.1 and 7.2 as proposed carries, for the owner to confirm. Still open in their stories: `owned` count validation (Story 7.1), action payload validation (Epic 2).
