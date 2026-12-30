# Input reconciliation: PRD Phase 2 update

Independent review of `_bmad-output/planning-artifacts/prd.md` as committed in 0890ef0 on `agent/docs/prd-phase-2`, against the eight inputs named in the review brief. The reviewer worked read-only and wrote only this file.

## How to read this review

The PRD is thin by owner decision D24: the GDD wins on conflict, `epics.md` numbers the FRs, and the PRD holds product type, goals, scope, two to four success metrics with methods, NFRs, out of scope and open questions. Thinness is therefore not a finding. A finding is source content that the PRD drops where a downstream reader needs it, states wrongly, or contradicts, or a PRD claim that no source supports.

Severity is judged by how far the gap would mislead the epics workflow, the architecture update or the owner:

- **High:** a reader acting on the PRD would make a wrong plan or skip a gate.
- **Medium:** a target, rule or obligation would be built or measured differently from the source, or a standard is not met as written.
- **Low:** wording, a citation, or an omission the GDD or epics already cover for anyone who reads them.

Each finding quotes the PRD and the source. Findings are numbered within their section and counted once, in the section where they fit best; later sections cross-refer instead of repeating them.

**Totals: 1 high, 5 medium, 21 low.**

## 1. GDD v0.5 (`gdds/gdd-SausageClickerIdle-2026-12-11/gdd.md`)

The goals G1 to G3 match the GDD's project goals word for word in substance. Every Scope row names a GDD section that exists. M5's band (86,400 to 172,800 s on `mixed`) matches GDD line 430 and the Success Metrics row at line 794. C2's `OFFLINE_RATE_MAX` of 1.0 matches D42.

**GDD-1 (medium). M6 widens the profiles two targets are measured on, and drops the Ascend delay.**
PRD M6 target: "Pass for `idle`, `active` and `baseline` on seeds 1 to 5, on nominal bounds", applied to every target in the row, including "dimension 2's region 1 within `DIM2_REGION1_RATIO` of dimension 1's for each twist".
GDD line 432: "every location of regions 2 and 3 is won by `idle` within `LOCATION_MAX_SECONDS`". GDD line 434: "dimension 2's region 1 takes at most `DIM2_REGION1_RATIO` (0.5) of dimension 1's region-1 time for `active`, with an Ascend delay of 0 and measured for each twist". Only the stall rule (line 431) names all three profiles.
Read literally, M6 asks `idle` and `baseline` to halve region 1 in dimension 2 and asks `active` and `baseline` to meet an idle-only ceiling. Test design and the P2-E3 tuning work would set up targets the GDD never asked for, and D52(5) gives the reason the delay matters: "A target that names no twist or delay cannot be measured." The PRD keeps "for each twist" but loses "at Ascend delay 0". Suggested fix: name the profile per target, or say "each target on the profiles the GDD names (Balance harness)", and restore the delay.

**GDD-2 (medium). Level-1000 reachability is dropped, though Phase 2 is the first phase that can test it.**
PRD Scope row 1 promises "items 5 to 8 and their level-1000 signature effects". Nothing in the metrics, NFRs or open questions says whether level 1000 is reachable.
GDD line 412, Number Balancing targets: "level-1000 milestones reachable on at least the cheapest items late in a long run". `epics.md` Open Item 8: "Not testable until later regions exist; retune `ITEM_COST_GROWTH` or milestone values before it goes live." (status Open). The deferred entry re-owned by Story 8.3 measured it: "level 1000 (and Thousand Island, the Huge tier) is out of reach at 1.0735". A second owner-decision entry asks whether Thousand Island covers items 5 to 8 (see DEF-2).
"Before it goes live" is the hosted friends' build that P2-E6 ships, and regions 2 and 3 are the "later regions". The epics workflow will add four signature effects that, on today's numbers, no player can reach, with no target to catch it. Suggested fix: an open question owned by the owner and P2-E1, or a line in M6 naming the target and whether it is a Phase 2 gate.

