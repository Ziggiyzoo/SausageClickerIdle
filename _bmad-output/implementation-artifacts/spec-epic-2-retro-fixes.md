---
title: 'Epic 2 retrospective fixes'
type: 'chore'
created: '2026-12-16'
status: 'in-progress'
route: 'dispatch'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The Epic 2 retro (F8, F9, F13-F15) and open Epic 1 action items (4, 6, 8, 9) left test gaps, unvalidated config, latent runtime hazards and stale docs. The owner asked for all outstanding fixes in one PR.

**Approach:** One branch (`agent/fix/epic-2-retro-fixes`), one commit per item, tests first. Not a story: no story key, no sprint-status change.

## Boundaries & Constraints

**Always:** Tests fail before code; formula tests are mutation-checked. UK English prose, American English code.

**Never:** Locked-region buying (F6), PR #25-27 design confirmations (F7), outbox ordering (F11), `AGENTS.md` and `epics.md` edits, `.github/workflows` edits, `BACKGROUND_MAX_GAP_SECONDS` handling, boundary handlers, threading entitlements (F3, deferred).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected | Error handling |
|----------|---------------|----------|----------------|
| Missing signature item | config without `tea-urn` | `ConfigError` with path `items` | rejected |
| Bad SIG bound | `SIG_URN_EVENT` 0 or 1.5 | rejected | `ConfigError` path `balance.SIG_URN_EVENT` |
| Pending time | `pending > 0` at dispatch | step until `pending` is 0 before apply | throws if still pending after the step cap |
| Non-finite clock | `monotonicNow()` NaN or Infinity | no state change | throws, runtime halts |
| Aliased override | `CLICK_CAP` and `balance.CLICK_CAP` | rejected | `ConfigError` "override given twice" |

</frozen-after-approval>

## Tasks & Acceptance

**Execution:** items 1-9 of the owner's fix list, one commit each, in order.

**Acceptance Criteria:**
- Given each fix item, when its tests run, then they pass and were seen failing before the code (see Implementation Notes).
- Given the branch, when `scripts/toolchain-check.sh` and `make lint unit` run, then both pass.

## Implementation Notes

(Appended per item.)

## Spec Change Log

## Review Triage Log
