# Sprint Change Proposal: the share tail at the end of each location

- **Date:** 2026-12-30
- **Trigger:** the owner's Phase 1 playthrough (Story 10.9 exit, 2026-12-28), recorded in `phase-1-exit-report.md` section 8 and the `deferred-work.md` entry "The last stretch of share before a win is slow" (`owner: owner decision`); GDD D51, which holds Phase 2 stories until this decision is made; `sprint-status.yaml` item `epic-10-retro-item-96-…` (its share-tail part).
- **Mode:** incremental. The two decisions in section 3 are the owner's, given in this session. The owner's standing instruction (2026-12-26: "take the recommended whenever you need to ask a question") was applied to the remaining prompts: each proposal in section 4 was taken as **Approve**, the proposal as **Continue**, and the final approval as **yes**. The owner reviews all of it in this PR.
- **Scope:** Minor. Planning documents change in this PR, and one post-Phase-1 fix carries the code. No done story reopens. No balance constant, save field or harness target changes.

## 1. Issue summary

In the owner's region 1 playthrough the last stretch of each location's share bar felt hard, and the owner used the debug panel's 600 s skip a few times. The agent measured it on the shipped config (seeds 1 to 5, 2026-12-28). A location is won at `WIN_THRESHOLD` 0.95, and share is `you / (you + rival)`. Going from 90% to 95% therefore means doubling income relative to the rival, from 9x to 19x, while the rival still grows. That stretch takes 153, 198, 494 and 587 s of the four `active` locations (33 to 45% of each) and 371, 409 and 840 s of the first three `idle` locations. The bar shows raw share and does not mark 95%, so a player cannot see that the target is 95 rather than 100.

The deferred entry offered four options: (a) keep the shipped values; (b) `WIN_THRESHOLD` 0.90 with `RIVAL_REGION_BASE` 95; (c) 0.80 with 213.75; (d) interface only, with a win marker on the bar. Its recommendation was (c) plus the marker from (d). It also asked the owner whether the slow part came before the win or after it.

**Owner's answers, 2026-12-30:**

- "It started to feel very slow around 92%, but I think that is OK. I think I was expecting more power from some of the lvl 50 upgrades."
- Change: **(d) Marker only.**

So the pace before a win is accepted as designed. What was missing is a visible target. The remark about level 50 is a separate observation about milestone strength, and section 4 (P6) records it for the owner.

Issue type: new requirement from stakeholder feedback (playtest).

## 2. Impact analysis

- **Epic impact:** Epic 10 stays done. One post-Phase-1 fix (`post-phase-1-share-bar-win-marker`, P1) is added after `epic-10-retrospective`, as the post-Epic-9 balance fix was after Epic 9. The Phase 2 epics (P2-E1 to P2-E6) are unchanged and no longer wait on this decision (D51 is met by D53). Regions 2 and 3 are tuned on the shipped rival constants. No epic becomes obsolete, no new epic is needed, and the order stays the same.
- **Story impact:** none reopened. Story 10.2 (share bar) gets a "Changed after Phase 1" note pointing at the fix.
- **Artefact conflicts:**
  - GDD: Win/Loss Conditions, Art Style layout, Development Epics (the D51 paragraph), the decisions index, Open items, and decision-log D53.
  - `epics.md`: UX-DR4, Story 10.2's note, and Open Items row 17.
  - `game-architecture.md` §7.3: the share bar lines.
  - `deferred-work.md`, `sprint-status.yaml` and `phase-1-exit-report.md` section 8.
  - PRD: no conflict. M1 and M2 keep their targets and FR48 is unchanged. UX lives in the GDD and `epics.md` (UX-DR1 to UX-DR9), and there is no separate UX document.
- **Technical impact (in the fix, not this PR):**
  - Code: `src/ui/ShareBar.tsx` and `src/ui/app.css`, plus their tests.
  - Core and config: nothing changes, including `src/data/balance.ts` and the harness. The fix reads `WIN_THRESHOLD` from config. A test config with another threshold moves the marker.
  - **`SCHEMA_VERSION` stays 4:** no saved field changes, and no saved value's range changes.
  - **D34 is not engaged:** no rival, event or curve setting moves, so no before-and-after numbers over seeds 1 to 20 are needed, and the golden report is unchanged.

## 3. Recommended approach

**Direct adjustment:** one small interface fix plus document updates.

- **Rollback:** not relevant, because nothing shipped is wrong.
- **MVP review:** not needed. Phase 1's targets and the Phase 2 scope are unchanged.

