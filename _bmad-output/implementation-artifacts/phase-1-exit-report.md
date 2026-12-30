# Phase 1 exit report (Story 10.9)

Run on 2026-12-27 by the Story 10.9 build agent, on branch `agent/story/10-9-phase-1-exit-verification` (stacked on Story 10.8), config hash `8227a6e59144ae7e`, game 0.1.0, Node v26.14.0. Nothing in `src/data` or the economy moved (OD2), so the golden report is unchanged and `SCHEMA_VERSION` stays 4.

Verdicts: **PASS** means the agent measured it and it meets the criterion. **FAIL** means it was measured and does not. **OWNER** means only the owner can settle it (OD4) and the agent has not ticked it.

## 1. Exit verdicts

| # | Criterion (source) | Verdict | Evidence |
|---|---|---|---|
| E1 | `idle`, `active`, `baseline` pass first location win, first region complete, stall detection and dividend band on nominal bounds, no `pass (tolerance)` (Story 10.9 AC 1; D35; phase map; PRD M1 to M3) | PASS | section 2 |
| E2 | `move-on-delay` passes and no stage marked `requiredAtPhase1Exit` is `not-yet-available` (H-1) | PASS | section 2: `--phase-exit` run, overall verdict pass; `src/sim/phase-1-exit.test.ts` |
| E3 | Events cost meets D33 (mean 0.5 to 1.5% over seeds 1 to 20, no seed above 4%) | PASS | mean 0.98%, worst 3.37% (seed 13) |
| E4 | `mixed` and `longAbsence` inside their regression bands | PASS | section 3 |
| E5 | All unit and end-to-end tests pass, and the save round-trip and migration tests pass | PASS | section 4 |
| E6 | Full internal playthrough of region 1, with the keyboard-only Sausage Catch run (PRD M4; D37) | OWNER: playthrough reported done and fun (owner, 2026-12-28); keyboard-only run not reported | section 8, "Owner's playthrough report" |
| E7 | Cited ASVS and WCAG IDs checked against ASVS 5.0.0 and WCAG 2.2 (Open Item 11) | PASS (agent-checked, one-off, owner to confirm) | section 5: 25 ASVS and 41 WCAG IDs, no mismatch; the lookup is not committed |
| E8 | Deferred open items listed for the owner | PASS | section 6 |
| E9 | GDD, architecture and epics match the as-built behaviour | PASS (agent-checked, one-off, owner to confirm) | section 7; the 52-constant GDD against `balance.ts` comparison is not committed (deferred entry) |

No criterion failed. Nothing needed an owner decision to pass (no `pass (tolerance)`, no exception recorded).

Margins the owner may want to know about (all inside the nominal bounds, none a failure):

- `idle` first location win is 1,719 to 1,787 s against a nominal ceiling of 1,800 s: seed 5 is 12.5 s (0.7%) under it.
- The events cost worst case is 3.37% (seed 13) against the 4% cap, and the `activeHeld` stall ratio reaches 2.50 against 3.
- `active` first region complete is 3,697 to 3,802 s against a nominal floor of 3,600 s: the shortest seed is 96.7 s (2.7%) over it.
- `idle` dividend share is 0.1206 to 0.1210 and `active` 0.1173 to 0.1203, against a floor of 0.1 (the band is 0.1 to 0.4).

## 2. Harness (`npm run sim -- --phase 1 --profile idle,active,baseline,activeHeld --seeds 1-5`, 15.7 s)

The per-PR run and the same run with `--phase-exit` both give **Overall verdict: pass**, every row `pass`, none `pass (tolerance)`. The only `not-yet-available` rows are `milestone-1000-reachable` (needs later regions, Open Item 8, not required at exit, not a Phase 1 gate).

| Profile | First location win (s), nominal | First region complete (s), nominal | Stall ratio (at most 3) | Dividend share, nominal 0.1 to 0.4 | Other |
|---|---|---|---|---|---|
| `idle` | 1,719.46 to 1,787.49, 300 to 1,800 | 8,963.38 to 9,096.60, 3,600 to 21,600 | 1.361 to 1.408 | 0.1206 to 0.1210 | `location-attainable` 2,929.99 to 2,989.35 s (at most 5,400); first purchase 0 s |
| `active` | 377.45 to 392.35, 300 to 900 | 3,696.66 to 3,801.81, 3,600 to 10,800 | 1.789 to 1.898 | 0.1173 to 0.1203 | first purchase 0.625 s (at most 60) |
| `baseline` | same as `active` (OD15: no ads or entitlements in Phase 1) | same | same | same | same |
| `activeHeld` | n/a (held profile has no timing targets) | n/a | 1.830 to 2.500 | n/a | `move-on-delay` 0.992 to 1.307 (at least 0.9) |

