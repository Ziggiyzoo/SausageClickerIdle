---
title: 'Post-epic fixes for Epic 10'
type: 'chore'
created: '2026-12-27'
status: 'done'
route: 'oneshot'
review_loop_iteration: 0
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** After Epic 10, AGENTS.md still calls the nightly profiles "report-only" and lacks `npm run perf`; `epic-10` is not `done`; two deferred-work entries sit in `owner: unassigned`.

**Approach:** Apply fix list F1 to F5 of `.orchestrator/post-epic-10-fixlist.md`: F1 and F2 edit the "Project commands" rows of AGENTS.md; F3 sets `epic-10: done` and `last_updated` in `sprint-status.yaml`; F4 re-owns the autosave re-arm and `pageshow`/`persist` entries to `owner: phase 2`; F5 checks every command named in the orchestrator's story checks. No code, test, balance constant or workflow changes. No `SCHEMA_VERSION` change.

</frozen-after-approval>

## Implementation Notes

- F1/F2: `AGENTS.md` lines 174 and 175. The CLAUDE.md project-context block names no commands, so it needed no change.
- F3: `epic-10: done` and `last_updated` from `date`; `epic-10-retrospective` was already `done`.
- F4: `deferred-work.md` autosave re-arm entry (about line 190) and `pageshow`/`persist` entry (about line 558), each with a `re-owned:` line.
- F5: every command exists (`scripts/toolchain-check.sh`, `make lint`, `make unit`, `make integration`, `make migrate seed`, `npm run test:e2e`, `npm run sim`, `npm run sim:nightly`, `npm run perf`). No wrong name found.

## Review Triage Log

Build review: Blind Hunter only (the one-shot route runs no other layer; no Edge Case Hunter, Verification Gap or Acceptance Auditor), a sonnet subagent. Solo build review; it is not the independent `bmad-code-review` pass, which this docs-only PR does not run.

1. Phase 2 owner vs "Phase 4" reason on the re-arm entry: patched (`deferred-work.md` re-arm entry `re-owned:` line now says Phase 2 re-owns to `phase 4` if no consumer).
2. Field layout and stale 10.1 line in the `pageshow` entry: rejected (low; entries already mix orders, and the older line is history).
3. "retro item 10" ambiguous: rejected (low; the retro file is `epic-10-retro-2026-12-27.md` item 10).
4. Spec cites git-ignored `.orchestrator/`: rejected (low; the PR body carries the fix list).
5. No verification section: rejected (docs only; F5 and checks are in the PR).
6. Spec status: patched (`done`); `epic-10` done confirmed against every 10-x key being `done`.
7. Stale "report-only" in `nightly.yaml` and `docs/standards/testing.md` history lines: deferred (workflow is an owner action in the PR; testing.md lines are per-story history, outside the fix list).
8. `npm run perf` row detail: rejected (low; the row follows the fix list wording).
