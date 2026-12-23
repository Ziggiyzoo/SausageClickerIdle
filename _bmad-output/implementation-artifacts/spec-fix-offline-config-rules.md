---
title: 'Offline config rules: welcome-back minimum below the cap, passive-only ceiling message'
type: 'bugfix'
created: '2026-12-23'
status: 'done'
route: 'oneshot'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/planning-artifacts/game-architecture.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The config schema has no relation between `WELCOME_BACK_MIN_SECONDS` and `OFFLINE_CAP_HOURS`, so a config can cap every absence below the minimum and never offer a welcome-back (Epic 6 retro F14, deferred-work entry from `spec-post-epic-6-fixes.md`). The "never out-earn playing" schema message and comment also promise more than the rule keeps, because the welcome-back x2 claim sits outside it (Epic 6 retro F10, item 47b).

**Approach:** Owner decision Q8 (2026-12-23, pre-Epic-8 triage). Add a schema relation: `WELCOME_BACK_MIN_SECONDS` must be below `OFFLINE_CAP_HOURS * SECONDS_PER_HOUR` (equal is refused; one second below is accepted). Reword the ceiling's message and comment to say it bounds passive absence income only and that the x2 claim is a separate, active reward. The ceiling's arithmetic does not change.

</frozen-after-approval>

## Implementation Notes

- Files: `src/core/config/schema.ts` (the two `relation(...)` calls near the offline ceiling); tests in `src/core/config/config.test.ts` (new `describe`) and `src/core/offline/night-shift.test.ts` (message). Docs: architecture "As built (offline config rules, 2026-12-23)", `deferred-work.md` (`decided:` on the waiting-boost entry, `resolved:` on the schema-relation entry), `sprint-status.yaml` item 44.
- The rule is on the base cap, on purpose: the boost and Night Shift only raise the cap, so the base is the least a capped absence credits. The minimum must be strictly below it (owner Q8, "below"); equal is refused although a capped absence credits exactly the cap and would be offered. A cap of 0 hours is refused for every minimum, including 0, by the same strict test, even though a waiting boost or Night Shift could lift a zero base cap above zero.
- The rule is attached to `WELCOME_BACK_MIN_SECONDS` (the value the reader would change), not the cap.
- Seven existing tests, at eight sites, built a config the rule refuses. Those that tested the refused config itself now expect a `ConfigError` at `balance.WELCOME_BACK_MIN_SECONDS`, which is the behaviour the owner chose, not a weakening: `welcome-back.test.ts` (cap 0), `before-you-go.test.ts` (two tests merged into one, since a boost lifting the credit over the minimum for a long absence cannot exist once the base cap is above the minimum) and the 360/361 half of `wakeup.test.ts`. Those whose intent is not the refusal keep it on a valid config: `settle.test.ts` "limits the segment" (minimum lowered to 0 to sit below the 36 s cap), `settle.test.ts` zero cap (now a one-second cap, still checking the rival moves by the whole absence, that Cash is credited and that a welcome-back is recorded), the 359 half of `wakeup.test.ts` (credited 360 s, offered, capped) and `app/welcomeback.test.ts`, which now runs a minimum of 600 s against a 300 s absence: `arrivedAt` falls (the settle ran) and `welcomeBack` stays null.
- No test asserted the old "never out-earn playing" message text. The new test pins the new wording.
- Shipped config: minimum 60 s against an 8 h cap, so it still loads; no config value, save payload or `SCHEMA_VERSION` changes.
- Surprise: `time-units.test.ts` bans a literal `* 3600` anywhere in `src`, including a message string; the message says "in seconds" instead.

## Review Triage Log

Build's own review: Blind Hunter only (a context-free sonnet subagent; the one-shot route's single layer). It was not the independent `bmad-code-review` pass, which the next stage runs. 21 findings, each below.