Required stages (`stageDefs`): `firstPurchase`, `incomeCurve`, `location`, `region`, `dividend` are reached by every run, and `moveOn` by every `activeHeld` run. `src/sim/phase-1-exit.test.ts` asserts all of this on the shipped config in exit mode on the CI profile set, and `src/sim/region-1-{idle,active,baseline}.test.ts` hold nominal bounds with no tolerance pass on seeds 1 to 20.

Before and after: this story changes no file under `src/data` or any economy code, so the harness summary is the same on the base (Story 10.8) and here. `make integration` compares with the golden report: see section 4.

## 3. Events cost and nightly profiles

- Events cost (D33), `src/sim/region-1-events-cost.test.ts` passes (34 s). Recomputed over seeds 1 to 20: mean **0.981%**, worst **3.37%** (seed 13), best -0.13%. Per seed: 1.25, -0.08, 1.28, 1.11, 1.02, 0.57, 1.07, 1.34, 1.67, 0.99, 0.78, 0.28, 3.37, 0.95, 0.79, 1.04, 0.86, 0.17, 1.29, -0.13.
- `npm run sim:nightly` (8.3 s) exits 0, **Overall verdict: pass**. Game-clock region 1 time: `mixed` 2,400 s on all five seeds (band 1,800 to 3,000), `longAbsence` 3,035.47 to 3,109.07 s (band 2,270 to 3,890). End income per second: `mixed` 698,625 to 1,388,860 (band 523,000 to 1,740,000), `longAbsence` 173,992 to 452,257 (band 130,000 to 566,000). `src/sim/nightly-bands.test.ts` passes.

## 4. CI suites

Local timings on this VM (the sandbox, 5 cores, not a CI runner):

| Check | Result | Time (soft budget) |
|---|---|---|
| `scripts/toolchain-check.sh` | ok | under 1 s |
| `make lint unit` | pass: 182 files, 4,239 tests (including `src/sim/phase-1-exit.test.ts`, 5 tests, about 17 s) | 171 s (120 s) |
| Save round-trip and migration tests | pass: `src/core/save`, `src/core/save/migrations`, `src/sim/save-fixtures.test.ts`, `src/sim/shipped-save.test.ts`: 13 files, 256 tests | in `make unit` |
| `npm run test:e2e` | pass: 546 tests | 326 s (5.4 min; 90 s) |
| `make integration` | pass (build, release-bundle scan, smoke, 546 e2e, harness Overall verdict pass); compared with the golden report: same config hash, all 339 metric rows change 0 or n/a | 342 s (5.7 min; 120 s) |

The `make lint unit` figure is over the soft budget by the same margin Story 10.8 recorded (168 s); this story adds one 17 s file that runs in a parallel worker. The existing deferred entry on the `make lint unit` time (owner decision) already covers it. `npm run test:e2e` (326 s against its 90 s soft budget) and `make integration` (342 s against 120 s) are over budget by the same margins as Story 10.8 recorded (326 s and 343 s); this story adds no e2e test, and the budgets are an owner decision already raised there.

## 5. ASVS 5.0.0 and WCAG 2.2 ID check (Open Item 11)

Method: the requirement text of ASVS v5.0.0 was fetched from `OWASP/ASVS` (tag `v5.0.0`, `5.0/en`) and the success criteria list from `https://www.w3.org/TR/WCAG22/`. Every ID cited in `epics.md`, the PRD, GDD, decision log, architecture, test design, `docs/standards/`, `docs/proposed-ci/public/_headers`, the Story and sprint change proposal files, and the code comments under `src` and `tests` was looked up and its requirement compared with the use the citation makes.