**GDD-3 (low). The offline cap after Long Weekend is misstated.**
PRD Performance: "Long Weekend raises the offline cap from 8 h to as much as 24 h" [A3].
`src/core/state/derive.ts` lines 162 to 164 compute the cap as `(OFFLINE_CAP_HOURS + BEFORE_YOU_GO_CAP_HOURS * boost) * 3600 + nightShift.capBonusSeconds(night)`. With the shipped `src/data/balance.ts` (`OFFLINE_CAP_HOURS` 8, `BEFORE_YOU_GO_CAP_HOURS` 4, `MINIGAME_REWARD_CAP` 0.8, `NIGHT_SHIFT_MAX_LEVEL` 5, `NIGHT_SHIFT_CAP_STEP_HOURS` 1) the Phase 1 cap already reaches about 16.2 h, and GDD line 319 adds `PT_LONG_WEEKEND_HOURS` (1 h) over 16 levels, so the largest cap is about 32.2 h, not 24 h. The run log shows the 24 h figure came from 8 + 16. Architecture section 8 says the settle cost does not grow with the gap, so the NFR3 bound is unaffected in practice, which keeps this low; but a test written from A3 would test the wrong cap. Suggested fix: state A3 as "the largest cap the config allows, every offline source at its maximum" without a number, or give 32.2 h with its derivation.

**GDD-4 (low). Dimension currency's source loses the qualifier that closed the investor leak.**
PRD Scope row 2: "Dimension currency from Shares earned in the dimension".
GDD line 358: "`sharesEarnedThisDimension` counts Shares from conquered locations only, never from a customer reward (D52)". GDD line 227 repeats it for the investor. Both GDD reviewers found this leak (D52 reason (1)). The row cites D52, so a careful reader recovers it, but the wording reads as the leak. Suggested fix: "from Shares earned at conquered locations in the dimension".

**GDD-5 (low). The Ascend confirmation's content is incomplete.**
PRD Accessibility: "Ascend asks for confirmation, listing what resets, what is kept and the payout, and can be cancelled (3.3.4, D40)".
D52(2): "Ascend clears an unclaimed welcome-back record, and its confirmation warns about it". The PRD also calls it "the dimension-complete dialog and its confirmation" in Scope row 2, which places the confirmation on the dialog rather than on Ascend (GDD line 381 unlocks Ascend on the dialog and the Dimension tab). Suggested fix: add the welcome-back warning and cite D52.

**GDD-6 (low). Three Phase 2 accessibility rules from the GDD are not in the PRD's Phase 2 list.**
The PRD's list of Phase 2 accessibility additions omits: Condiment Timing under Reduced motion (the GDD keeps the marker moving; the PRD names only the Relaxed timing setting); the rival spy staying until served under the Customers wait timing level, GDD line 246, "under the Customers wait timing level it stays until served or dismissed (D36)", which is the 2.2.1 Timing Adjustable route for a new timed element; and the twist card stating each effect "with its numbers". NFR4 covers 2.2.1 in principle, so the spy is low, but it is the one new timed element in Phase 2 and the list reads as complete.

**GDD-7 (low). Out of scope loses "never in the web build".**
PRD: "Deferred: mobile, ads and real money (Phase 4)".
GDD line 809: "Not in the web build: ads and real-money purchases." The PRD wording can be read as ads arriving in the website in Phase 4. Suggested fix: "Deferred: mobile (Phase 4), with ads and real money only in a mobile build; never in the web build."

**GDD-8 (low). GDD open item 7 is not carried into the open questions.**
GDD line 884: "Owner confirmations still open from before this update: the 2026-12-18 `counterFactor` retune (Rival events), Close forfeiting the welcome-back x2 (Story 10.5, Customers) and the post-Epic-9 balance fix numbers (D31)." The PRD's open questions cover GDD items 2 and 6 only. Close forfeiting the x2 sits next to D52(2), where Ascend clears the same record, so P2-E2 inherits an unconfirmed rule.

**GDD-9 (low). OQ6 assigns ownership the GDD does not give.**
PRD OQ6: "Owned by the Phase 2 epics named there."
GDD line 883 names an epic for one item only: "the permanent-tree prices against `DIM2_REGION1_RATIO` in P2-E3 (D50)". The others cite D51, and `deferred-work.md` line 2088 gives the nightly band design `owner: owner decision`. Suggested fix: name the owner per item (P2-E3 for tree prices, owner decision for the nightly bands and Cut-throat, and so on).

