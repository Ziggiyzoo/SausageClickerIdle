# Decision log: Sausage Clicker GDD

Workspace: `_bmad-output/planning-artifacts/gdds/gdd-SausageClickerIdle-2026-12-11/`

## v0.1 (2026-12-11), Create, Express mode

| # | Decision | Source | Status |
|---|---|---|---|
| D1 | Intent Create; working mode Express (seed settles the design; kickoff prompt forbids reopening it). | Owner kickoff prompt | Settled |
| D2 | Game type `idle-incremental`; engine-specific template sections marked N/A. | Seed §1, §10 | Settled |
| D3 | All seed decisions carried unchanged. Numbers marked (placeholder) stay placeholders. | Seed header | Settled |
| D4 | Dimension prestige: finishing the `dimensionUnlockRegion` final location unlocks a manual "Ascend" button, mirroring "Move on". No automatic ascent. | Gap: seed §2 says "completing the unlock region" and Phase 2 sets it to 3, the same region as a tier-up | **[ASSUMPTION] awaiting owner** |
| D5 | Dimension-2 content unlock in Phase 2 shows a placeholder until Order Memory ships in Phase 3. Not a contradiction: the phase map states it. | Phase map, Phase 2 | Settled |
| D6 | Shares per second: `sharesPerSec = SHARES_BASE * SHARES_TIER_GROWTH^(tier-1) * (1 + dominanceBonus)`. | Gap: seed §3.1 gives no numbers | **[ASSUMPTION] awaiting owner** |
| D7 | Customer split kept: food critic and bulk order in Phase 1; investor and rival spy in Phase 2; one further type unlocked at dimension 3. | Seed §4, phase map | Settled |
| D8 | Rival chain "Batterside", owner "Sir Reginald Batterby", branch names per location. Original working names; trademark check before any release. | Seed §12.1 | **[ASSUMPTION] awaiting owner** |
| D9 | Item lists, signature effects, formulas, achievements, twists and location counts proposed for regions 1 to 3; regions 4 to 8 outlined. | Seed §12.2 to §12.9 | **[ASSUMPTION] awaiting owner** |
| D10 | Success Metrics taken from seed §11 targets, measured by the balance harness and playtest notes. No telemetry exists, so no metric relies on it. `planning.md` metric rules adapted: they are written for PRDs. | `docs/standards/planning.md` | **[ASSUMPTION] awaiting owner** |
| D11 | Accessibility: `accessibility-web.md` applies (browser build). ASVS L2 applies to save import and, in Phase 4, ads and purchases; most chapters are n/a (no backend). Chapter table belongs in the architecture. | `docs/standards/` | **[ASSUMPTION] awaiting owner** |
| D12 | Keyboard bindings (Space/Enter click, 1 to 9 buy) and a "Relaxed timing" setting, because 15 s customers and 30 s mini-games touch WCAG 2.2.1/2.2.6 under `accessibility-web.md`. | Gap: seed §4, §7 vs accessibility standard | **[ASSUMPTION] awaiting owner** |
| D13 | Phase 2 epic list is proposed; the phase map names only Phase 1 epics. | Gap: phase map | **[ASSUMPTION] awaiting owner** |

| D14 | Performance targets (60 fps, 3 s load, 1 s offline catch-up) and mini-game reward bands proposed. | Gap: validator finding on unmeasurable performance text | **[ASSUMPTION]** |

## v0.2 Finalize (2026-12-11)

**Owner approval:** the owner replied "That looks good, please run finalize" to the draft summary that listed D4 to D13. That is recorded as approval in principle of the proposals. The owner has not reviewed each by name, and a later change request overrides any of them.

**Reconciliation and validation findings fixed**
- Added the missing seed §7 mini-game spec and the Arcade no-rewards rule (new Mini-games section).
- Added the harness spec (seed §11) and a consolidated Balance constants table.
- Dimension 2 and 3 content unlocks restored as milestones on reaching the dimension (seed §3.7), not permanent-tree purchases. This also removes an inert Phase 2 gate.
- Rival event counters restored to scale with Grill Master value (seed §2.2). Rival spy rewards now follow the seed's free and bigger split and pay Cash.
- Restored seed wording for pillars 1 and 2, the "Expensive" Night Shift, and the one-achievement-per-item rule for level 1000.
- Corrected the USP on prestige loops, `SHARES_DOMINANCE_MAX` unit, item count wording, duplicate "Night Owl" names, and the Phase tags of hidden jokes and the dimensions-completed family.
- Currency tagging: one note covers permanent multipliers; welcome-back pays Cash; offline routes tag effect and cost currency separately.
- Restored dropped rationale: story arc, trademark reason, click cap, first-1000, absurdity escalation, active-play rewards.
- Settings list, Phase 4 cooldown tuning and store restore, and hosting wording restored from the seed.
- Phase 1 exit criteria completed; Phase 1 epics now cover platform adapters and copy diagnostics; epic IDs are unique.