**ASVS (25 distinct IDs, all exist in 5.0.0, all at Level 1 or 2 so inside the Level 2 target, all fit their use):** 1.3.2 (no `eval`), 1.5.2 (deserialising untrusted data: save import), 2.1.1 (documented validation rules), 2.2.1 (input validated against an expected structure and limits: refused buys, saves, clocks), 2.2.3 (related data items reasonable), 2.3.2 (business logic limits: click cap, offline caps), 2.4.1 (anti-automation: click cap), 3.2.2 (text rendered as text), 3.4.1, 3.4.3, 3.4.4, 3.4.5, 3.4.6 (HSTS, CSP, nosniff, Referrer-Policy and `frame-ancestors` in `public/_headers`), 5.2.1 (file size) and 5.2.2 (file type and content: import), 12.2.1 (TLS), 13.4.2 (debug off in production), 14.2.3 and 14.3.3 (no sensitive data to untrusted parties or in browser storage), 15.1.2 (dependency inventory), 15.2.3 (production holds only what it needs), 15.3.5 (type checks), 15.3.6 (prototype pollution), 16.5.1 (generic error message) and 16.5.3 (fail gracefully). The chapter titles in architecture section 15 (V1 to V17) and the chapter lists in NFR6 and the test design match the 5.0.0 chapter names and numbering.

**WCAG (41 distinct IDs, all exist in WCAG 2.2, every one named for the criterion the citation means):** the adopted-by-default AAA set in `accessibility-web.md` (1.4.6, 2.1.3, 2.2.6, 2.4.9, 2.4.10, 2.4.12, 2.4.13, 2.5.5, 3.1.3, 3.1.4, 3.2.5, 3.3.6, 3.3.9, with their WCAG 2.2 titles) and the not-applicable pair 1.2.6 and 1.2.8; and the criteria cited by stories (1.1.1, 1.3.1, 1.3.3, 1.4.1, 1.4.3, 1.4.4, 1.4.10, 1.4.11, 1.4.12, 2.1.1, 2.1.2, 2.1.4, 2.2.1, 2.2.2, 2.3.3, 2.4.3, 2.4.6, 2.4.7, 2.5.3, 2.5.8, 3.3.1, 3.3.2, 3.3.3, 3.3.7, 4.1.2, 4.1.3). No document cites 4.1.1 (removed in 2.2). No ASVS ID was written where a WCAG one was meant, or the reverse (checked where both use the same number, for example 2.2.1 and 3.3.1).

**Mismatches: none** (every ID exists and is named for the requirement the citation means). Nothing was corrected in the documents. The one inconsistency, the `V2.2.1` notation, and the loose 14.2.3 fit are listed below for the owner, not corrected: the standards files are the owner's and the reading is not in doubt.

Notes for the owner (no change made, none is an error):