Owner decisions in this session:

| # | Question | Decision |
|---|---|---|
| 1 | Which part of the tail was slow: before the win or after it? | Slow from about 92%, before the win, "but I think that is OK"; the owner expected more power from some level-50 upgrades |
| 2 | Which change does this correct-course carry? | (d) Marker only: `WIN_THRESHOLD` 0.95 and `RIVAL_REGION_BASE` 45 stay; the share bar marks the win line |

- **Effort:** low. Documents in this PR. In the fix, one component, its styles and its tests.
- **Risk:** low. Interface only. The label wording changes, so tests that match "Your market share" text need updating in the fix. That is a text change, not a test bound.
- **Timeline:** the fix runs before Phase 2 stories are written, and in any case before the friends' playtest (P2-E6).

## 4. Detailed change proposals (all taken as Approve under the standing instruction)

### P1. Post-Phase-1 fix: share bar win marker (new; `sprint-status.yaml` key `post-phase-1-share-bar-win-marker`, branch `agent/fix/share-bar-win-marker`)

**Serves:** GDD pillar 2 ("Always a visible goal"), FR48, UX-DR4, G1. **WCAG:** 1.1.1, 1.3.1, 1.4.1, 1.4.11, 1.4.10.

Criteria. The fix's spec freezes them and names the test for each.

1. The share bar draws a win line at `WIN_THRESHOLD` of the track's width, read from config, never a literal. With a test config whose threshold is not 0.95, the line moves.
2. While the location is not won, the label names the target as text: "Your market share: 92.3% (win at 95%)". Once it is won (`state.win` set, including at the end of the slice), the label reads "(won)" in place of the target. This text is the line's equivalent (1.1.1, 1.3.1). The progressbar keeps `aria-valuenow` and its name from the label.
3. The figure is rounded **down** to 0.1, so neither the label nor the fill shows the threshold before the win. Today's `Math.round` shows 95.0% for share 0.9496, which has not won, because a win is checked only when income rises. The threshold in the label is formatted the same way.
4. The line does not depend on colour alone:
   - It contrasts at least 3:1 with the track and with the fill (1.4.11).
   - It stays drawn in forced-colors mode with a system colour.
   - It stays in place at 320 px width and at 200% text (1.4.10).
5. The line is static, so the Reduced motion setting is unaffected. The component still re-renders only when the label changes.
6. No core, save, config key or balance value changes. `SCHEMA_VERSION` stays 4, and the harness golden report is byte-identical.

**Tests to name in the spec:**

- Unit tests for the `ShareBar` component (`src/ui/`): line position from config, label before and after the win, rounding down at 0.9496.
- The forced-colors rule in `src/ui/a11y-css.test.ts`.
- End to end (`tests/e2e/play.spec.ts`): the label states the target. `tests/e2e/accessibility.spec.ts` still passes axe.

**Done when:** every criterion is met, `make lint unit`, `integration` and e2e pass, the share-tail deferred entry is resolved, and the GDD, epics and architecture say "as built".

### P2. GDD (`gdd.md`, `decision-log.md`)

- **Win/Loss Conditions, "Win a location":** add "The share bar marks `WIN_THRESHOLD` with a line, and its label names the target until the win **[D53]**."
- **Art Style, Layout:** "the market-share bar across the top" becomes "the market-share bar across the top, with a line at `WIN_THRESHOLD` (D53)".
- **Development Epics, "Before Phase 2 stories [ASSUMPTION D51]":** the paragraph now says the decision is made (D53, owner, 2026-12-30). The rival constants and `WIN_THRESHOLD` stay, the bar marks the win line, and Phase 2 stories no longer wait on it. The Phase 2 balance revisits listed there are unchanged.
- **Decisions index:** add a D53 row.
- **Open items:** item 5 becomes done (D53). Item 6 gains the level-50 milestone remark (P6).
- **Header status:** notes D53.
- **`decision-log.md`:** a new section "Share-tail correct-course (2026-12-30)" with D53, sourced to the owner and this proposal, status Settled. D51's precondition is marked met.

### P3. `epics.md`

- **UX-DR4:** "Share bar is `role="progressbar"` with `aria-valuenow` and a numeric label." becomes "… and a numeric label, and marks the win line at `WIN_THRESHOLD` with the target named in the label (D53; post-Phase-1 fix)."
- **Story 10.2:** a "Changed after Phase 1" note after its criteria points at the fix and D53. It is not an acceptance criterion of 10.2.
- **Open Items:** new row 17, "The share tail before a win", decided 2026-12-30 (D53).

