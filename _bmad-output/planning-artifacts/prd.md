---
title: 'Sausage Clicker: Product Requirements (Phases 1 and 2)'
product_type: website
status: final
created: 2026-12-12
updated: 2026-12-30
requirements_source: _bmad-output/planning-artifacts/gdds/gdd-SausageClickerIdle-2026-12-11/gdd.md
run_log: _bmad-output/planning-artifacts/prds/prd-SausageClickerIdle-2026-12-30/
---

# Sausage Clicker: Product Requirements

This PRD is deliberately thin (owner decision D24, 2026-12-12). It exists because `docs/standards/planning.md` requires one. The GDD holds the requirements and design, `epics.md` numbers them as FRs, and the design seed (`docs/design/sausage-clicker-seed.md`) and the phase map fix the scope. Where this file and the GDD differ, the GDD wins and this file is corrected. Tone, voice and feel are left to the GDD.

**Status (2026-12-30):** Phase 2 is in scope: eight features across epics P2-E1 to P2-E6, from GDD v0.5 and decisions D38 to D53. The Phase 2 exit needs M5 and M6 to pass, the hosted build to be live and the friends' playtest to have run. Phase 2 stories may start before the owner's Phase 1 checks run (open question 1). All 13 open questions are answered (2026-12-30). The static host (question 13) is Cloudflare Pages, set up ahead of P2-E6 so friends can play the Phase 1 build.

## Product type

`website`: a browser game for desktop and mobile web. The Phase 2 hosted test build is the same static website as Phase 1's build. Accessibility follows `docs/standards/accessibility-web.md`.

## Goals

These are the GDD's project goals, unchanged. Epics cite them as G1 to G3.

- **G1** Ship a functional test build (Phase 1, then Phase 2 hosted) that tells the owner whether the loop is fun and whether it lasts to the first dimension.
- **G2** Keep the whole economy modelled by a headless balance harness, so every balance change is checked before a human plays it.
- **G3** Keep the option of a mobile release open (Phase 4) without a backend or telemetry.

## Scope

Phase 1, region 1 only, is built. Its open checks are under "Phase 1 status".

**Phase 2, "through the first dimension": in scope now.** It covers the phase map's Phase 2 list, specified in the GDD v0.5 sections named below. Each feature serves a goal, and Phase 2 FRs trace to a feature here. The Epic column is a proposal (D13); the phase map does not name epics.

| Feature | What it adds | GDD section | Decisions | Epic | Goal |
|---|---|---|---|---|---|
| Regions 2 and 3 | High Street (Stand) and Seaside Promenade (Van) with their locations and rivals, items 5 to 8 and their level-1000 signature effects, the region tier-up, Move on for a save left at Phase 1's end-of-slice screen, and the region achievements | Locations and rival names; Items by region; Region tier-up; Meta-Progression | D38, D39 | P2-E1 | G1 |
| Dimension prestige | Ascend from the final location of region 3 (`dimensionUnlockRegion` = 3), the dimension-complete dialog and its confirmation, Dimension currency from the Shares earned in the dimension (not counting Shares from customer rewards, D52), the Dimension tab, the first-Ascend achievement (Sell Up and Ship Out) and the dimensions-completed achievements | Ascend; Meta-Progression | D4, D40, D41, D52 | P2-E2 | G1 |
| Permanent tree and Auto-buy | Brand Recognition, Sleeping Partner, Long Weekend and Auto-buy, the `OFFLINE_RATE_MAX` clamp, and the dimension-2 and dimension-3 milestones shown as placeholders | Upgrade Trees; Automation Systems | D5, D42, D43, D46 | P2-E3 | G1 |
| Twists | Vegan and Cut-throat, one picked at each Ascend, each lasting one dimension | Twist choice | D44 | P2-E4 | G1 |
| Condiment Timing and the Arcade | A second mini-game, the player's choice of mini-game on every reward route, an Arcade tab for free play that pays nothing, and the Perfect Condiment achievement | Mini-games | D45, D46 | P2-E5 | G1 |
| Investor and rival spy | Two new customer types, in every region including region 1, and the Spy Who Loved Me achievement | Customers | D47, D48, D52 | P2-E5 | G1 |
| Phase 2 harness | Each epic extends the harness for what it adds: the Phase 2 bot policy (Ascend, tree, twist, mini-game choice) and the Phase 2 targets | Balance harness | D50 | Every epic | G2 |
| Hosted test build and friends' playtest | The release deploy serving the Phase 2 config, the game version in Settings and Copy diagnostics, saves that load in every later build, and feedback through Copy diagnostics plus D49's four questions and M8's fifth | Platform-Specific Details | D49 | P2-E6 | G1, G3 |

