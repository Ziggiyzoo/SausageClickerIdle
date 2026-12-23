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

Docs only; no code, test or workflow file changed. Sprint-status closes 11 items; 62, 15, 22 and 39 stay open. The `context` reports are in the local, untracked `.orchestrator/` folder. The 8.1 criterion and rules 59 and 60 use the owner's wording as given.

## Review Triage Log

### Build review

Layers: the `bmad-build` oneshot Blind Hunter only (one subagent, 14 findings; solo, not the independent pass).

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

### Independent review (`bmad-code-review`, PR #87)

Layers that ran: Blind Hunter, Edge Case Hunter, Verification Gap, Acceptance Auditor (four reviewers, sonnet, high). Acceptance Auditor verdict: pass with findings.

- 1 Story 9.1 note said a burst "does not trip the runaway backstop", but `core.step` throws when a whole cap fires at the call's start instant: patched, the note now asks the story to test that case and decide on a same-head check (retro F11).
- 2 Item epic-4-retro-item-32 done with no burst test and the Epic 6 half dropped: patched as a record. The Epic 6 half is retired (Epic 6 is done); the Epic 9 half is carried by the Story 9.1 note.
- 3 Triage log held only the build's review: patched, this section.
- 4 Float entry kept an older "decide before Epic 9" line beside owner story 10.8: patched, marked superseded by the Q7 `decided:` line.
- 5 Stories 10.6 and 10.8 lacked carry notes for re-owned entries: patched, notes added (T4, T8 for 10.6; Q7 Float, T16 for 10.8).
- 6 Story 10.1 note added a procedure the brief did not ask for: patched, pointer and grep kept; labelled owner-requested (guidance Q6).
- 7 T17 line cited a GDD line number and future tense: patched.
- 8 T3 line omitted `ITEM_COST_GROWTH`: patched.
- 9 testing.md wording and ten-slowest command: patched; wiring the budget into the PR template deferred (entry `owner: unassigned`).
- 10 Implementation Notes miscounted re-owns and listed files: patched.
- 11 A1/A2 lines do not cite "all recommended": dismissed, answered earlier.
- 12 T4, T6, T7, T8 stated the move only inside `decided:`: patched, `re-owned:` line each.
- 13 deferred-work `e45.09` in the formatter entry: patched to `e45.08`; the frozen `spec-7-5-number-formatting.md` line is dismissed.
- 14 "to two decimals" wording: dismissed.
- 15 8.1 hard-codes 1 -> 2: dismissed, owner's wording (Q3).
- 16 `sort by at` needs a stable sort: patched, one clause in architecture 6.1.
- Guidance Q2: one GDD sentence (Offline bullet) says the ceiling covers passive absence only and the welcome-back x2 is a separate active reward (item 47 stays done). Q3: item 63 closed on PR #79 (merged), which recorded the owner's "all recommended" on the 46 PR questions (#72-#77). Q5: T9 and T15 re-owned to phase 2, T16 to story 10.8.
- #86 was auto-closed when #85's branch was deleted; this PR (#87) replaces it.
