---
title: 'Close the save and import test gaps from the pre-Epic-8 TEA review (item 61)'
type: 'bugfix'
created: '2026-12-23'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: '68da6cc'
context:
  - '{project-root}/.orchestrator/reports/pre8-tea-review.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The pre-Epic-8 TEA review (owner decision Q12) found gaps in the save and import tests (sprint item 61): no e2e test of starting a new game while an import is being written (the `leave` guard in `src/app/show-failure.ts` `onNewGame` survives its mutant); the save round-trip property accepts a relative 1e-12 for a Big field, 4,500 times wider than the one-ulp difference it was added for, so it would hide a larger divergence; `save-fixtures.test.ts` builds a 7,000 s run twice and lifts the timeout for the whole file; and e2e polls that straddle a page reload throw on a navigation error, which `expect.poll` does not retry.

**Approach:** Tests only, no code. Pin the race in e2e and mutation-check it; replace the tolerance with an exact oracle against the library's own normaliser plus a one-ulp bound, and pin the known ulp case in a fixed test; build the fixture once under a per-test timeout; make the reload-straddling probes return `undefined` on a navigation error. The e2e backup-1 assertion needs no change: the TEA review killed three mutants of it, recorded in the PR.

## Boundaries & Constraints

**Always:** Every assertion keeps its strength; the tolerance goes from 1e-12 to an exact compare plus at most one ulp, verified numerically to be tighter. Owner decision Q13: no Big canonicalisation; the fixed case documents the one-ulp difference.

**Never:** Change `src/core` or `src/runtime` code, the golden, `SCHEMA_VERSION` or config; add a dependency; edit `.github/workflows/`; loosen a bound, tolerance or assertion.

</frozen-after-approval>

## Code Map

- `tests/e2e/transfer.spec.ts` -- new race test after the all-keys-failed test (prototype in TEA review 5a); `probe` and `stored` used at polls that straddle a reload.
- `tests/e2e/saves.spec.ts` -- same probe hardening for its polls after `goto` (61e), and a test that a poll across a reload retries.
- `src/app/show-failure.ts` `onNewGame` (`controller.leave`) -- the guard the race test pins; wired from `src/app/main.ts`.
- `src/core/save/save-property.test.ts` `expectSameBig` -- exact oracle `mul(live, ONE)` (the library's `fromMantissaExponent`, as the codec's `fromParts`; `fromParts` is not on the `core/big` index and lint keeps tests off `big.ts`), `mantissaOf` and `exponentOf` read the parts; one fixed-case test.
- `src/core/big/codec.ts` `encodeBig` -- the normaliser the oracle must not reuse as judge; not changed.
- `src/sim/save-fixtures.test.ts` -- single `buildSaveFixture` in `beforeAll`, per-hook timeout, and a short-run determinism test at `SAVE_FIXTURE_SEED` (`buildSaveFixture` takes an optional `seconds`, `src/sim/save-fixture.ts`).

## Tasks & Acceptance

**Execution:**
- [x] `src/core/save/save-property.test.ts` -- exact oracle in `expectSameBig` and a fixed `add(99999.99999999975, 1e-13)` test -- 61c
- [x] `src/sim/save-fixtures.test.ts` -- build once, drop the file-wide timeout -- 61d
- [x] `tests/e2e/transfer.spec.ts` -- race test -- 61a
- [x] `tests/e2e/transfer.spec.ts`, `tests/e2e/saves.spec.ts` -- navigation-tolerant probes at reload polls -- 61e
- [x] spec, `deferred-work.md`, `sprint-status.yaml` -- records and the status commit -- 61

**Acceptance Criteria:**
- Given the all-keys-failed screen with an import being written, when "Start a new game" is pressed in the same task as the confirmation, then no game starts from it and the imported game wins; with the `leave` guard removed the test fails.
- Given a live Big whose mantissa is outside [1, 10), when saved and loaded, then the loaded value equals the library's canonical form of the live value exactly (`mul(live, ONE)`; see the Spec Change Log) and the live value is within 2 x 2^-52 relative of it (one ulp plus the rescale rounding); a codec that perturbs the normalised value by an ulp fails, which the 1e-12 bound did not.
- Given `add(99999.99999999975, 1e-13)`, then the loaded value is exact against the canonical one and one ulp from the live one.
- Given `save-fixtures.test.ts`, then the 7,000 s run is built once and no file-wide timeout is set.
- Given a reload during a poll, then the poll retries instead of throwing, and a test forces the navigation error to prove it; any other error still throws.
- Given the fixture recipe at `SAVE_FIXTURE_SEED`, then building it twice over a short run gives the same text (review Q1).

## Implementation Notes