1. `docs/standards/security.md` writes the example ID as `V2.2.1` and two code comments (`src/core/rng/index.ts`, `src/core/big/codec.ts`) cite "ASVS V2.2.1". ASVS 5.0.0 numbers requirements `2.2.1` (the long form is `v5.0.0-2.2.1`); `V2` is the chapter. The reading is unambiguous, so it is left (the standards files are the owner's).
2. 14.2.3 on Story 7.6 (settings and copy diagnostics) is a loose fit: the diagnostics copy sends nothing to a third party, so it holds trivially.

## 6. Deferred open items for the owner

**Placeholder balance values and targets** (all placeholders the owner tunes or confirms; none changed here):

- `INCOME_CURVE_FIRST_PURCHASE_S` 60 s and `LOCATION_MAX_SECONDS` 5,400 s (`location-attainable`, D23): placeholder bounds. Measured: first purchase 0 to 0.625 s; slowest location 2,989 s.
- The nightly regression bands (`regression-region-complete`, `regression-end-income`): owner placeholders, the range over seeds 1 to 5 widened by 25%. Design readings in the `deferred-work.md` entry (re-owned to `owner decision`).
- `AUTO_COUNTER_RATE` 2 and `CUSTOMER_WEIGHT_CRITIC`/`CUSTOMER_WEIGHT_BULK` 50/50 (Open Items 2 and 3, "Decided (placeholder)").
- Food critic bigger reward: `CUSTOMER_CRITIC_BIG_MULTIPLIER` 3.5 makes a `bad` score pay exactly the free x2 (the `deferred-work.md` entry from the balance fix; owner-only, D34).
- `milestone-1000-reachable` has no producer in Phase 1 (Open Item 8: retune `ITEM_COST_GROWTH` or milestone values before it goes live).
- Not Today, Chippy cannot unlock inside Phase 1 (Open Item 12, accepted; tested by setup).

**The test phone:** iPhone SE (3rd generation), Safari (Open Item 7). The 10.8 checklist is owner items O1 and O2 below; the proxy throttle (`CPU_THROTTLE_RATE`, 4x) is recalibrated from it.

**Open Items 9 to 14** (`epics.md`):

| # | Item | State at this exit |
|---|---|---|
| 9 | PRD with 4 headline metrics (thin PRD) | Decided. M1 to M3 PASS here; M4 (playthrough and fun verdict) is the owner's, E6 |
| 10 | Assumptions D4, D6, D8 to D24 | Decided (owner confirmed all, 2026-12-12) |
| 11 | ASVS and WCAG IDs checked | Checked here, no mismatch (section 5). Owner to close |
| 12 | Not Today, Chippy needs 50 countered events | Decided (tested by setup, revisited at playtest): the owner may look at it in C18 |
| 13 | Rival soft-lock | Decided (D23 ceiling and `location-attainable`); PASS, slowest location 2,989 s of 5,400 |
| 14 | Dividend band feasibility | Met: 0.117 to 0.121 on seeds 1 to 5 (band 0.1 to 0.4). Owner to close |

**Other `deferred-work.md` entries:** 419 entries (counted as the lines starting `- source_spec:`; 418 at the build head and one added by the independent review's finding 15), of which 249 have a `resolved:` line. No entry is still owned by a Story 10.x or by `epic 10`. Open at this exit, counted as entries with no `resolved:` or `decided:` line, by the last `owner:` line: 86 `unassigned`, 51 `owner decision` (three re-owned to `owner decision` by this story's build, for the owner: Float in the Till revisit, `mixed` pacing, nightly band design), 3 `phase 2`, 4 `P2-E2`, 2 `phase 3`, 1 `phase 4` and 1 `unassigned (for TEA test review)`. The Story 6.2 `performance.now` through sleep entry is now `owner decision` (owner item O4).

## 7. Documents updated to the as-built behaviour

Stories 10.1 to 10.8 and the balance fix updated the GDD, architecture and epics as they went (each has an "As built" paragraph). A check of the GDD's balance-constants tables against `src/data/balance.ts` (every constant the GDD tables name: 52 values) found them equal. The residual gaps found and closed here (as-built facts only, no requirement changed):

| File | Change |
|---|---|
| `_bmad-output/planning-artifacts/game-architecture.md` section 7.3 (Story 10.2 paragraph) | The live regions "with no `role="status"`" line says that is how they were first built and that Story 10.6 made every one a `role="status"` `LiveRegion` |
| `game-architecture.md` section 9.4 (import and export) | Export and import sit in the Settings tab while a game runs (Story 10.3), on the page under the shell otherwise (was "under the placeholder shell") |
| `game-architecture.md` section 7.3 (Story 10.3 paragraph) | The welcome-back offer moved into the welcome-back dialog in Story 10.5 |
| `gdd.md` Settings list (UI section) | Adds the keyboard shortcuts switch (D20), built in Story 10.4 |
| `gdd.md` Balance harness | Records the Phase 1 exit result for the dividend band and the tolerance rule |
| `epics.md` Open Items 11 and 14, Story 10.9 | Open Item 11 and 14 results; Story 10.9 "As built" paragraph |
| `epics.md` Stories 10.1 and 10.2 | "As built" pointers to the architecture paragraphs and specs (they had none) |
| `game-architecture.md` section 12 (testing) and the targets paragraph | Names `src/sim/phase-1-exit.test.ts`; `move-on-delay` no longer "waits for Epic 5" |

A GDD-versus-`balance.ts` constants comparison was a one-off script and is not committed (a docs-versus-config test is recorded as a deferred entry). Nothing here looks like a requirement change. Historic text that is still right for its time (the Story 10.8 Epic 7 notes about a "placeholder shell", the sprint change proposals naming "Story 10.8's playthrough") was left alone.

## 8. Owner checklists (not ticked by the agent, OD4)

### Playthrough of region 1 (E6, PRD M4)

Play region 1 from a fresh game to the end-of-slice screen on the release build (`npm run build && npm run preview`, or the hosted build). Tick each item when you have played it, and write a pacing line (too slow, about right, too fast, and where). Reference timings from the harness for `active`: first location about 6.3 to 6.5 min, region about 1.03 to 1.06 h; `idle`: first location about 29 to 30 min, region about 2.5 h.

| # | Tab or feature | Tick | Pacing note |
|---|---|---|---|
| C1 | Map tab: locations, won, current, locked, Move on | [ ] | |
| C2 | Upgrades tab: dividends per conquered location, Night Shift (hours of income) | [ ] | |
| C3 | Shares tab: Shares held, Franchise tree purchases | [ ] | |
| C4 | Achievements tab: list, hidden achievements shown as "Hidden achievement" until unlocked | [ ] | |
| C5 | Settings tab: number format, buy amount, reduced motion, sound, Timing, keyboard shortcuts, export, import, backups, Copy diagnostics | [ ] | |
| C6 | Click Grill Master, the click cap, the share bar | [ ] | |
| C7 | Items, milestones (three tiers), signature effects | [ ] | |
| C8 | Rival events and counters | [ ] | |
| C9 | Winning a location, Move on, dominance reward | [ ] | |
| C10 | Dividends and location prestige | [ ] | |
| C11 | Shares and the Franchise tree | [ ] | |
| C12 | **Float in the Till revisit** (deferred entry; D-Q7 keeps it as built): does one level winning the next location on arrival feel right, or should the gift be bounded or reshaped? Measured at Float 40 on seeds 1 to 5: `idle` ends region 1 with one Float in the Till level and one Franchise Handbook level, `activeHeld` with one Float level. | [ ] | |
| C13 | Customers: Food critic and Bulk order, the free reward and the bigger reward through Sausage Catch | [ ] | |
| C14 | Sausage Catch with mouse or touch | [ ] | |
| C15 | **Sausage Catch keyboard-only run (arrow keys only, no Space; optionally a second run with Space for Action):** play at least five games. Note the best band you reach and whether the top band (score 22) is reachable. Story 9.4 review question 1: with perfect foresight one lane per 800 ms reaches the top band on 20% of seeds, 2 lanes 90%, so a keyboard-only player needs 2.5 to 4 presses a second with no misses, or a held arrow slide. D37 keeps the controls unchanged. Reachable? ______ | [ ] | |
| C16 | Offline: leave for a few minutes and return: welcome-back dialog, x2 through Sausage Catch, the before-you-go boost, Night Shift | [ ] | |
| C17 | **`mixed` offline pacing judgement** (deferred entry; D22): `mixed` finishes region 1 in 2,400 s of game time against `active` 3,697 to 3,802 s (about 35 to 37% sooner), because the long absence credits far more than the play before it. Too generous? Levers if so: `OFFLINE_RATE`, `OFFLINE_CAP_HOURS`, `BEFORE_YOU_GO_*`, `MINIGAME_REWARD_CAP` | [ ] | |
| C18 | Achievements features: bulk buy unlock (and the buy amount control), auto-counter unlock (Not Today, Chippy needs 50 countered events, Open Item 12), generated families | [ ] | |
| C19 | Saves: autosave and reload, export then import, the three backups | [ ] | |
| C20 | Number formats (Named, Scientific, Logarithmic) | [ ] | |
| C21 | End of region 1: the region-complete achievement, the end-of-slice screen, keep playing the won location, reload shows the screen again | [ ] | |
| C22 | Keyboard-only play of a whole location (Tab order, Space or Enter on Grill Master, digits and `B`, Move on) | [ ] | |
| C23 | Reduced motion and the Timing setting (Relaxed, Customers wait) | [ ] | |
| C24 | **Fun verdict (PRD M4):** is the loop fun? "it seemed quite fun" (owner, 2026-12-28; tick to confirm) | [ ] | |

### Owner's playthrough report (2026-12-28)

Reported by the owner in conversation, recorded here by the agent. The table above stays unticked: the owner reported the playthrough as a whole, not item by item (OD4).

- **Fun verdict (C24):** "it seemed quite fun".
- **Pacing:** reaching the last 90 to 100% of the share bar felt hard; the owner used the debug panel's 600 s skip a few times, so the felt pace was faster than an unaided run.
- **Not reported:** the keyboard-only Sausage Catch run (C15) and its top-band question.

The agent measured the tail on the shipped config (seeds 1 to 5, payback bot, share read at each decision). A location is won at `WIN_THRESHOLD` 0.95, and the bar shows raw share with no mark at 95%. Going from 90% to 95% needs income relative to the rival to double (9x to 19x) while the rival still grows, so it takes a third to nearly half of each location:

| Profile | Seconds from arrival to 50% / 90% / win, locations 1 to 4 | 90% to win, seconds (share of the location) |
|---|---|---|
| `active` | 218/233/386, 221/394/592, 227/601/1095, 291/1094/1682 | 153 (40%), 198 (33%), 494 (45%), 587 (35%) |
| `idle` | 833/1379/1750, 973/1738/2148, 1063/2117/2957 | 371 (21%), 409 (19%), 840 (28%) |

`idle` location 4 is left out: it arrives with share already above 90% (Float in the Till). The options and the agent's recommendation are in the `deferred-work.md` entry "the last stretch of share before a win", owned by the owner (D34 makes the rival knobs the owner's).

