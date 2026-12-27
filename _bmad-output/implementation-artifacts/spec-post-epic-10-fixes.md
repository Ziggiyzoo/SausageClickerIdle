---
title: 'Post-epic fixes for Epic 10'
type: 'chore'
created: '2026-12-27'
status: 'in-progress'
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