- 61a: the race test presses both buttons inside one `page.evaluate`, so the commit's promise (microtasks) cannot settle between the presses and `busy()` is true at the second. Mutation: replacing `controller.leave(() => mount(...))` in `show-failure.ts` `onNewGame` by a bare `mount(...)` fails it on both projects (`gameStarted` true); the real code passes. The guard now lives in `src/app/show-failure.ts` (the runtime split moved it from `main.ts`). `onAskNewGame`'s `unlessBusy` is cosmetic (`onNewGame` is guarded again) but the race test pins it too (disabling it fails both projects). The button is "Yes, start a new game".
- 61b: no code. The e2e backup-1 assertion ("an import shows a preview ...") was mutation-verified by the TEA review (`pre8-tea-review.md` 5b): backup-1 write removed, backup holding the imported game, and backup holding the live game with `time` reset to 0 were all killed.
- 61c: `expectSameBig` asks two things of each Big field: the loaded value `eq` the library's canonical form of the live one (`mul(live, ONE)`, which runs the library's `fromMantissaExponent` exactly as `fromParts` does; equal to `fromParts` over 600,000 values; `fromParts` is not on the `core/big` index and lint keeps tests off `big.ts`), and the live value within 2 x 2^-52 (4.44e-16) relative of it, read from the mantissas (Big subtraction returns 0 for these two). The bound is 2,250 times tighter than 1e-12. Measured over 600,000 values near powers of ten: 389 were non-canonical and the worst gap was 1.78e-16 (one ulp at 9.99), so the bound has a factor 2.5 margin and is not loosened to fit. Figures moved here from the code comments: the bound is 2,250 times tighter than the old 1e-12; over 600,000 values near powers of ten, 389 were non-canonical and the worst gap was 1.78e-16 (one ulp at 9.99), against 4.44e-16. `relativeGap` is 0 for a mantissa already in [1, 10), so `eq(loaded, canonical)` carries the codec check and `relativeGap` bounds only the library's own normalization. Mutants: a codec that moves the normalised mantissa by about one ulp passes the old 1e-12 test and fails the new one; a codec that skips normalising fails the fixed case. The fixed test pins `add(99999.99999999975, 1e-13)`: live `0.999999999999998e5`, loaded `9.999999999999979e4`, `eq` false (owner decision Q13: no Big canonicalisation).
- 61d: `buildSaveFixture` runs once in `beforeAll` with a 10 s hook timeout (1.2 s measured under vitest, 8x margin) instead of twice under a 30 s file-wide timeout; the file takes 1.5 s. The dropped second build re-checked determinism of the recipe. `run.test.ts` asserts determinism only for seed 3 at 600 s and never calls `buildSaveFixture` or `encode`, so a short-run test now builds the recipe twice at `SAVE_FIXTURE_SEED` through `encode` (600 s, 0.3 s) and compares the texts; `META` is fixed, so they are equal as a whole. Mutant: `Math.random` in the run length fails it. A 100 ms hook timeout fails the file.
- 61e: `pollProbe` and `pollStored` (through `tolerant`, they catch only an "Execution context was destroyed" or "Cannot find context with specified id" error and return `undefined` and `null`, each the value its poll already treats as "not yet", so `.not.toBeNull()` still waits) replace `probe` and `stored` inside every `expect.poll` in `transfer.spec.ts` and `saves.spec.ts`; no assertion changed. `saves.spec.ts` has no reload of its own; its polls follow `goto`. The navigation error did not reproduce in 48 runs of the two import tests with the catch removed, so a test in each spec now forces it (an `evaluate` that reloads the page and never returns) and checks that `tolerant` returns the "not yet" value, that another error still throws, and that the probe is back after the reload. Mutants: no catch, a catch that swallows everything and a regex that matches nothing each fail it.
- Checks (after the independent review's patches): `make lint unit` 2,589 tests, 88 s wall (budget 120 s); `npm run test:e2e` two runs of 112 passed, 63 s (budget 90 s); `make integration` passes with the golden unmoved (all deltas 0). The test-time budget part of item 61 is item 40, closed by `agent/docs/pre-epic-8` (owner decision Q11).

## Spec Change Log

- 2026-12-23, independent review finding 8 (owner guidance: sufficient, reviewers concur): the oracle is `mul(live, ONE)`, not `fromParts` through `big.ts`, as first written. `fromParts` is not exported from `src/core/big/index.ts` and lint keeps tests off `big.ts`; `mul` by one runs the same `fromMantissaExponent` (equal over 600,000 values, and the fixed test pins the canonical parts `[9.999999999999979, 4]`). The Code Map and AC 2 now say so. The intent (an exact oracle that is not the codec's strings) is unchanged.
- 2026-12-23, review Q1 and finding 13 (owner guidance): two tests added that were first deferred or unnamed, the short-run fixture determinism test and the forced-reload retry test (AC 5 and a new AC). `buildSaveFixture` gains an optional `seconds` (`src/sim`, not core or runtime), default unchanged.

## Review Triage Log

Independent review (`bmad-code-review`, PR #85): Blind Hunter, Edge Case Hunter, Verification Gap and Acceptance Auditor all ran (sonnet, high), plus 8 mutants by the lead. Auditor verdict: core holds (the bound is never looser than 1e-12 for any value; the oracle is the same chain as `encodeBig`; the poll wrappers only retry; the race test fails for the right reason); the findings are about test hygiene and spec wording. Findings and dispositions:

1. Medium, patched: the race test's last read was a plain `probe` that can meet the reload, and the "first reading" comment was false. Now two polls through `pollProbe`, at least the saved time and under `savedTime + 60`.
2. Low, patched: the upper bound `savedTime + 60`, as the sibling import test (same poll change).
3. Low, patched: "normaliser" to "normalizer" in `save-property.test.ts`.
4. Low, patched: the navigation regex narrowed to "Execution context was destroyed" or "Cannot find context with specified id" in both specs (owner guidance Q4).
5. Low, dismissed: the race test's `page.evaluate` is not wrapped; nothing navigates before the import is committed, now said in the comment.
6. Low, patched: `relativeGap` comment says `eq(loaded, canonical)` carries the codec check; the "checked equal over 600,000 values" claim moved here.
7. Medium, patched: note 61d no longer claims `run.test.ts` asserts the fixture's determinism.
8. Medium, patched: Code Map, AC 2 and this log say the oracle is `mul(live, ONE)`.
9. Low, patched: spec and constant comment say 2 x 2^-52, one ulp plus the rescale rounding.
10. Low, patched: 61a says the race test pins `unlessBusy` too; the button is named.
11. Low, patched: Code Map for `saves.spec.ts` says polls after `goto`.
12. Medium, patched (owner guidance Q1): short-run determinism test at `SAVE_FIXTURE_SEED`; the deferred entry is resolved.
13. Low, patched (owner guidance): the forced-reload retry test in both specs; no deferred entry existed.
14. Low, patched: history and figure comments removed from the code (the trap stays); figures are in note 61c here.
15. Low, dismissed: 10 s hook timeout is the vitest default; CI measures it.
16. Low, patched: the fixed test's comment names both lines that flip if the core or a library upgrade canonicalizes.
17. Dismissed: AGENTS.md rules (the docs PR), duplicated helpers, the `SCHEMA_VERSION` sentence, `pre8` report visibility.

Build's own review (bmad-build step 4): three context-free sonnet subagents at high effort ran as separate reviewers, Blind Hunter, Edge Case Hunter and Verification Gap (this skill has no Acceptance Auditor layer). It is not the independent `bmad-code-review` pass, which is the section above. Findings and dispositions:

- `gameStarted` proves nothing, because the check runs in the same task as the presses (Blind): false. With the `leave` guard replaced by a bare `mount(...)` the test fails on both projects (`gameStarted` true), since `mount` sets the probe synchronously.
- The final poll cannot tell an import from a new game (Blind, Edge): low, real. Patched: it now takes the first defined reading and asserts it is at least the saved time; the mutant still fails.
- The second `press` can throw an opaque TypeError (Blind): low, rejected. It fails loudly and passes on the real code.
- `pollProbe` and `pollStored` swallow every error (Blind, Edge, Verification Gap): low, real. Patched: only "context was destroyed" and "navigation" errors are retried, in both specs.
- The helper pairs are duplicated across the two specs (Blind): low, rejected. `probe` and `stored` were already duplicated; a shared e2e module is a refactor outside the item.
- `(await probe(page))!.time` reads straight after a poll can still hit a reload (Blind, Edge): low, deferred (`owner: unassigned`); pre-existing, no flake seen in four e2e runs.
- The determinism check of the fixture recipe is gone, and `run.test.ts` covers seed 3 at 600 s, not this recipe (Blind, Edge, Verification Gap): medium, accepted and deferred (`owner: unassigned`). The owner's brief is to build once; the comment now says what is and is not covered.
- Build-once side effects: `text` stays empty if the hook fails; the 10 s figure has no hosted-runner measurement (Blind): low, rejected. A failed hook fails the file with its own error, and the CI run is the measurement.
- `mul(live, ONE)` as the oracle rests on a sample check (Blind, Edge): low, real. Patched: the fixed test asserts the oracle's parts are `[9.999999999999979, 4]`, the parts the codec writes, so an identity oracle fails it.
- `relativeGap` assumes a shift of 0 or 1 (Blind, Edge): low, real. Patched: a larger shift returns Infinity and fails.
- Comment figures will go stale (Blind): low, rejected. They are the evidence for the bound the owner will read.
- The fixed test pins live behaviour (Blind): low, real. Patched: a comment names the line to flip if the core ever canonicalizes.
- No spec bookkeeping in the diff (Blind): false. The diff given to the reviewers excluded `_bmad-output`.
- Edge: a mount deferred past the `evaluate` call is not detected (low, rejected: the mutant fails it and the first-reading assertion covers a late new game); `saves.spec.ts` has no reload of its own (low, rejected: stated in the notes, and the wrapper is harmless there).
- Verification Gap, other: the `unlessBusy` guard is also pinned by this test (disabling it fails both projects), so it is not an accepted survivor after all; no action.


## Verification

**Commands:**
- `scripts/toolchain-check.sh`, `make lint unit`, `npm run test:e2e` (twice), `make integration` -- expected: pass, golden unmoved
