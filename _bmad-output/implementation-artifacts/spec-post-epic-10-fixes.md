---
title: 'Post-epic fixes for Epic 10'
type: 'chore'
created: '2026-12-27'
status: 'done'
baseline_commit: '3290f10'
route: 'oneshot'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-10-retro-2026-12-27.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** After Epic 10, AGENTS.md still calls the nightly profiles "report-only" and lacks `npm run perf`; `epic-10` is not `done`; two deferred-work entries sit in `owner: unassigned`.

**Fix list** (orchestrator triage P4; the list file is git-ignored, so it is set out here): F1 in AGENTS.md "Project commands", replace "report-only" on the nightly row with wording that the job fails when a profile leaves its regression band; F2 add an `npm run perf` row; F3 `epic-10: done` and `last_updated` in `sprint-status.yaml`; F4 re-own the autosave re-arm and `pageshow`/`persist` entries (`owner: unassigned`) to `owner: phase 2`; F5 check that every command named in the orchestrator's story checks exists.

**Approach:** Apply F1 to F5 as above. No code, test, balance constant or workflow changes. No `SCHEMA_VERSION` change.

</frozen-after-approval>

## Implementation Notes

- F1/F2: `AGENTS.md` lines 174 and 175. The CLAUDE.md project-context block names no commands, so it needed no change.
- F3: `epic-10: done` and `last_updated` from `date`; `epic-10-retrospective` was already `done`.
- F4: `deferred-work.md` autosave re-arm entry (about line 190) and `pageshow`/`persist` entry (about line 558), each with a `re-owned:` line.
- F5: every command exists (`scripts/toolchain-check.sh`, `make lint`, `make unit`, `make integration`, `make migrate seed`, `npm run test:e2e`, `npm run sim`, `npm run sim:nightly`, `npm run perf`). No wrong name found.

## Spec Change Log

- 2026-12-27 (independent review, finding 3): the frozen approach said nothing about stale "report-only" text outside AGENTS.md. `docs/standards/testing.md` lines 73, 75 and 77 still say it, and line 117 says the `npm run perf` job is only proposed although `perf.yaml` exists. Not fixed here (the standard is owner-owned and outside F1 to F5); recorded as a `deferred-work.md` entry `owner: owner decision`. The PR lists this deviation for the owner to confirm.

## Review Triage Log

**Build's own review (one-shot route, 2026-12-27).** Layers that ran: Blind Hunter only, one Sonnet subagent. No Edge Case Hunter, Verification Gap or Acceptance Auditor ran. This was a solo build review, not the independent `bmad-code-review` pass.

| # | Finding | Disposition |
|---|---------|-------------|
| 1 | Phase 2 owner vs "Phase 4" reason on the re-arm entry | patched (`deferred-work.md` autosave re-arm entry, `re-owned:` line now says Phase 2 re-owns to `phase 4` if no consumer) |
| 2 | Field layout and stale 10.1 line in the `pageshow` entry | rejected (low; entries already mix orders, and the older line is history) |
| 3 | "retro item 10" ambiguous | rejected at build; patched after the independent review (finding 12): both entries now cite `epic-10-retro-item-98` |
| 4 | Spec cites git-ignored `.orchestrator/` | rejected at build; patched after the independent review (finding 18): F1 to F5 inlined above |
| 5 | No verification section | rejected (docs only; F5 and checks are in the PR) |
| 6 | Spec status | patched (`done`); `epic-10` done confirmed against every 10-x key being `done` |
| 7 | Stale "report-only" in `nightly.yaml` and `docs/standards/testing.md` | deferred at build; the independent review (finding 3) found no entry existed: entry added, `owner: owner decision` |
| 8 | `npm run perf` row detail | rejected (low; the row follows the fix list wording) |

**Independent review (`bmad-code-review`, 2026-12-27, at `5e0a1fd`).** Layers that ran, as independent subagents (Sonnet, high effort): Blind Hunter, Edge Case Hunter, Verification Gap (no code gaps in a docs-only diff) and Acceptance Auditor (verdict PASS WITH FINDINGS: F1 to F5 implemented, no code, test, balance or workflow edit). Clean per the review: the AGENTS.md diff is only the two Project commands rows, the proposed `ci.yaml` differs only at line 68, `nightly.yaml` only in the two comment lines, items 89 to 100 match the existing shape, the 88 earlier items' parsed values are unchanged. Dispositions are the resolve step's.