Achievements ship with the feature they count.

## Out of scope

- **Never (every phase):** backend, accounts, cloud saves, multiplayer, leaderboards, telemetry. Ads and real money never appear in the web build.
- **Deferred:** mobile, with its ads and real money (Phase 4); art and audio (Phase 5); challenge runs (Phase 6).
- **Not in Phase 2:** regions 4 and later, generated regions, Order Memory and the street performer (placeholders only), Phase 3 twists and generated twist combinations, rival scaling by dimension (D41), a "no twist" option, Auto-buy while offline, Auto-buy for Night Shift, Franchise or permanent-tree levels, and permanent-tree quality-of-life (QoL) unlocks other than Auto-buy (D43).

The GDD's Out of Scope section is the full list.

## Success metrics

Besides the gate metrics below, the Phase 2 exit, run by P2-E6, needs the hosted build to be live and the friends' playtest to have run (GDD Success Metrics, "Phase 2 exit"). M7 and M8 feed the owner's value review (`docs/standards/planning.md`), and the owner decides what a miss changes. No calendar date is set; the owner sets any date. Every result goes in the Phase 2 exit report, `_bmad-output/implementation-artifacts/phase-2-exit-report.md`, which the P2-E6 build writes.

### Phase 2 headline metrics

| # | Metric | Target | Due and role | How measured, and who collects it |
|---|---|---|---|---|
| M5 | Wall-clock time from a new game to the Ascend unlock, for a player who plays in sessions with long breaks | 86,400 to 172,800 s (1 to 2 days) on the `mixed` profile, seeds 1 to 5 (D50) (A1) | Phase 2 exit; gate | The harness `mixed` profile in the nightly run (`npm run sim:nightly`), collected by CI, and in the Phase 2 exit run. Friends' answers on how long it took are a self-reported check only: the save does not record when the game started |
| M6 | The Phase 2 harness targets (D50) | Every Phase 2 target in the GDD's Balance harness section passes, seeds 1 to 5 on nominal bounds (A1). A `pass (tolerance)` needs an owner decision (D35) | Phase 2 exit; gate | The harness CLI in the `integration` check, collected by CI, and the Phase 2 exit run |
| M7 | Friends who reach the Ascend unlock in the hosted build | At least 3 of the friends the owner invites (D10) | Phase 2 exit; value review | The owner, from each friend's Copy diagnostics (dimension and region reached) and answers. The exit report records the count |
| M8 | The owner's verdict on G1: is the loop fun, and does it last to the first dimension? | Fun: at least 4 in 5 of the friends who answer say the game is fun, and each friend who says it is not fun says why (owner, 2026-12-30). Lasts: yes, in the owner's judgement | Phase 2 exit; value review | The owner, from the friends' answers to the four questions (D49): how far they got and how long it took, the slowest stretch, what was unclear, and whether they would keep playing. M8 adds a fifth, "Was it fun? If not, why not?" (open question 8). The exit report records the count of yes answers to the fifth question, every reason given for a no, with reasons about the look listed apart (open question 9), the owner's yes or no on lasting, and a summary of the answers |

Content after the Ascend is checked only by the harness (M6) in Phase 2.

### Counter-metrics (do not optimise)