- Spec says `sprint-status.yaml` item 44 is updated but the diff does not touch it: medium, real, by design. The status commit sets it to `done`.
- Spec misdescribes the `wakeup.test.ts` and `settle.test.ts` changes and miscounts the tests: medium, real. Patched, the notes list seven tests at eight sites.
- Spec status `in-progress`: low, real. Now `done`; the status commit sets `done`.
- `night-shift.test.ts` comment dates the reword 2026-12-22 and cites no Q8: low, real. Patched.
- Comments narrate history (`wakeup`, `welcome-back`, `before-you-go`, `welcomeback`, `settle` tests): medium, real. Patched, each now states the constraint or is gone.
- The `schema.ts` comment says "never passes playing" and then retracts it: low, real. Patched to say passive income.
- `settle.test.ts` one-second cap test asserted no Cash: medium, real. Patched, it checks the credited Cash.
- A zero-credit settle is unreachable through config: low, real, accepted. The zero-length absence still reaches it and `settle.test.ts` pins that path.
- `app/welcomeback.test.ts` lost its runtime-level "credited under the minimum" case: medium, false. `wakeup.test.ts` "offers nothing when less than WELCOME_BACK_MIN_SECONDS were credited" covers it on a valid config.
- `wakeup.test.ts` lost the credited-equals-minimum case on the capped path: low, real, accepted. The case cannot exist once the minimum is below the cap; `welcome-back.test.ts` pins the uncapped boundary.
- Converted tests assert only `toThrow(ConfigError)`: medium, real. Patched: each asserts `path` is `balance.WELCOME_BACK_MIN_SECONDS`, and a mutated path fails the test.
- The merged `before-you-go` loop hides which case failed: low, real. Patched to `it.each`.
- The message test used loose `toContain`: low, real. Patched, it also requires "not counted".
- The rule message omits the values: low, rejected. Every other schema message is static.
- Tests hard-code 3600: low, rejected. `time-units.test.ts` bans the literal only outside tests and the schema imports `SECONDS_PER_HOUR`.
- Floating-point boundary on a fractional cap: low, rejected. The settle computes its cap with the same product, so the two cannot disagree.
- Architecture lines 298 and 321 do not mention the rule: low, rejected. The new "As built" paragraph covers it.
- GDD line 317 is not touched: low, deferred to the docs PR (Q8 names it there).
- `resolved:` entry keeps `owner: unassigned`: low, rejected. Earlier resolved entries in the file keep theirs.
- The `decided:` line promises a GDD sentence in another PR: low, real, intended by the owner's brief. Flagged in the PR.
- UK English in prose: no finding.

Independent review (`bmad-code-review`, run 2026-12-23): four layers ran as separate sonnet subagents at high effort: Blind Hunter, Edge Case Hunter, Verification Gap and Acceptance Auditor. Auditor's verdict: no blocking defect; the code rule is correct against owner decision Q8 (strict `<`). Eleven mutants, all killed. Findings and dispositions:

1. Medium, patched: the stated reason was false for the equal case (a capped absence credits exactly the cap and would be offered). Message, comment, architecture, spec and test titles now say the minimum must sit strictly below the cap (Q8).
2. Medium, patched: the cap-0 rationale ignored a boost or Night Shift. Recorded that the base cap is judged on purpose and cap 0 is refused by the strict `<`.
3. Medium, patched: the app-level check was lost. `app/welcomeback.test.ts` now runs a valid config (minimum 600 s, 300 s absence), asserts the settle ran and `welcomeBack` is null; mutation-checked (dropping the minimum from `offersWelcomeBack` fails it). The spec line is corrected.
4. Low, patched: the deferred `resolved:` wording, the seven-tests-at-eight-sites count, and the spec status (set to `done` in the status commit).
5. Low, patched: the `before-you-go.test.ts` `it.each` is one test with the 120 s boost cap, named for its case.
6. Low, patched: the message says "OFFLINE_CAP_HOURS converted to seconds"; the test asserts the whole phrase. The literal 3600 in the test stays (the ban is outside tests).
7. Low, patched: the comments state the constraint, not the history.
8. Low, patched: `settle.test.ts` explains the zero minimum and asserts the welcome-back record in the 1 s cap test.
9. Low, patched (owner: recommended answer): the message and test name "the welcome-back claim (called x2 in the GDD)"; the shipped claim pays at most `MINIGAME_REWARD_CAP` times the offline Cash. No deferred entry.
10. Low, deferred: `settle.ts` `spent` now equals the plain cap under any valid config; deferred-work entry, `owner: unassigned`.
11. Low, recorded in the architecture "As built" paragraph: cap 0 no longer switches offline credit off; `OFFLINE_RATE` 0 with `BEFORE_YOU_GO_RATE` 0 does.
12. Info: the intermittent `runtime-split.test.ts` failure is out of scope; named in the PR body and the owner comment.
13. Info, dismissed: boundaries pinned, base-cap-only right, converted tests keep their intent, no UK spellings added, owner lines allowed.

