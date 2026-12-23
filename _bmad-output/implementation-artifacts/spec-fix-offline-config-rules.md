---
title: 'Offline config rules: welcome-back minimum below the cap, passive-only ceiling message'
type: 'bugfix'
created: '2026-12-23'
status: 'in-progress'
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
- The rule is on the base cap: the boost and Night Shift only raise the cap, so the base is the least any absence credits. A cap of 0 hours is refused for every minimum, including 0, because a zero cap earns no Cash and a welcome-back is made only for earned Cash.
- The rule is attached to `WELCOME_BACK_MIN_SECONDS` (the value the reader would change), not the cap.
- Seven existing tests built a config the rule refuses (`before-you-go.test.ts` two tests, `welcome-back.test.ts`, `wakeup.test.ts`, `app/welcomeback.test.ts`, `settle.test.ts` two). Those whose point was "a cap below the minimum" now expect a `ConfigError`, which is the behaviour the owner chose, not a weakening; the two in `settle.test.ts` and one in `wakeup.test.ts` keep their intent on a valid config (minimum lowered, or a one-second cap instead of 0). Two `before-you-go` tests merged into one `ConfigError` test, since their scenario (a boost lifting the credit over the minimum for a long absence) cannot exist once the base cap is above the minimum.
- No test asserted the old "never out-earn playing" message text. The new test pins the new wording.
- Shipped config: minimum 60 s against an 8 h cap, so it still loads; no config value, save payload or `SCHEMA_VERSION` changes.
- Surprise: `time-units.test.ts` bans a literal `* 3600` anywhere in `src`, including a message string; the message says "in seconds" instead.