| # | Finding | Disposition |
|---|---------|-------------|
| 1 | PR body: `nightly.yaml` block fence glued to `if-no-files-found: ignore` | patched (PR body: fence on its own line, file ends with a newline) |
| 2 | This log said the independent pass had not run | patched (this section) |
| 3 | Stale "report-only" at `docs/standards/testing.md` 73, 75, 77 and the perf line 117; no `deferred-work.md` entry | patched (new entry `owner: owner decision`; Spec Change Log line; PR follow-up lists lines 73, 75, 77 and 117) |
| 4 | PR body: `nightly.yaml` comment is lines 17-18, not 15-16 | patched (PR body and owner comment) |
| 5 | PR body Artefacts count "1 patched" | patched (PR body: 2 patched, rows 1 and 6; 1 deferred; 5 rejected, counted at build) |
| 6 | PR body: "docs tests that pin AGENTS.md text still pass" false | patched (PR body: no behaviour change; `make lint unit` unchanged; checked by reading) |
| 7 | PR body "filled in after the run" placeholder | patched (PR body: CI result and SHA) |
| 8 | `sprint-status.yaml` `action:` text of earlier items rewrapped (whitespace only) | patched (the three rewrapped hunks found in the diff, epic-8-retro-item-67, epic-8-retro-item-71 and epic-9-retro-item-79, reverted; `git diff origin/main` removes only `last_updated`, `epic-10` and `epic-10-retrospective` lines) |
| 9 | Retro "15 not done" of 88 | patched (`epic-10-retro-2026-12-27.md` Previous-retro follow-through: 14) |
| 10 | Item 99 open although F1 to F3 do most of it; PR wording | patched (`sprint-status.yaml` item 99 `in-progress`, with what is left: the stack-depth and commit-WIP process rule; PR wording corrected) |
| 11 | Items 90, 93, 97 "supersedes", "extends" or duplicate wording | patched (`sprint-status.yaml` items 90, 93, 97: tracked here, the older item stays open as the older record) |
| 12 | `deferred-work.md` re-owned lines cite "retro item 10"; field order; `pageshow` reason | patched (both cite `epic-10-retro-item-98`; `owner:` line first in the `pageshow` entry; its reason states the retro rechecked only the autosave re-arm) |
| 13 | Retro line cites for `deferred-work.md` (2044, 2067-68, 2287) shifted | patched (retro A2, A3, follow-through table and item 10 cite entries by title) |
| 14 | Retro line 45 and item 95 counts changed after F4; "249 carry resolved:" | patched (one counting rule and script under the retro's Assumptions; counts as at `3290f10` and after this PR; 248 resolved plus 22 decided-only; same figures in retro item 95, `sprint-status.yaml` item 95 and the PR body) |
| 15 | Retro: #117 merged "after the stories" | patched (between #114 and #115) |
| 16 | Retro A1 `src/core` figures; L1 path; "9 of 10" vs eight | patched (14 files, +409 -17 for `src/core`; 18 files +569 -25 with `src/data`; `src/ui/end-of-slice.test.ts`; eight by the phrase, nine counting 10.8 finding 2) |
| 17 | Retro pre-state "epic-10 in-progress" lacks "before this PR" | patched |
| 18 | Spec lacks `baseline_commit`, context, Spec Change Log; cites git-ignored file | patched (this spec) |
| 19 | Retro rests on git-ignored `.orchestrator` figures | dismissed: the retro's Evidence inventory section already labels them |

Questions: 1 (revert the rewrap) done as finding 8; 2 (autosave re-arm owner) kept at `phase 2` with `phase 4` named as the likely consumer; 3 (counting rule) settled by finding 14.

## Verification

**Commands:**
- `scripts/toolchain-check.sh` and `make lint unit` -- expected: ok
- `git diff --stat origin/main...HEAD` -- expected: only `.md` and `.yaml` files