**Owner's answer (2026-12-30):** "It started to feel very slow around 92%, but I think that is OK. I think I was expecting more power from some of the lvl 50 upgrades." The slow part was before the win, and its pace is accepted. The owner chose option (d), marker only: the share bar marks the win line at `WIN_THRESHOLD` and its label names the target, with no constant changed (GDD D53, `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-30-share-tail.md`). The fix is `post-phase-1-share-bar-win-marker`. The level-50 remark is a new `deferred-work.md` entry for an owner decision.

**Owner's answer on C17 (2026-12-30):** asked whether `mixed` offline pacing is too generous, the owner said "I think it is fine for now". No offline lever moves. The answer is recorded in the `deferred-work.md` entry and in the PRD (open question 2); the table above stays unticked (OD4).

**Owner's answers on the open items (2026-12-30):** Phase 2 may start before C15, O1 to O5 and O7 run (PRD open question 1). The owner had no iPhone SE and asked about automating the checks with browser tests and emulators; what emulation can and cannot cover is in PRD open question 7. The owner then said they will find an iPhone SE to test on, so it stays the test phone, and O1, O3 and the phone half of O4 run on it before the hosted build. The rows below stay unticked.

### Other owner items still open

| # | Item | Where | Tick |
|---|---|---|---|
| O1 | iPhone SE (3rd generation), Safari checklist: cold load, 10-minute session, recalibrate `CPU_THROTTLE_RATE`, saves survive reload, background return, 320 px layout | Story 10.8 spec, "iPhone SE (3rd generation), Safari: owner checklist", and PR #115 | [ ] |
| O2 | Screen-reader pass for every screen and the Story 10.6 listening checks | PR #113, Accessibility section (merged) and `spec-10-6-accessibility-pass.md` AC 10 | [ ] |
| O3 | A late-region save and Move on on the phone (the 10-minute perf session never reaches Move on; `deferred-work.md` Story 10.8 note) | with O1: load a save from late in region 1, win a location and press Move on | [ ] |
| O4 | `performance.now` through device sleep on desktop Chromium, desktop Firefox and the iPhone SE (architecture 7.4 and 8.3; `deferred-work.md` Story 6.2 entry) | with O1 | [ ] |
| O5 | Confirm the owner-to-confirm readings recorded in the specs of Stories 10.1 to 10.9 and the PR descriptions | PRs #108 to #115 | [ ] |
| O6 | Add the scheduled perf job proposed in PR #115 ("Workflow changes needed"), if wanted | PR #115 | [ ] |
| O7 | Close Open Items 11 and 14 in `epics.md`; decide the nightly band design (`deferred-work.md`) and whether a `bad` Food critic score should still beat the free reward (`CUSTOMER_CRITIC_BIG_MULTIPLIER`, owner-only, D34) | this report, section 6 | [ ] |

### Owner-to-confirm readings of this story (O5)

1. `make integration` runs the CI profile set without `--phase-exit`, so it cannot enforce the exit rules (H-1). The unit test `src/sim/phase-1-exit.test.ts` plus a recorded `--phase-exit` CLI run stand in for the acceptance criterion's "`make integration` passes the exit rules". Enforcing it in `make integration` would change the golden report's `meta`. Recommended: accept the substitute. Accepting keeps the code.
2. There is no D35 exception mechanism, so the exit test allows no `pass (tolerance)`. Recommended: accept for Phase 1; an owner exception is recorded by changing the test in a PR the owner approves. Accepting keeps the code.
3. Dated as-built harness results stay in the GDD and architecture (they go stale at the next balance change). Recommended: keep; the report holds the numbers. Accepting keeps the code.