**Not changed, and why**
- Stack, adapter and save constraints stay in Technical Specifications: they are fixed constraints in seed §10, which the owner said not to reopen. The section now says so. Validator finding 17 is therefore recorded as accepted.
- The seed's Condiment Timing "From start" conflicts with the phase map's Phase 2. The GDD records both: design availability and shipping phase.
- The `DIVIDEND_CAP` is an addition the seed does not have, flagged in the constants table.
- Epics have no story lists yet, because stories are created in the next step.

**Narrative flag:** the idle-incremental genre guide carries none, so no `gds-create-narrative` handoff is offered. `external_handoffs` is empty.

## Open for owner
1. Trademark check on Batterside and Sir Reginald Batterby before any release.
2. Confirm or replace D4, D6, D8 to D14 individually if any were not what the owner meant.
3. The owner sets the number of friends invited to the Phase 2 playtest.
4. Test design with the owner finalises the harness targets.

## v0.3 Readiness cleanup (2026-12-12)

The owner asked the agent to fix every finding from the Phase 1 readiness check and to give the reason for each choice. These are the agent's proposals, so each is an **[ASSUMPTION] awaiting owner** like D4 to D14. A later change request overrides any of them.

| # | Decision | Why |
|---|---|---|
| D15 | After a win the rival keeps growing and share keeps being derived. `peakShare` and the time held run from the win until Move on. | The GDD said "the rival leaves" but also scores dominance from share. If the rival stopped, share would be 100% and `shareScore` constant. This keeps both dominance terms meaningful without changing a formula. |
| D16 | Move on clears the active event, customer, timed boosts and click tokens. It keeps counters, achievements, the mini-game cooldown and the welcome-back record. | These are all short-lived effects of the old location. The cooldown is a fairness limit and must not reset by moving. |
| D17 | The final location of region 1 is conquered at the win, and the player stays in it. | Move on is blocked there, so otherwise the last location would never pay dividends or Shares. Staying put is the owner's "keep playing" decision. |
| D18 | Band fraction scales a reward's size: Cash lumps linearly, multipliers as `1 + (m - 1) * cap * fraction`, the before-you-go boost by its increases. A mini-game reward never falls below the free reward. | `adEquivalent * cap * bandFraction` was undefined for multipliers, and the lowest band could pay less than the free reward. |
| D19 | Placeholders for `START_CASH` (10), Night Shift, `RELAXED_TIME_SCALE` (2), `CUSTOMER_STAY_SECONDS` (15) and Sausage Catch. | Stories named these keys with no values. `START_CASH` must afford one Bun Tray, or an idle player can never start. All are tuned later. |
| D20 | Digit and `B` shortcuts work only while the play area has focus and can be switched off. | WCAG 2.1.4 (Level A) forbids always-on single-character shortcuts without one of these. |
| D21 | The dividend band covers every location except the first and last. | "Middle third" of four locations is not a whole number. |
| D22 | Epic 3's income-curve check passes on finite, non-decreasing income and a first purchase within a set time. `mixed` and `longAbsence` run nightly and report without a pass range. | No target existed for either, so those stories could not close. Bounds are placeholders for the owner. |
| D25 | The income-curve check's non-decreasing part is judged per location: it restarts at each Move on and reads income before timed event effects (owner decision, 2026-12-18, Epic 4). | Move on resets income to 0, which is not a decline in play, and timed effects expiring would otherwise read as one. |
| D26 | Rival event timing: the gap from one event's end to the next start is uniform in [0.5, 1.5] x `EVENT_INTERVAL`, from the `events` stream, one event at a time, the three types equally likely (owner decision OD4, 2026-12-18, Epic 4). Owner-confirmed 2026-12-18: a start that falls due while hidden is dropped and redrawn when visible again; a running event is not paused; the Tea Urn moves each multiplier towards 1 by `SIG_URN_EVENT` (x0.5 becomes x0.75). | A fixed or exponential gap was the alternative. A uniform gap keeps the mean at `EVENT_INTERVAL` and bounds the spacing, so no event follows another at once. The three readings were the simplest the GDD allows. |
| D27 | Countering rival events: `COUNTER_STRENGTH_BASE` is 1 (placeholder); the goal is `counterFactor` times your income before events, read live at the click; a counted click still pays its normal Cash; a batch counts only clicks at or after the event's start; the Franchise tree multiplies `counterStrength` through a hook, neutral until Epic 5 (owner-confirmed 2026-12-18). | The GDD gives the formula but not the base, whether the click still pays, or which income the goal reads. The simplest reading keeps Epic 2's economy unchanged and a yours-event from making countering easier. |
| D28 | Epic 4 readings the owner confirmed on 2026-12-18: `RIVAL_LIMIT` comes from one shared `RIVAL_LIMIT_RATIO` and a per-location ratio would be a new field; the retuned placeholders `RIVAL_REGION_BASE` 50, `RIVAL_LOCATION_STEP` 2, `RIVAL_LIMIT_RATIO` 10 and `RIVAL_GROWTH` 0.002 (OD1); `conquered` is an append-only list of departure facts, not keyed or unique, and the final location's record is made at the win and not refreshed in Phase 1 (Epic 5 decides); an event cuts `incomePerSecond` and not click income; CI runs the `activeHeld` profile; an exit run needs a stall ratio only on a profile that has a stall target. | Each was the simplest reading of a GDD line that left it open, and none changes a formula or a target. The `counterFactor` values were retuned on 2026-12-18 at the owner's request (a clicking player should be affected by events; the Story 4.6 batch-counting rule, that a batch counts only clicks at or after the event's start, is confirmed): fish-friday-rush 0.25 to 170, free-mushy-peas 0.30 to 220, rain-shower 0.15 to 58, durations and multipliers unchanged. The values are agent-proposed from the owner's "larger" decision, and the owner is to confirm them. Measured with the new `stats.events.counterSeconds` (report version 3), `active` seeds 1 to 5: mean seconds to counter 0.0 (fish), 0.03 (peas) and 0.0 (rain) before, 16.05 of 30, 22.25 of 40 and 10.95 of 20 after (at least half of each duration, by 1.05, 2.25 and 0.95 s over the half-duration floor; `src/sim/run.test.ts` asks for a 0.5 s margin, twice `EVENT_SLICE_SECONDS`, so a pacing change of one step cannot flip it). The figure is read over countered events only and is not monotonic in the factor: a larger factor lets slow counters expire, which drops them from the mean, so a higher value does not always give a higher mean (fish 80 gave 15.15 s, 100 gave 11.3 s, 170 gives 16.05 s). 80 of 80 events countered before, 47 of 72 after (25 expired). `active` region complete 4,174.7 s (first golden: 4,175.4 to 4,177.4 s) before and 4,182.8 to 4,202.8 s after; `idle` 10,665.1 to 10,775.4 s (unchanged); `activeHeld` 5,986.2 to 5,991.5 s (target 3,600 to 10,800 for `active`). Events cost `active` about 0.3 to 0.8% of region time. Slicing: the shift in region-complete time is caused by the driver's `EVENT_SLICE_SECONDS` slicing and its Move on between slices (commit 275d0d6), not by the factors: a run with the old factors 0.25, 0.30 and 0.15 and the slicing gives the same 4,182.8 to 4,202.8 s. The 0.25 s lateness bound holds while an `eventStart` boundary exists and is not already due; `eventLimit` returns no limit otherwise, so a longer `HARNESS_MAX_JUMP` could break it (deferred). Owner to confirm the numbers. |

**Retired:** `gdds/gdd-SausageClickerIdle-2026-12-11/epics.md`. It duplicated `planning-artifacts/epics.md`, which is final and holds the stories. Its Phase 2 epic list moved into that file.

**Left for the owner (Open Items 9 to 14 in `epics.md`):** the PRD exception and metric count, named confirmation of assumptions, ASVS and WCAG ID checks, Not Today, Chippy reachability, the rival soft-lock remedy and dividend-band feasibility. Each needs a design or standards decision the agent should not make.

## v0.4 Owner confirmations (2026-12-12)

- **Confirmed:** the owner replied "Keep all" to the list of assumptions D4, D6, D8 to D22. All stay as written. The `[ASSUMPTION]` tags in the GDD remain to show where they came from.
- **Open Item 12 (Not Today, Chippy):** accepted as it is. Phase 1 tests the auto-counter by test setup, and it is revisited at playtest.
- **Open Item 13 (rival soft-lock) -> D23:** the owner asked for the rival to stop growing without limit, with a per-location ceiling that is attainable within a set time whatever the AFK time. The agent made `rivalIncome` a bounded closed form that levels off at `RIVAL_LIMIT = RIVAL_BASE * RIVAL_LIMIT_RATIO` (placeholder 30, retuned to 10 in Story 4.2 under owner decision OD1 of 2026-12-18). Winning needs income of `WIN_THRESHOLD / (1 - WIN_THRESHOLD)` times the ceiling, and income is not time-limited, so every location can be won. Time away costs at most the gap to the ceiling. A `location-attainable` target checks that the idle profile wins each location within `LOCATION_MAX_SECONDS` (5400 s, so four locations fit the idle region bound of 21600 s). Why this shape: it keeps the closed form (offline stays exact, and B-1's scaled-rate equivalence test still holds), and it is the smallest change that gives the owner's "attainable limit". The ceiling ratio and rate are placeholders for the harness to tune.
- **Open Item 9 (PRD) -> D24:** Option B. `planning-artifacts/prd.md` is a thin PRD that points at the GDD and holds four headline metrics (M1 to M4), taken from the GDD's longer list.
