# Polish review (Finalize step 5)

Run on 2026-12-30 with `bmad-review lenses=structure,prose` on `prd.md`, after the reviewer-gate fixes. Each lens ran as its own subagent. Prose ran after the structure edits had been applied, with the structure findings passed in.

## Editorial Structure

Model: Strategic/Context (Pyramid). Before the pass the PRD was 3,137 words (Phase 1 PRD on `main`: 497).

14 recommendations and 4 PRESERVE rows. All 14 were accepted under the owner's standing instruction (take the recommended option), keeping D24's thin form:

1. QUESTION on D24 thinness: kept thin. The CONDENSE and CUT rows below were applied instead of rewording the intro.
2. MERGE: Phase 1 material from Scope, Success metrics and open question 1 is now one "Phase 1 status" section after the requirements.
3. MOVE: the run-log pointer moved to the frontmatter (`run_log:`). A status line under the intro names the exit gates and the decisions to check first.
4. CONDENSE: M6's target now points to the GDD's Balance harness Phase 2 targets instead of copying them. The copy had drifted once already.
5. MERGE and CUT: the `DIM2_REGION1_RATIO` note moved into open question 5. The repeated after-Ascend sentence was cut.
6. MOVE: Out of scope now comes straight after Scope.
7. CONDENSE: each open question ends with *Decides:* and *By:*, and the questions are ordered by deadline.
8. CONDENSE: open question 5 now points to GDD open items 6 and 7 instead of listing them.
9. CONDENSE: the metrics table gained a "Due and role" column (gate or value review).
10. CUT: the `SCHEMA_VERSION` bullet is replaced by a pointer to the `AGENTS.md` save-change rule.
11. CUT: the duplicate "GDD D38 to D52" assumptions entry.
12. MOVE: "Counter-metrics" is now an H3 heading.
13. MOVE: the G1 refresh instruction sits with the other instructions for the epics workflow.
14. MERGE: the D38 Move on detail moved into the Regions 2 and 3 row.

PRESERVE (kept as they were): the Scope table, the accessibility sub-bullets, the privacy bullet, and assumptions A1 to A4.

## Editorial Prose

22 rows and 7 minor fixes. All were applied, wording only: no decision ID, constant, number or path changed. Three of them fixed meaning, not just style:

- The "Not in Phase 2" list read as if it excluded the permanent tree. It now matches the GDD: Auto-buy never buys Night Shift, Franchise or permanent-tree levels.
- "Seed" is now named with its path, so it can't be confused with the harness seeds.
- Open question 7 now says "1 to 2 days of wall-clock time", not "of play".