- **C1 Region 1 keeps its pace.** Phase 1's region-1 targets (M1 to M3) still pass on a new game in the Phase 2 config, with the investor and rival spy in play (D34, D50). Measured by the harness region-1 targets in the `integration` check on the Phase 2 config, collected by CI. This stops M5 being met by speeding up region 1 or by letting customers pay more.
- **C2 Offline share on `mixed`.** C2 is offline Cash (Cash earned while away, from the before-you-go boost or from the welcome-back x2) as a share of all Cash earned up to the Ascend unlock on `mixed`, seeds 1 to 5. Measured from the harness report's `offline` section in the nightly run, collected by CI, and recorded in the exit report. No threshold is set (A4). `mixed` includes 8-hour absences, so raising offline income is the cheapest way to move M5 into its band. A change that moves M5 that way goes to the owner with before-and-after figures. The owner judged the current offline pacing fine for now (C17, open question 2).

The GDD's Success Metrics section lists further supporting measures.

## Functional requirements

- **Phase 1:** FR1 to FR48 and FR37a, in the `epics.md` Requirements Inventory, each citing a GDD section and a goal above.
- **FR29 (G1):** Autosave immediately after a successful welcome-back, before-you-go or customer reward claim (free serve or mini-game), in addition to the scheduled and lifecycle saves in the Requirements Inventory.
- **Phase 2:** numbered from FR49 by `bmad-create-epics-and-stories`, which derives them from the GDD's Phase 2 sections. Each cites its GDD section, a feature in the Scope table and a goal. UX requirements come from the GDD and from section 16 of the architecture, as in Phase 1, since no UX document exists.
- The epics workflow refreshes G1's wording in the `epics.md` Overview, and re-owns each `deferred-work.md` entry owned by `phase 2` or `P2-E2` to the story that must read it.

## Non-functional requirements

- **Accessibility:** WCAG 2.2 A and AA plus the adopted-by-default criteria, per `docs/standards/accessibility-web.md` (NFR4 and NFR5 in `epics.md`). Phase 2 adds:
  - Condiment Timing plays with one key or one tap, announces each attempt's points and the final band, slows under the Relaxed timing setting, and honours Reduced motion. Non-visual play is a recorded 1.1.1 exception, as for Sausage Catch (D37, D45). Condiment Timing is an exception to 2.1.3 Keyboard (No Exception), one of the adopted-by-default criteria (owner, 2026-12-30), for D37's reason: the mini-game is optional and the free reward is always offered. The P2-E5 story records the reason, as the standard requires.
  - Under the Customers wait setting, the rival spy waits until it is served or dismissed (2.2.1; D36, D48).
  - Ascend asks for confirmation. The confirmation lists what resets, what is kept and the payout, warns that an unclaimed welcome-back will be lost (D52), and can be cancelled (3.3.4, D40).
  - The twist choice is a modal dialog that moves focus into it and returns focus on cancel (2.4.3), and states each twist's effect in text with its numbers (1.4.1, D40).
  - The tier-up and dimension-complete dialogs are announced (4.1.3) and reachable by keyboard (2.1.1). Hearing them in a screen reader is part of the open owner pass O2.
  - The Dimension and Arcade tabs get the same axe checks as every other tab.
- **Security:** OWASP ASVS 5.0.0 Level 2, per `docs/standards/security.md`, with the chapters NFR6 lists (architecture section 15). Phase 2 adds:
  - Save import validates every new field (dimension number, twist id, permanent-tree levels, Dimension currency, the Auto-buy switch) and rejects the whole import if any field fails.
  - The hosted build ships no debug panel and no secrets.
  - A friend's save loads in every later build through migrations, and an older build refuses a newer save (architecture 9.3). Save changes follow the `AGENTS.md` save-change rule.
