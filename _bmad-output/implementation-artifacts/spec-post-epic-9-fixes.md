---
title: 'Epic 9 post-epic fixes'
type: 'chore'
created: '2026-12-25'
status: 'done'
baseline_commit: 'a52c96084ad0fd4354fd665614a1711fdbf67add'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-9-retro-2026-12-25.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Epic 9 closed with four docs and housekeeping follow-ups from its retrospective: `epics.md` has no "As built" note for Stories 9.1 to 9.6 and its Story 7.6 note still says nothing consumes `timeScale`; the claim-state-machine duplication has no deferred entry; `sprint-status.yaml` still has `epic-9` in progress and three earlier retro items untransitioned; and the command tables need checking against Epic 9.

**Fix list** (orchestrator triage P4, items 1 to 4; retro actions 8, 10 and 12): F1 add "As built" notes for 9.1 to 9.6 to `epics.md` and correct the Story 7.6 `timeScale` note; F2 add a deferred entry `owner: story 10.5` for the duplicated claim flow; F3 set `epic-9` to `done` and move three retro action items as the retro's follow-through table proposes; F4 check `AGENTS.md` "Project commands" and `CLAUDE.md` for Epic 9 command or script renames and change them only if one occurred.

**Approach:** Docs and tracking only, one branch, serving G1 through Epic 9. Every as-built statement is taken from the merged specs and `src/data/balance.ts` and cites its spec, architecture section or GDD decision; nothing is invented.

## Boundaries & Constraints

**Always:** Cite the spec, architecture section or GDD decision for each as-built decision. UK English in prose. Timestamps from `date`. The notes record what changed against the epic text, not a retelling of the story.

**Never:** Change code, tests, config, fixtures, `.github/workflows/`, `SCHEMA_VERSION`, the owner's decisions OD0 to OD17, or acceptance criteria text; act on any "Not on the fix list" item (maintain, budgets, correct-course, rule proposals, TEA review).

</frozen-after-approval>

## Code Map

- `_bmad-output/planning-artifacts/epics.md` -- Epic 9 stories at 2035 to 2255 have no note; Epics 7 and 8 end each story with `**As built (Story X.Y; not an acceptance criterion):**`; Story 7.6's note (line 1828) carries the stale `timeScale` clause.
- `_bmad-output/implementation-artifacts/spec-9-1-*.md` to `spec-9-6-*.md` -- Implementation Notes and Spec Change Log are the source of every decision.
- `src/data/balance.ts` -- current retune and customer keys (`RIVAL_LOCATION_STEP` 2.45, `EVENT_INTERVAL` 105, `CUSTOMER_*`).
- `_bmad-output/implementation-artifacts/deferred-work.md` -- append-only entries with `source_spec`, `summary`, `evidence`, `owner`.
- `_bmad-output/implementation-artifacts/sprint-status.yaml` -- `epic-9`, `last_updated`, action items `epic-3-retro-item-22`, `epic-5-retro-item-39`, `epic-8-retro-item-73`, `epic-9-retro-item-86` and `-88`.
- `AGENTS.md`, `CLAUDE.md`, `package.json`, `Makefile`, `scripts/` -- the command names to check.

## Tasks & Acceptance

**Execution:**
- [x] `_bmad-output/planning-artifacts/epics.md` -- add an As built note after each of Stories 9.1 to 9.6 -- retro action 10
- [x] `_bmad-output/planning-artifacts/epics.md` -- Story 7.6 note: `timeScale` is consumed by customer stay (9.1) and the mini-game host and Sausage Catch (9.3, 9.4) -- stale text
- [x] `_bmad-output/implementation-artifacts/deferred-work.md` -- entry `owner: story 10.5` with the full `source_spec` of the retro report -- retro action 8
- [x] `_bmad-output/implementation-artifacts/sprint-status.yaml` -- `epic-9: done`; items 22 and 39 `done`, item 73 `in-progress`; items 86 and 88 `done`; `last_updated` from `date` -- retro action 12
- [x] `AGENTS.md`, `CLAUDE.md` -- compare the command tables with `package.json`, `Makefile` and `scripts/`; change only on a rename -- fix-list item 4

**Acceptance Criteria:**
- Given `epics.md`, when Stories 9.1 to 9.6 are read, then each ends with an As built note naming the decisions that differ from the epic text, each traceable to its spec.
- Given the Story 7.6 note, when read, then it no longer says nothing consumes `timeScale`.
- Given `deferred-work.md`, when entries owned by `story 10.5` are listed, then the claim-flow duplication entry is among them.
- Given `sprint-status.yaml`, when parsed, then it is valid YAML and `epic-9` is `done`.
- Given the diff against `main`, when read, then only documents change.

## Implementation Notes

Built 2026-12-25 on `agent/post-epic-9` (baseline `a52c960`, the retrospective commit). No code, test, config or fixture file changed, so `SCHEMA_VERSION` stays 4 and `make integration` was not required.