**GDD-10 (low). The Phase 2 exit is used but never defined.**
PRD: "Each is due at the Phase 2 exit, which P2-E6 runs."
GDD line 797, Success Metrics: "Phase 2 exit | The harness passes the Phase 2 targets including the first dimension; the hosted build is live; the friends' playtest has run, with feedback returned as Copy diagnostics plus the four questions". The phase map gives the same exit (see section 3). The metrics M5 to M8 depend on it; one sentence would carry it.

**GDD-11 (low). Qualitative intent beyond G1's two questions is absent.**
G1's "is the loop fun, and does it last to the first dimension?" is kept in M8, which is the core intent. Not carried: the twist card's one-line premise and "Twists are where the tone's absurdity starts to climb"; the tier-up dialog carrying the rival chain's story; the owner's Phase 1 remark that the end of the share bar felt hard (see SCT-1). A thin PRD may leave tone to the GDD, so this is recorded for completeness only.

## 2. Decision log (`decision-log.md`)

Every decision the PRD cites exists and says what the PRD uses it for: D4, D5, D10, D13, D24, D34, D35, D37, D38 to D53. PR #124's description lists D52(1), D52(2), D42 and D39 as "the ones most worth checking", so OQ2's pointer is correct. D53 is an owner decision, not a standing-instruction one, and the PRD keeps that distinction (intro cites D38 to D53; the assumptions index limits the standing instruction to D38 to D52). GDD-1 and GDD-4 above are decision-log findings as well (D52(5) and D52(1)).