### P4. Architecture (`game-architecture.md` §7.3)

Both share bar lines (Rendering, and "As built (Story 10.1)") gain the following. The share bar draws a static win line at `WIN_THRESHOLD` from config, and rounds its figure down to 0.1 so it never shows the threshold before a win. Its label names the target until the win. The fix is planned and adds its own "As built" note.

### P5. Tracking (`deferred-work.md`, `sprint-status.yaml`, `phase-1-exit-report.md`)

- **The share-tail entry:**
  - Gains a `decided:` line with the owner's answers and option (d).
  - Re-owned to `fix share-bar-win-marker`, which resolves it.
- **`sprint-status.yaml`:**
  - `post-phase-1-share-bar-win-marker: backlog` after `epic-10-retrospective`.
  - Item 96's text records that the share tail is decided (D53). The item stays open for its other proposals.
- **`phase-1-exit-report.md` section 8:** the owner's answer of 2026-12-30.

### P6. The level-50 remark (`deferred-work.md`, new entry, `owner: owner decision`)

The owner expected more power from "some of the lvl 50 upgrades". Level 50 is a Small milestone: x`MILESTONE_SMALL` (1.25) to that item only. 100 is the first Big (x3). The item list shows no milestone at all, so a player cannot see what a level gives before buying it.

Options:

1. Show each item's next milestone and its multiplier in the item list. This is interface only, and pacing is unchanged.
2. Make milestones stronger, for example a larger `MILESTONE_SMALL` or a tier at multiples of 50. That shortens every region, so the rival would need a retune. Milestone multipliers are the owner's setting (D34), and this needs numbers over seeds 1 to 20.
3. No change.

**Recommended:** (1), and revisit (2) only if the friends' playtest says the same, because the felt pace is accepted (decision 1). Nothing is built until the owner decides. The decision belongs before the P2-E1 stories, which add items 5 to 8 to the same list.

## 5. Implementation handoff

| Who | What | Done when |
|---|---|---|
| Agent, this PR (`agent/docs/share-tail-correct-course`) | P2 to P6 document edits, this proposal | Owner approves and merges the PR |
| Developer agent, post-Phase-1 fix (`agent/fix/share-bar-win-marker`) | P1, through `bmad-build` with its independent review | Every P1 criterion is met and tested, the deferred entry is resolved, the documents say "as built", and the owner approves |
| Owner | Merge this PR. Decide P6 before the P2-E1 stories. Optionally look at the marker on the release build | — |

**Success criteria:**

- A player can see where a location is won.
- The bar never shows the target reached before the win.
- No pacing, save or harness result changes.
- D51's precondition is closed, so Phase 2 story writing can start once the PRD's Phase 2 update is done.

## Checklist record

| Item | Status | Note |
|---|---|---|
| 1.1 Trigger | Done | Story 10.9 exit playthrough; deferred entry; D51 |
| 1.2 Problem | Done | New requirement from playtest feedback; the target is invisible, and the pace is accepted |
| 1.3 Evidence | Done | Measurements of 2026-12-28; owner's answers of 2026-12-30 |
| 2.1 Current epic | N/A | Epic 10 is done and stays done |
| 2.2 Epic changes | Done | One post-Phase-1 fix key; no epic scope change |
| 2.3 Future epics | Done | P2-E1 to P2-E6 are unchanged and unblocked (D51 met) |
| 2.4 Obsolete or new epics | N/A | None |
| 2.5 Order | N/A | Unchanged; the fix runs before Phase 2 stories |
| 3.1 PRD | N/A | M1 to M4 and FR48 unchanged |
| 3.2 Architecture | Done | §7.3 (P4) |
| 3.3 UI/UX | Done | UX-DR4, GDD layout, P1 accessibility criteria |
| 3.4 Other artefacts | Done | Tracking files (P5). Test strategy is unchanged and the fix adds tests. CI and deploy are unchanged |
| 4.1 Direct adjustment | Viable | Effort low, risk low |
| 4.2 Rollback | Not viable | Nothing to revert |
| 4.3 MVP review | Not viable | Not needed |
| 4.4 Path | Done | Option 1, direct adjustment |
| 5.1 to 5.5 | Done | Sections 1 to 5 |
| 6.1, 6.2 Review | Done | — |
| 6.3 Approval | Done | Taken under the standing instruction; the owner approves by reviewing and merging this PR |
| 6.4 Sprint status | Done | P5 |
| 6.5 Handoff | Done | Section 5 |
