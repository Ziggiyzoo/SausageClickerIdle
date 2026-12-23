---
title: 'Record the pre-Epic-8 owner decisions and process rules'
type: 'chore'
created: '2026-12-23'
status: 'done'
route: 'oneshot'
review_loop_iteration: 0
context:
  - '{project-root}/.orchestrator/reports/docs-pre-epic-8-brief.md'
  - '{project-root}/.orchestrator/reports/pre8-owner-decisions.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The owner answered the pre-Epic-8 questions on 2026-12-23 ("all recommended"), but the answers live only in `.orchestrator/` notes. Epics 8 to 10 need them in AGENTS.md, epics.md, the architecture, the GDD, the testing standard and deferred-work.md.

**Approach:** Docs only. Write the owner-approved wording for AGENTS.md rules 59 and 60 (sprint items epic-7-retro-item-59 and -60), the epics.md notes for 8.1, 9.1 and 10.1, the outbox ordering note, the Logarithmic example fix, the soft test-time budget, the GDD wake-threshold sentence, and the owner-decision triage in deferred-work.md. Close the sprint-status action items these cover.

## Boundaries & Constraints

**Always:** The owner's wording for rules 59, 60 and the 8.1 criterion is used as given. Every `decided:` or `resolved:` line cites the owner, 2026-12-23, pre-Epic-8 triage, all recommended, with its T or Q number.

**Never:** Change anything under `src/`, `tests/`, `scripts/` or `.github/`; touch deferred-work entries outside the list; set sprint items 62, 15, 22 or 39 to done.

</frozen-after-approval>

## Implementation Notes

Docs only; no code, test or workflow file changed. Files: `AGENTS.md` (two rules), `epics.md` (8.1 criterion, notes, Epic 8 DoD, 9.1 and 10.1 notes, Logarithmic example), `game-architecture.md` 6.1 (outbox ordering), `gdd.md` (wake threshold, Logarithmic example), `sausage-clicker-seed.md`, `docs/standards/testing.md` (test-time budget), `deferred-work.md` (decided/resolved lines, three re-owned to a story, T4/T8 to story 10.6, T6/T7 to unassigned, Q7 entry, T20/T21 record), `sprint-status.yaml` (11 items to done; 62, 15, 22, 39 left open). The `context` reports are in the local, untracked `.orchestrator/` folder. The 8.1 criterion and rules 59 and 60 use the owner's wording as given.

## Review Triage Log

Layers: this was the build's own review, run as the `bmad-build` oneshot Blind Hunter only (one subagent, 14 findings). The independent `bmad-code-review` pass (Blind Hunter, Edge Case Hunter, Verification Gap, Acceptance Auditor) is not part of this build; it runs in the REVIEW stage.

- 1 Logarithmic example lacks "truncated" and the source value: dismissed, out of scope (the brief changes the digits only; `spec-7-5-number-formatting.md` records the truncation).
- 2 Spec cite rule vs A1/A2 lines: dismissed, those lines cite the triage as A1 and A2.
- 3 Re-owning written inside `decided:`: dismissed, each `decided:` line states the move and the `owner:` line changed.
- 4 Triage marked done while entries keep `owner: owner decision`: dismissed, every such entry now has a `decided:` or `resolved:` line, the closure test the brief sets.
- 5 New record is not an entry: dismissed, it is a "Done:" bullet like the file's others.
- 6 Story 10.1 carry incomplete: patched, one sentence points at every `owner: story 10.1` entry.
- 7 No criterion for the `achievementUnlocked` rename: dismissed, the owner approved it as a note (Q6), not a criterion.
- 8 Outbox note not in Story 8.1: dismissed, out of scope.
- 9 8.1 criterion hard-codes version numbers: dismissed, the owner's wording (Q3).
- 10 Terms in rule 59 undefined, no PR template field: dismissed, owner's wording (Q1); a template change is a follow-up for the owner.
- 11 No template for the Review Triage Log: dismissed as above (Q2); this spec now has the log.
- 12 Spec incomplete: patched, notes and log added, `status: done`.
- 13 Budget vague, not wired into AGENTS.md or the template: dismissed, Q11 says "docs PR, testing.md".
- 14 Item 32 asks for an Epic 6 half too: dismissed, the brief names Story 9.1 only; reported as owner-to-confirm.