- **Privacy:** the game sends nothing (NFR8). Friends send feedback by hand through a channel the owner chooses (D49). The repository is public, so friends' names, contact details and raw messages never go into the repository, PRs or CI output. A friend's Copy diagnostics text is never committed, since it holds the browser's user agent, timestamps and the full save. Exit reports refer to friends as Friend A, Friend B and so on, and record only derived facts: game version, dimension and region reached, and whether errors appeared. A test fixture based on a friend's save is rebuilt from synthetic data.
- **Performance:** NFR1 to NFR3 hold for the Phase 2 build. The NFR3 catch-up bound (under 1 s) applies at the largest offline cap the config allows with every offline source at its maximum (A3). At today's values that is about 32.2 h: 8 h base, up to 3.2 h from the before-you-go boost, 5 h from Night Shift and 16 h from Long Weekend.
- **Balance:** NFR9 holds. NFR10 gains the Phase 2 targets in M6. The effective offline rate never exceeds `OFFLINE_RATE_MAX` (1.0), whatever the permanent tree adds (D42). A unit test checks it.
- Determinism, testing, portability and language: NFR7 and NFR11 to NFR13 in `epics.md`, unchanged.

## Phase 1 status

Phase 1, the core-loop slice (region 1 only), is built. Every agent-measured exit criterion passed on 2026-12-27 (`_bmad-output/implementation-artifacts/phase-1-exit-report.md`, E1 to E9). Still open, under `sprint-status.yaml` action `epic-10-retro-item-100`: the keyboard-only Sausage Catch run (C15) and owner items O1 to O5 and O7. The owner decided on 2026-12-30 that Phase 2 may start before they run (open question 1). The owner will run O1, O3 and the phone half of O4 on an iPhone SE before the hosted build (open question 7). The `mixed` offline pacing judgement (C17) was answered on 2026-12-30: fine for now (open question 2).

One post-Phase-1 fix remains: the share bar's win marker (D53, `post-phase-1-share-bar-win-marker`). It ships before the hosted build, since friends will see the bar. Regions 2 and 3 are tuned against the rival constants as shipped (D53).

The Phase 1 metrics, kept for the record:

| # | Metric | Target | Result |
|---|---|---|---|
| M1 | Time for an active player to win the first location | 5 to 15 min (10% tolerance) | Pass on nominal bounds, seeds 1 to 5 (exit verdict E1, 2026-12-27) |
| M2 | Time for an active player to complete region 1 | 1 to 3 h (10% tolerance) | Pass on nominal bounds (E1) |
| M3 | Harness targets pass: stall ratio, dividend band, `move-on-delay`, `location-attainable` | Pass for `idle`, `active` and `baseline` on seeds 1 to 5 | Pass (E1, E2) |
| M4 | The owner completes a full playthrough of region 1 and rates the loop | One complete run with a checklist and a fun verdict | The owner reported the run done and said "it seemed quite fun" (2026-12-28). The checklist was reported as a whole, not ticked, and the keyboard-only Sausage Catch run (C15) was not reported (E6) |

## Open questions

All 13 questions are answered; on 2026-12-30 the owner asked for the agent's recommended answers to 3 to 6, 8 and 10 to 12, and chose the recommended host for 13.

