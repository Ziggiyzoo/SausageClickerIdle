# Epic 4 Context: Rival, market share and rival events

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

A player competes with a rival chippy (Batterside). Share of the location rises with purchases and falls as the rival grows on a bounded curve. The location is won when share reaches `WIN_THRESHOLD`, **Move on** advances through the four Village Fête locations, and chippy-themed rival events can be countered by clicking. This is the loop that makes "is it fun?" (G1) answerable. The epic also carries the balance targets (NFR9, NFR10) and determinism (NFR7), so every story is gated by a passing harness run (`make integration`).

## Stories

- Story 4.1: Rival income and market share
- Story 4.2: Win a location and Move on
- Story 4.3: Dominance
- Story 4.4: Region 1 progression and end of slice
- Story 4.5: Rival events
- Story 4.6: Counter events by clicking

## Requirements & Constraints

- Rival income is a closed form of seconds since arrival, bounded by a per-location ceiling (`RIVAL_LIMIT = RIVAL_BASE * RIVAL_LIMIT_RATIO`, computed per location from the one ratio; a per-location ratio would be a new config field and needs the owner). Share is `yourIncome / (yourIncome + rivalIncome)`, 0 when both are 0. Share can never fall below `income / (income + RIVAL_LIMIT)`. The ceiling makes every location winnable and prevents soft-locks.
- `RIVAL_BASE` derives from region and location steps. `RIVAL_GROWTH` carries a per-location factor. All values are config; acceptance criteria name keys, never literals.
- A win happens only while the game is running, never in an offline settle. It is permanent and the rival cannot reopen the location. After the win, the rival keeps growing and share keeps being derived, so share may drop below the threshold. `peakShare` runs from the win to Move on, and `heldSince` is the time of the win.
- Move on is player-initiated only, and is rejected on an unwon location. It resets Cash, items, Grill Master, the rival timer, the active event and customer, timed boosts and click tokens. It keeps counters, achievements, the mini-game cooldown and an unclaimed welcome-back record.
- Dominance at departure combines a share score and a time score (held time capped by `DOMINANCE_TIME_CAP`). It sets `startDividendPct` and `dominanceBonus` on the conquered-location record. Epic 5 pays them. Results stay in [0, 1] and are monotone in each input.
- Region 1 has four locations in order (Parish Green, Duck Pond Fair, Scout Hut Jumble, Vicarage Garden Party). Location count is config. Items outside the current region's `itemIds` cannot be bought. Phase 1 has no tier-up persistence.
- Final location won: `regionComplete` is raised once, `endOfSlice` becomes true and persists across load without re-raising. The location is conquered at that moment, so it pays dividends and Shares. Move on does not advance past region 1, and the player keeps playing in place.
- Events (Fish Friday rush on rival income, Free mushy peas promotion and Rain shower on yours) start about every `EVENT_INTERVAL` from the `events` RNG stream. They start only while `attention` is true, and none run offline or while hidden.
- Counted clicks add `clickValue * counterStrength` to the event counter. The event ends early at `counterFactor * incomePerSecond`. Clicks blocked by the cap add nothing. Countering pays nothing.
- `counterStrength` has a config base, a Franchise-tree hook (Epic 5, Sharper Tongs) and the Grill Master level-1000 factor `SIG_GM_COUNTER`. The Tea Urn level-1000 signature halves event duration and impact.
- Harness profiles: `idle` never counters events and must still pass with events active. `active` counters through the real click bucket. Targets (first location win, first region complete, stall ratio, `location-attainable`) come from `data/targets/phase1.ts`. Reports show share over time, dominance per run and events countered against started.

## Technical Decisions

- Core stays pure: no clock, no `Math.random`. Time is `state.time` via `step`. The same `step` serves the live loop, harness and offline. `src/core/rival/` holds curve, share, events and dominance. Region data lives in `data/regions.ts`.
- Position is plain state: `state.region` and `state.location` (0-based config indexes) and `state.arrivedAt` (simulation time of arrival). Rival seconds are `max(0, time - arrivedAt)`. Move on (Story 4.2) sets `location` and `arrivedAt` and clears `win`; it never sets `region`. Epic 6 credits offline rival time by moving `arrivedAt` back.
- Rival income and share vary with `state.time`, not the revision, so they live on `core.rival` (`income(state)` as `Big`, `share(state, ctx)` as a number in [0, 1], plus `base`, `limit`, `growth`), outside the memoised `Derived`. Per-location `rivalGrowthScale` scales `RIVAL_GROWTH`. Harness samples carry `share` (additive, report version stays 2).
- Rival income is evaluated from its closed form, never integrated per tick. `step` fires boundaries (event start or end, purchase, boost) and recomputes income and re-runs the win check at each. `apply` runs the win check after any income-changing action. There is no timer-based check.
- The win check records `peakShare` and `heldSince`. `settleOffline` (Epic 6) must not run it.
- Outbox events: `win`, `beforeMoveOn` (Epic 7 autosave hook), `regionComplete`, `eventStart` and `eventCountered`. Derived values are never stored.
- Serialisation: the active event is not saved, but the `events` stream words are. Map state (region, location, win state, `peakShare`, `heldSince`) lives in the save payload.
- `ApplyResult` gains `locked`. Story 4.4 must update the architecture's `applyResult` list (section 6.1) in the same PR, and remove the harness bot's region 1 restriction from Story 3.1 so it buys whatever `buy` accepts.
- Harness `paybackPolicy` presses Move on after `moveOnDelaySeconds` (0 and `DOMINANCE_TIME_CAP` are both tested).
- Testing: property tests (fast-check) for rival bound, share monotonicity and dominance ranges. Behaviour changes update the architecture or story file in the same PR.

## Cross-Story Dependencies

- 4.1 (implemented, in review) is the base for everything. 4.2 needs 4.1's share. 4.3 and 4.4 need 4.2's win and Move on. 4.5 needs 4.1 (income and rival hooks). 4.6 needs 4.5.
- Depends on Epic 2 for `clickValue`, the click cap and the Tea Urn and Grill Master signatures (Story 2.5), and on Epic 3 for the harness, targets and stall detection.
- Feeds Epic 5 (dividends, Shares and the Franchise tree consume the departure record and `counterStrength` hook), Epic 6 (offline win rule and rival offline time), Epic 7 (`beforeMoveOn` autosave, `endOfSlice` persistence), Epic 8 (region-complete, Cod Almighty, Mushy Pea Soup, Not Today Chippy and the auto-counter) and Epic 10 (end-of-slice screen, share bar UI).