- **F1:** six As built notes added to `epics.md` (one after each of Stories 9.1 to 9.6), each drawn from that story's `spec-9-N-*.md` Implementation Notes and Spec Change Log and checked against `src/data/balance.ts` (`RIVAL_LOCATION_STEP` 2.45, `EVENT_INTERVAL` 105, the `CUSTOMER_*` keys). Decisions recorded: OD13 (share ignores the boost), OD14, OD15 (bands for `activeHeld` and `baseline`), OD16, OD17 (stronger boost kept), the fixed-step host (9.3), the running-clamp score (9.4), the settle narrowing and OD10 (9.6), and the retunes. The Story 7.6 note's `timeScale` clause now says Epic 9 consumes it (customer stay in 9.1, the mini-game session limit in 9.3, Sausage Catch pacing in 9.4; `deferred-work.md` resolved lines).
- **F2:** `deferred-work.md` entry `owner: story 10.5`, `source_spec` the retro report, naming both controllers and the two bug classes fixed twice.
- **F3:** `sprint-status.yaml`: `epic-9` done, `last_updated` from `date`; action items `epic-3-retro-item-22` done (evidence: `scripts/integration.mjs:14` runs `check-release-bundle.mjs dist`, `deploy.yaml:34` too; the `_headers` inline-script half has no evidence, as the retro says), `epic-5-retro-item-39` done (the Epic 9 half, Open Late, was re-owned `unassigned` by Story 9.2 and no `owner: epic 9` entry lacks a `resolved:` line), `epic-8-retro-item-73` in-progress (Customers and Regular Custom now reached by the per-PR harness; `eventExpired` still not counted by the recorder). Items `epic-9-retro-item-86` and `-88` (this work) done. `epic-9-retrospective` was already done. The transitions follow the retro's "Proposed `--set-action-status`" list.
- **F4:** commands checked: `scripts/toolchain-check.sh`, `make lint unit`, `make migrate seed integration`, `npm run sim -- ...`, `npm run sim:nightly`, `npm run test:e2e`, `npm run build`, `npm run fixture:save`, `npm ci`, `scripts/bootstrap.sh`. `package.json` and `Makefile` are unchanged over `cd281c0..954b31d`; the only script change is `scripts/check-release-bundle.mjs` gaining the `__SC_TEST_GAME__` marker (name and invocation unchanged). No change to `AGENTS.md` or `CLAUDE.md`.

## Spec Change Log

## Review Triage Log

**Build's own review (bmad-build step 4, 2026-12-25).** Layers that ran, as independent subagents (general-purpose, Sonnet, high effort): Blind Hunter (8 findings), Edge Case Hunter (7 findings), Verification Gap (2 findings, rows 3 and 4; no gap in a docs-only diff, it checked the figures it could against `balance.ts`, `minigames.ts`, `debug-hooks.ts` and the retro). The Acceptance Auditor is not a layer of bmad-build's review, and the independent `bmad-code-review` pass runs after the PR opens; this section records the build review only. The reviewers read the diff of `a52c960` to the working tree. The 12 rows below group the findings; rows shared by layers appear once.

| # | Layer | Finding | Verdict and disposition |
|---|-------|---------|-------------------------|
| 1 | Blind, Edge | 9.3 note says the `minigame` seed draw is "a saved-state change" while the 9.5 note says the stream was already saved | low, real wording clash. patched (9.3 note says the stream was already saved and needed no schema bump) |
| 2 | Blind | Story 7.6 note has other stale clauses (keyboard shortcuts "nothing reads"; "Epic 9 now consumes" is time-relative) | low, real. patched (keyboard clause names the 9.3 host reading it; timeScale clause names the stories). The sound clause stays, still true |
| 3 | Blind, VG | Item 22 `done` with the `_headers` inline-script half unproven | maybe-false: the retro table says `done` and the fix list names it. kept; owner to confirm in the PR (split the `_headers` half if still wanted) |
| 4 | Blind, Edge, VG | Items 22, 39, 73 moved without a recorded owner confirmation | low: the retro lists them as proposed transitions and the orchestrator's fix list instructs them. kept; owner to confirm in the PR |
| 5 | Blind, Edge | Item 73 stays `in-progress` with `owner: "Epic 9"` while `epic-9` is done | low, real. kept: the retro proposes only the status; the open `eventExpired` entry is already `owner: unassigned`. owner to confirm in the PR |
| 6 | Blind | "Owner to confirm" settle items (PR #97, #102) have no tracked entry | false: they live in the PR comments and the specs' Spec Change Logs since each story; this work adds none |
| 7 | Blind, Edge | Item 84 not transitioned although the entry exists | low, real. patched (item 84 `in-progress`: entry done, helper owned by story 10.5) |
| 8 | Blind | Items 86 and 88 `done` before the PR merges | false as a defect: AGENTS.md has the status land in the same PR so the merge leaves nothing stale |
| 9 | Blind | Spec Change Log and Triage Log empty; verification thin | low, real. patched (this log); the independent review is a later pass |
| 10 | Blind | As built notes are long paragraphs with unsourced figures | low, rejected: Epic 7 and 8 notes are one paragraph each; every figure comes from the cited spec's Implementation Notes (Verification Gap checked the balance values) |
| 11 | Blind | Deferred entry cites line numbers | low, real. patched (cites the `refusal = null` reset and its comment) |
| 12 | Edge | 9.2 note says `takesFreeCustomers` is on "every clicking profile" but `longRun` clicks and does not take them | low, real. patched (names the five profiles) |

## Verification

**Commands:**
- `scripts/toolchain-check.sh` and `make lint unit` -- expected: ok
- `python3 -c "import yaml,sys; yaml.safe_load(open('_bmad-output/implementation-artifacts/sprint-status.yaml'))"` -- expected: no error
- `git diff --stat origin/main...HEAD` -- expected: only `.md`, `.yaml` files