1. **Answered: Phase 1 owner checks and the start of Phase 2.** Action `epic-10-retro-item-100` said the later phase starts after the owner's Phase 1 checks (C15, O1 to O5, O7). *Answer (owner, 2026-12-30):* Phase 2 may start before the checks run. The owner has no iPhone SE and would like the checks automated with browser tests and emulators (open question 7).
2. **Answered: `mixed` offline pacing (C17).** `mixed` finishes region 1 about 35 to 37% sooner in game time than `active`, because each absence credits far more Cash than the play before it earned. M5 is measured on `mixed`, and C2 watches the same lever. *Answer (owner, 2026-12-30):* "I think it is fine for now." No offline lever moves. Revisit if M5 or the friends' playtest says otherwise.
3. **Answered: Phase 2 test design.** It finalises the D50 target values, seeds and tolerances behind M5 and M6, and decides whether the first-dimension target joins the per-PR profiles. *Answer (owner, 2026-12-30, the agent's recommendation taken at the owner's request):* test design runs before the first Phase 2 story that adds a harness target. It starts from the D50 values and A1, and any change to a value goes to the owner. The first-dimension target (M5) runs in the nightly and exit runs, where `mixed` already runs, not per PR, to keep per-PR CI time down.
4. **Answered: level-50 milestones felt weak** (owner, 2026-12-30). *Answer (owner, 2026-12-30, the agent's recommendation taken at the owner's request):* the item list shows each item's next milestone and its multiplier, with no balance change (option 1 in `deferred-work.md`). Stronger milestones are revisited only if the friends' playtest says the same. Proposed for P2-E1, which adds items 5 to 8 to the same list.
5. **Answered: Phase 2 balance revisits** (GDD open items 6 and 7). The `DIM2_REGION1_RATIO` target is expected to fail at the D42 prices, since a first Ascend buys only about x1.5 income. *Answer (owner, 2026-12-30, the agent's recommendation taken at the owner's request):*
   - Tree prices: P2-E3 tunes the tree's own constants (`PT_PRICE_*`, `PT_BRAND_MULTIPLIER`) to meet the target, showing numbers over seeds 1 to 20, and the owner approves them in its PR.
   - Fish Friday's missing effect: unchanged in Phase 2. The events band is met by the two income events, and the rival constants stay as shipped (D53). It is redesigned in Phase 3's rival balance pass, with `RIVAL_DIMENSION_STEP` (D41).
   - Night Shift reachability: no reachability target in Phase 2 either, since the GDD calls it expensive. Test design adds a report-only reading of when `baseline` and `mixed` first buy a level.
   - Nightly band design: test design re-sets the bands on the Phase 2 config, reading end income before events, which is steadier.
   - Whether Cut-throat is felt: the harness reports dimension 2's region-1 time for each twist, and the owner judges from those numbers, since friends' feedback stops at the Ascend unlock.
   - GDD open item 7: the 2026-12-18 `counterFactor` retune, Close forfeiting the welcome-back x2 and the post-Epic-9 balance fix numbers are confirmed as shipped. All three are in the build the Phase 1 exit report measured.
6. **Answered: level-1000 reachability.** The GDD expects level-1000 milestones to be reachable on the cheapest items late in a long run, but Story 8.3 measured them out of reach at today's cost growth (`epics.md` Open Item 8: retune "before it goes live"). *Answer (owner, 2026-12-30, the agent's recommendation taken at the owner's request):* level 1000 is not a Phase 2 target, and Open Item 8's retune comes before the first public release. Thousand Island counts every item, items 5 to 8 included, as the GDD's "each item's first level-1000 milestone" reads. That costs nothing while level 1000 is out of reach.
7. **Answered: reference phone and automated device checks.** On 2026-12-30 the owner had no iPhone SE, so O1, O3 and the phone half of O4 could not run as written, and asked whether the checks could be automated with browser tests and emulators.
   - Emulation can cover Safari's engine (WebKit) at the iPhone SE's screen size with touch, which Playwright provides: the 320 px layout, saves surviving a reload, the return after the page was hidden, and a late save's Move on. The e2e suite already runs most of these on Chromium at phone size, so the main gap is WebKit. CI installs Chromium only, so adding WebKit needs a workflow change, which is the owner's.
   - Emulation cannot cover real-phone speed (the 3 s cold load on mobile data, and calibrating `CPU_THROTTLE_RATE`), `performance.now` through real device sleep (O4), or what a real screen reader says (O2; axe already checks the markup). A keyboard bot with a capped press rate can estimate whether C15's top band is reachable, but not whether it feels fair.

   *Answer (owner, 2026-12-30):* "I will find a way to test on an SE Phone." The iPhone SE (3rd generation) stays the reference phone, as `epics.md` Open Item 7, architecture 7.4 and the GDD say. The owner runs O1, O3 and the phone half of O4 on one before the hosted build. The WebKit phone-emulation story is taken as recommended, under the owner's standing instruction, and proposed for P2-E6; it needs the owner's CI workflow change, and the owner can drop it.