**DEC-1 (low). Scope row 3 cites D5 for both placeholder milestones; the dimension-3 placeholder is D46.**
PRD row 3: "the dimension-2 and dimension-3 milestones shown as placeholders", decisions "D5, D42, D43".
D5: "Dimension-2 content unlock in Phase 2 shows a placeholder until Order Memory ships in Phase 3." The dimension-3 milestone placeholder comes from D46 (PR #124: "placeholders for Order Memory and the dimension-3 milestone"). Add D46.

**DEC-2 (low). The Epic column presents proposed epics as settled.**
GDD line 763 lists P2-E1 to P2-E6 as "(proposed, D13)". The PRD's Epic column gives them without the qualifier. The epics workflow is free to split or merge them; saying so avoids a reader treating the mapping as fixed.

**DEC-3 (low). D38's handling of a Phase 1 save is not mentioned where save compatibility is.**
PRD Security: "A friend's save loads in every later build through migrations". D38 (PR #124 summary): "a Phase 1 end-of-slice save gets Move on and re-scores the 1.4 record". That is the one Phase 1 save behaviour Phase 2 changes, and the owner's own Phase 1 save is the first one it applies to. One clause would carry it.

## 3. Phase map, Phase 2 (`docs/design/sausage-clicker-phase-map.md`)

Every Phase 2 item in the phase map appears in the PRD's Scope table:

| Phase map item | PRD Scope row |
|---|---|
| Regions 2 and 3 (High Street, Seaside) | Regions 2 and 3 |
| Items 5 to 8 and signature effects | Regions 2 and 3 |
| Dimension prestige (Ascend at the end of region 3) | Dimension prestige |
| Permanent tree and Auto-buy | Permanent tree and Auto-buy |
| Twists (Vegan, Cut-throat) | Twists |
| Condiment Timing and the Arcade tab | Condiment Timing and the Arcade |
| Investor and rival spy | Investor and rival spy |
| Hosted test build and friends' playtest | Hosted test build and friends' playtest |

The phase map's exit ("Hosted build live; friends' playtest run; feedback gathered via copy diagnostics") is not stated in the PRD; that is counted once, as GDD-10.

**MAP-1 (low). Row 1 puts every Phase 2 hand-made achievement in P2-E1, though three depend on later epics.**
PRD row 1: "the Phase 2 hand-made achievements", epic P2-E1.
GDD line 533: "Sell Up and Ship Out | First Ascend" needs P2-E2. Perfect Condiment needs Condiment Timing (GDD line 275) and Spy Who Loved Me needs the rival spy, both P2-E5. The `epics.md` stub has the same grouping, so the PRD inherits it, but the Scope table is where the epics workflow will look. Suggested fix: "region achievements (Stand Up Comic, By the Seaside, Fry Day Feeling); each other achievement ships with the feature it counts".

## 4. Phase 1 exit report (`phase-1-exit-report.md`), sections 1 and 8

M1 to M3 results match verdicts E1 and E2, and M4's wording ("it seemed quite fun", checklist reported as a whole, keyboard-only run not reported) matches E6 and the owner's report of 2026-12-28.

**EXIT-1 (high). The PRD declares Phase 1 done and exited, while the owner items that gate the exit are open.**
PRD Scope: "Phase 1, the core-loop slice (region 1 only): done. It exited on 2026-12-27 (`phase-1-exit-report.md`). One post-Phase-1 fix remains". The metrics heading is "Phase 1 (met)".
Exit report section 1: E6 is "OWNER: playthrough reported done and fun (owner, 2026-12-28); keyboard-only run not reported". Section 8, "Other owner items", lists O1 "iPhone SE (3rd generation), Safari checklist: cold load, 10-minute session, recalibrate `CPU_THROTTLE_RATE`, saves survive reload, background return, 320 px layout", O2 "Screen-reader pass for every screen and the Story 10.6 listening checks", and O3, O4, O5 and O7, all unticked. `sprint-status.yaml` action `epic-10-retro-item-100` is still `status: open`: "Owner manual items gating the Phase 1 exit (OD4): ... C15 keyboard-only run not reported), iPhone SE checklist O1, screen-reader pass O2, O3-O5, O7; then start the later phase". `epics.md` NFR1: "the owner checks a real phone at Phase 1 exit". 2026-12-27 is the date the agent ran the report, not an exit.
This matters most for P2-E6. The hosted build is the first one other people play, and its real-phone performance (NFR1, O1, O3, O4) and screen-reader behaviour (NFR4, O2) have never been checked. A reader of the PRD, including the epics workflow and the owner, is told nothing is outstanding apart from the share-bar marker. Suggested fix: say Phase 1's agent-measured criteria passed on 2026-12-27 and its owner items O1 to O5, O7 and C15 are open; make O1 and O2 preconditions of P2-E6 (or of Phase 2 stories, as item 100 says); rename "Phase 1 (met)" to "Phase 1 (exit record)" with M4 marked as reported, not met.

**EXIT-2 (low). M8 is recorded in a different place from the other Phase 2 metrics.**
PRD M8: "recorded in the P2-E6 exit PR"; M5 and M7: "recorded in the Phase 2 exit report". Phase 1 kept its owner verdict in the exit report (section 8). One place for all four avoids an owner verdict that lives only in a PR description.

## 5. `epics.md` (Overview goals, NFR1 to NFR13, Later phases)

The FR numbering claim holds: Phase 1 is FR1 to FR48 plus FR37a, and no FR49 exists yet. NFR4 includes axe on every tab, which supports the PRD's "same axe checks as every other tab". The UX source statement ("taken from the GDD ... and architecture section 16") matches `epics.md`. The Later phases stub lists P2-E1 to P2-E6 as the PRD does. Level-1000 (Open Item 8) is counted under GDD-2, and NFR1's phone check under EXIT-1.

**EPICS-1 (low). "NFR9 to NFR13 ... unchanged" tells the epics workflow not to touch NFR10, which lists Phase 1 targets only.**
PRD: "Determinism, balance, testing, portability and language: NFR7 and NFR9 to NFR13 in `epics.md`, unchanged."
`epics.md` NFR10 lists "first location win in the active profile's range, first region complete range, stall ratio at most 3x the previous comparable stage, dividends ... across every location of a region except its first and last". Phase 2 adds the D50 targets, which M6 carries. Suggested fix: "NFR10 gains the Phase 2 targets in M6".

**EPICS-2 (low). The PRD says epics cite G1 to G3, but `epics.md` still carries the old wording.**
PRD: "These are the GDD's project goals, unchanged. Epics cite them as G1 to G3." The `epics.md` Overview still states G1 in its Phase 1 form, without "then Phase 2 hosted" and "whether it lasts to the first dimension". The PRD is right against the GDD; the note is that the epics workflow has to refresh the Overview, and nothing in the PRD says so.

## 6. Share-tail sprint change proposal (`sprint-change-proposal-2026-12-30-share-tail.md`)

The PRD reflects the outcome correctly: D53 is cited, the post-Phase-1 fix `post-phase-1-share-bar-win-marker` is named, and the proposal's own checklist found no PRD conflict.

**SCT-1 (low). The fix's sequencing and the "tuned on unchanged constants" premise are dropped.**
PRD: "One post-Phase-1 fix remains: the share bar's win marker (D53, `post-phase-1-share-bar-win-marker`)."
Proposal line 55: "the fix runs before Phase 2 stories are written, and in any case before the friends' playtest (P2-E6)". Line 25: "Regions 2 and 3 are tuned on the shipped rival constants." Neither is in the PRD. The first is an ordering constraint for sprint planning; the second explains why C1 and M6 assume the rival knobs stay where they are (D34).

**SCT-2 (low). OQ1 does not carry P6's link to the friends' playtest.**
PRD OQ1: "An owner decision before the P2-E1 stories, which add items 5 to 8 to the same list". Proposal P6 offers option 1, "Show each item's next milestone and its multiplier in the item list. This is interface only, and pacing is unchanged", and option 2, stronger milestones, which "shortens every region, so the rival would need a retune". The deferred entry recommends option 1 and revisiting option 2 only if the friends' playtest repeats the remark. Without that, OQ1 reads as a pure balance question, and option 2 would collide with M6 and C1.

## 7. `deferred-work.md` (Phase 2 and owner-decision entries)

About a dozen entries are owned by `phase 2` or `P2-E2`: the autosave re-arm, payload groups for the dimension and permanent tree each bumping `schemaVersion`, saved boundary checks for the Auto-buy boundary, the `pageshow` and persist retry, `locationAt` throwing beyond the defined regions, Fish Friday, the Franchise wipe at Ascend, `DIMENSION_SCOPE_KEYS`, Night Shift reachability, the monotonic conquered count, `familyCounts`, and digit keys beyond nine rows. Fish Friday and Night Shift reachability are in OQ6. The level-50 entry is OQ1. The Thousand Island entry is counted under GDD-2.

**DEF-1 (low). The PRD gives the epics workflow no pointer to the entries owned by `phase 2` and `P2-E2`.**
AGENTS.md: "a story build reads the entries owned by its story before it starts". Entries owned by a phase or an epic are read only if someone re-owns them to a story when the stories are written, and `sprint-status.yaml` action item 98 ("carry watches into Phase 2") is the only other reminder. Several touch PRD NFRs directly: the schema-bump entries (Security), the saved Auto-buy boundary checks (save import validation) and the persist retry (friends' saves surviving). One sentence under Functional requirements would cover it.

**DEF-2 (low). Owner-decision entries that the friends' playtest will surface are not in the open questions.**
Thousand Island for items 5 to 8 (line 1578: "Decide whether later regions add them when they ship", `owner: owner decision`) is counted under GDD-2. Not carried: `AUTO_COUNTER_RATE` ("Whether it should be stronger", owner decision), the Sausage Catch keyboard-only top band (owner decision; C15 was not reported, and Condiment Timing's keyboard design faces the same question), and the before-you-go offer placement ("a player who never opens that tab never sees the offer", owner decision). Each is a thing friends will meet in the hosted build. OQ3 (playtest set-up) is the natural home for a pointer.

## 8. Standards and data rules

`planning.md`, `security.md`, `accessibility-web.md`, and the "Data" rules in `/etc/claude-code/CLAUDE.md` (the repository is public).

What holds: M5 to M8 each state what is measured, a target, when (the Phase 2 exit, with the owner setting any date), how it is measured and who collects it. ASVS 5.0.0 Level 2 and the architecture's section 15 are cited correctly. The save-import rule matches the GDD's Security bullet. "No debug panel and no secrets" matches the release build rule.

**STD-1 (medium). The counter-metrics have no measurement method, and the Success metrics section carries ten rows.**
`planning.md`: the Success Metrics section holds two to four metrics, each stating what is measured, the target with a date or release, and how it is measured and who collects it; a metric without a method is incomplete.
PRD C1: "Phase 1's region-1 targets (M1 to M3) still pass on a new game in the Phase 2 config, with the investor and rival spy in play (D34, D50)." No harness profile, no run (per-PR or exit), no collector. PRD C2: "The effective offline rate stays at or below `OFFLINE_RATE_MAX` (1.0, D42)." That is the clamp D42 builds into the code, so it is a constraint that holds by construction, not an outcome anyone measures. The section also holds M1 to M4 alongside M5 to M8 and C1 to C2. Suggested fix: give C1 its method (the harness region-1 targets on the Phase 2 config, `integration` check, collected by CI); move C2 to NFRs as a rule with a unit test; keep the Phase 1 table but under a heading outside "Success metrics" or marked as record, so the section's live count is four.

**STD-2 (medium). Condiment Timing conflicts with adopted-by-default 2.1.3, and no set-aside is recorded.**
`accessibility-web.md` adopts "2.1.3 Keyboard (No Exception)" by default: all functionality operable by keyboard without specific timings for individual keystrokes. "An adopted-by-default criterion may be set aside for a story only with a reason recorded in the story and the PR."
PRD: "Condiment Timing plays with one key or one tap". GDD line 272: "the player stops it with a click, a tap, Space or Enter", scored by distance from a moving sweet spot, which is a timed keystroke by design. The PRD records only the 1.1.1 exception (D37, D45). The same gap exists for Sausage Catch in Phase 1 (`epics.md` claims 2.1.3 for keyboard play), so this is inherited, but Condiment Timing is the plainest case. The reason is available (the game is optional and the free reward is always offered, as D37 says for 1.1.1). Suggested fix: record 2.1.3 as set aside for the reward mini-games, with that reason, next to the 1.1.1 exception, so P2-E5's story and PR carry it.

**STD-3 (medium). Committing a friend's diagnostics text does not follow "use synthetic data".**
`/etc/claude-code/CLAUDE.md`, Data: "Never put real secrets, credentials or personal data in code, tests, fixtures, commits, pull request text or CI output. Use synthetic data. On public repos, CI logs are public."
PRD Privacy: "a diagnostics text is committed only after checking that it holds nothing personal." `src/app/diagnostics.ts` builds the text from `gameVersion`, `schemaVersion`, `configHash`, `userAgent` (up to 300 characters), `debugUsed`, `highWater`, `savedAt`, `errors` and a full `saveExport`. A user agent string with save timestamps, tied to "Friend A", is device and activity data about a real person; a check for "nothing personal" will pass it, because nothing in it looks like a name. The rest of the Privacy bullet (pseudonyms, no names, contact details or raw messages) is right. Suggested fix: no friend's diagnostics text is committed; the exit report records only derived fields (game version, dimension and region reached, a yes or no on errors), and any fixture built from a friend's save is regenerated synthetically.

**STD-4 (low). The `SCHEMA_VERSION` sentence is narrower than AGENTS.md.**
PRD: "Every story that changes what a save holds bumps `SCHEMA_VERSION` as `AGENTS.md` sets out."
AGENTS.md: a story that changes what a save holds "or what a saved value may be (a lowered cap or `maxLevel`, a raised cost or growth, a changed band fraction, a location added after a region's last) states in its spec and PR whether `SCHEMA_VERSION` bumps, and why", with the migration step and the new version's fixture in the same PR. P2-E3 tunes `PT_*` prices and P2-E1 adds locations after region 1's last, both value-range changes. Since the PRD defers to AGENTS.md, replacing "bumps" with "states whether `SCHEMA_VERSION` bumps, and why" is enough.

## Verified with no finding

- All eight phase-map Phase 2 items are in Scope (section 3).
- Decision IDs D4, D5, D10, D13, D24, D34, D35, D37 and D38 to D53 exist and match their uses, apart from DEC-1.
- M7's "At least 3 of the friends the owner invites (D10)" matches D10.
- OQ2's "listed in PR #124" holds: the PR names D52(1), D52(2), D42 and D39.
- OQ5 quotes GDD open item 2 ("before any release") correctly.
- The `mixed` region-1 game clock (2,400 s) and M5's wall-clock band are measured on different clocks, so M5 and C1 do not pull against each other.
- Architecture sections 9.3, 15 and 16 exist and say what the PRD cites them for.
