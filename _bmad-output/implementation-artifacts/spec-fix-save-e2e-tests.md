---
title: 'Close the save and import test gaps from the pre-Epic-8 TEA review (item 61)'
type: 'bugfix'
created: '2026-12-23'
status: 'in-progress'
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
- `tests/e2e/saves.spec.ts` -- same probe hardening after its reloads.
- `src/app/show-failure.ts` `onNewGame` (`controller.leave`) -- the guard the race test pins; wired from `src/app/main.ts`.
- `src/core/save/save-property.test.ts` `expectSameBig` -- exact oracle through `fromParts`, `mantissaOf`, `exponentOf` (`src/core/big/big.ts`, not on the public index, as the codec's own test reaches them); one fixed-case test.
- `src/core/big/codec.ts` `encodeBig` -- the normaliser the oracle must not reuse as judge; not changed.
- `src/sim/save-fixtures.test.ts` -- single `buildSaveFixture` in `beforeAll`, per-hook timeout.

## Tasks & Acceptance

**Execution:**
- [ ] `src/core/save/save-property.test.ts` -- exact oracle in `expectSameBig` and a fixed `add(99999.99999999975, 1e-13)` test -- 61c
- [ ] `src/sim/save-fixtures.test.ts` -- build once, drop the file-wide timeout -- 61d
- [ ] `tests/e2e/transfer.spec.ts` -- race test -- 61a
- [ ] `tests/e2e/transfer.spec.ts`, `tests/e2e/saves.spec.ts` -- navigation-tolerant probes at reload polls -- 61e
- [ ] spec, `deferred-work.md`, `sprint-status.yaml` -- records and the status commit -- 61

**Acceptance Criteria:**
- Given the all-keys-failed screen with an import being written, when "Start a new game" is pressed in the same task as the confirmation, then no game starts from it and the imported game wins; with the `leave` guard removed the test fails.
- Given a live Big whose mantissa is outside [1, 10), when saved and loaded, then the loaded value equals `fromParts` of the live parts exactly and the live value is within 2 x 2^-52 relative of it; a codec that perturbs the normalised value by an ulp fails, which the 1e-12 bound did not.
- Given `add(99999.99999999975, 1e-13)`, then the loaded value is exact against the canonical one and one ulp from the live one.
- Given `save-fixtures.test.ts`, then the 7,000 s run is built once and no file-wide timeout is set.
- Given a reload during a poll, then the poll retries instead of throwing.

## Implementation Notes

## Spec Change Log

## Review Triage Log

## Verification

**Commands:**
- `scripts/toolchain-check.sh`, `make lint unit`, `npm run test:e2e` (twice), `make integration` -- expected: pass, golden unmoved