8. **Answered: playtest set-up.** It covers how many friends to invite, how long the playtest runs, the feedback channel and the feedback questions. M5 expects 1 to 2 days of wall-clock time to reach the Ascend unlock. *Answer (owner, 2026-12-30, the agent's recommendation taken at the owner's request):*
   - Invite at least 5 friends, so that M7's 3 and M8's 4 in 5 mean something.
   - Run for two weeks, since friends play less regularly than the `mixed` profile.
   - Feedback comes by private message, through whatever the owner already uses with them, never GitHub, because the repository is public.
   - The questions are D49's four plus M8's fifth, "Was it fun? If not, why not?" (owner, 2026-12-30), which the GDD's D49 list does not have yet.
   - Friends will meet three open owner decisions in `deferred-work.md`: `AUTO_COUNTER_RATE` strength, the Sausage Catch keyboard-only top band (which Condiment Timing's keyboard design shares), and where the before-you-go offer appears. They stay as shipped, and the feedback informs them.
   - The owner invites friends after Phase 2 and again after Phase 3 (open question 9).
9. **Answered: placeholder art and the fun verdict.** The owner expects most friends not to find the game fun yet, because it has no graphics (2026-12-30). The GDD keeps placeholder art in Phases 1 to 4 and art direction in Phase 5. *Answer (owner, 2026-12-30):* art stays in Phase 5. Friends are told the art is placeholder when they are invited, and the exit report lists reasons about the look apart from the rest, so M8 shows whether the loop itself is fun. The owner will invite friends after Phase 2 and again after Phase 3. The Phase 3 round belongs to the Phase 3 update.
10. **Answered: feedback after the Ascend.** M7 and the feedback questions stop at the Ascend unlock (D49), so content after it is checked only by the harness. *Answer (owner, 2026-12-30, the agent's recommendation taken at the owner's request):* D49 stays. Phase 2's feedback stops at the Ascend unlock, and saves record no wall-clock times, so what a save holds does not change. The Phase 3 round covers dimension 2 onwards.
11. **Answered: trademark check on rival names.** The GDD asks for one "before any release" (open item 2). *Answer (owner, 2026-12-30, the agent's recommendation taken at the owner's request):* the friends' build is not a release: it is an invite-only link, with no store listing and no money. The full check comes before the first public release. Anyone with the link can open the build, so P2-E6 searches each rival and branch name it ships for clashes with real businesses before the hosted build, and renames any clash.
12. **Answered: D38 to D52**, accepted under the owner's standing instruction and not reviewed one by one. *Answer (owner, 2026-12-30, the agent's recommendation taken at the owner's request):* all are kept, including D52(1) (customer-reward Shares do not count towards the Dimension currency payout), D52(2) (Ascend clears an unclaimed welcome-back, with a warning), D42 (the tree prices) and D39 (the signature effects of items 5 to 8). Any can still be changed by a change request, most cheaply before the epic that builds it. PR #124 lists the rest.
13. **Answered: static host for the hosted build.** `scripts/deploy.sh` had no host ("no deploy configured"), and the GDD left the host to the owner. Recommended: Cloudflare Pages, because it reads the `public/_headers` file the architecture plans for the CSP (section 18); Netlify does too, and GitHub Pages cannot set response headers. *Answer (owner, 2026-12-30):* Cloudflare Pages ("I already use cloudflare"), set up now rather than in P2-E6, so friends can play the Phase 1 build. PR #127 (fix cloudflare-pages-deploy, GDD D54) makes an approved deploy publish `dist/` to the Pages project `sausage-clicker-idle` and ships `public/_headers` with the build. The owner creates the API token and the `DEPLOY_TOKEN` secret in the `production` environment (`docs/deploy.md`). P2-E6 still deploys the Phase 2 build and runs the playtest.

## Assumptions index

The owner confirmed A1, A3 and A4 and replaced A2 on 2026-12-30.

- **A1** (M5, M6), confirmed: seeds 1 to 5 on nominal bounds, with D35's tolerance rule, as in Phase 1, until Phase 2 test design sets the values.
- **A2** (M8), replaced: it set no numeric threshold. The owner set one instead: at least 4 in 5 of the friends who answer say the game is fun, and each no comes with a reason (M8).
- **A3** (Performance), confirmed: NFR3's catch-up bound applies at the largest offline cap the config allows with every offline source at its maximum.
- **A4** (C2), confirmed: the offline share is watched, not bounded. The owner judged `mixed` offline pacing fine for now (C17, 2026-12-30), so no threshold is set.
