---
title: 'Story 11.1 Tier-up into regions 2 and 3'
type: 'feature'
created: '2027-01-01'
baseline_commit: '3a8f734952f23c5a7144e445f3b27675fd72dafc'
status: 'review'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/docs/standards/accessibility-web.md'
  - '{project-root}/_bmad-output/implementation-artifacts/epic-11-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

The player can choose to leave the Village Fête as a Stand on the High Street, then leave the High Street as a Van on the Seaside Promenade. This serves PRD G1, FR49, FR50, FR52 (core move), FR53 and NFR22, and preserves the Phase 1 pacing measured by C1. Security evidence for ASVS 1.5.2 and 2.2.3 comes from the config, action and save input tests below.

## Boundaries & Constraints

- Architecture 20.5, 20.7 and 20.10 govern progression, saves and the harness. The tier follows the region index and its configured label. Saved region and location indexes stay zero-based.
- Bump `SCHEMA_VERSION` from 4 to 5 because the saved `endOfSlice` flag changes meaning. Use strict v4 input in migration step 4. Keep v5 for validation that requires a conquered record for every regional final win. This PR introduces v5, and a released v4 final win at 1.4 already has that record, which migration step 4 preserves when it clears `endOfSlice`. Generate only `tests/fixtures/saves/v5.json` with `npm run fixture:save`. AC7 tests the transition across all released fixtures.
- The existing Move on control and accessible stay-put dialog serve this story (WCAG 2.1.1, 2.4.3, 4.1.3). Story 11.2 owns Phase 2 runs and targets, 11.3 owns the signature effects and clamp, 11.4 owns the tier-up dialog and nine-row accessibility pass, 11.5 owns next milestone UI, 11.6 owns the additional region achievements, and Epic 12 owns Ascend.
- Use the GDD's data. Changes to rival, event or economy-wide knobs and tolerance passes require the owner. Keep the Phase 1 targets and nightly bands at their existing bounds.

## Acceptance Criteria

| ID | Given / When / Then | Test |
|---|---|---|
| AC1 | Given config, when validated, then `dimensionUnlockRegion` is a required whole number in `1..regions.length`, shipped as 3. High Street (`high-street`, Stand) and Seaside Promenade (`seaside-promenade`, Van) use the GDD's eight location and branch names. Each rival base uses `RIVAL_REGION_BASE * RIVAL_REGION_STEP^(region-1) * RIVAL_LOCATION_STEP^(location-1)` and the same three configured events run across regions. | `src/core/config/config.test.ts` (unlock-region bounds and bad input), `src/sim/rival-data.test.ts` (shipped regions, branches and bases), `src/core/rival/events.test.ts` (shared events across regions). |
| AC2 | Given a non-terminal region's final location, when the player wins, then its conquered record and a single `regionComplete` event identify that region. The player stays there with Move on available and the slice flag clear. | `src/core/rival/win.test.ts` (early region-final wins record and emit once), `tests/e2e/play.spec.ts` (region-final win waits for Move on). |
| AC3 | Given that held win, when the player presses Move on, then the normal departure reset and checkpoint apply, peak share and elapsed hold are scored, and the existing record for that place is replaced. Arrival is at 2.1 as Stand or 3.1 as Van. Cash income has no tier multiplier, and a conquered location's Shares rate scales with `SHARES_TIER_GROWTH` by its own region. | `src/core/rival/dominance.test.ts` (both tier-ups re-score in place and reset), `src/core/state/shares.test.ts` (rates across tiers), `src/sim/tier-up.test.ts` (same setup and Cash income across tiers), `src/app/autosave.test.ts` (tier-up keeps outgoing checkpoint), `tests/e2e/play.spec.ts` (arrives at the next region). |
| AC4 | Given the current region, when the player views equipment or buys, then Grill Master and items from all reached regions are available in config order. A buy for a future-region item returns `locked` with the same state. Onion Fryer, Loyalty Card Scheme, Deckchair Delivery and Pier Pavilion Hatch start costing and producing the configured GDD amounts. | `src/core/state/buy.test.ts` (cumulative access and refusals across locations), `src/sim/tier-up.test.ts` (four base costs and outputs), `src/ui/play.test.ts` and `tests/e2e/play.spec.ts` (visible equipment follows access). |
| AC5 | Given the final location of the configured unlock region, when it is won, then it is conquered at once, `endOfSlice` is true, and Move on is unavailable. The current accessible dialog opens, permits Keep playing and comes back on reload. | `src/core/rival/win.test.ts` (terminal win at configurable cutoff and `noNext`), `tests/e2e/end-of-slice.spec.ts` (terminal dialog, keyboard, axe and reload), `tests/e2e/welcome-back.spec.ts` (return dialog takes precedence), `tests/e2e/reflow.spec.ts` (320 CSS px). |
| AC6 | Given region 1's final location, when its win is reached, then Fête Worse Than Death is awarded there and bulk-buy unlocks. A save that earned it keeps it without another unlock. A completed region 1 record also lets an older save without the achievement earn it on load. | `src/sim/bulk-buy.test.ts` and `src/sim/hand-made-achievements.test.ts` (live win and saved completion), `src/sim/save-fixtures.test.ts` (unlocks kept), `tests/e2e/settings.spec.ts` (Buy amount). |
| AC7 | Given each original v1–v4 save at 1.4 with its slice ended, when loaded on shipped config, then the v4→v5 step clears the flag and preserves the win, conquered record and earned achievements. Move on becomes available, re-scores 1.4 from stored peak share and time held through departure and leaves exactly one 1.4 record. Current saves round-trip both early regional completion and terminal completion. A forged current-location record, duplicate or inconsistent slice flag is refused. | `src/sim/save-fixtures.test.ts` (v1–v4 resume and depart, v5 existence and round-trip), `src/core/save/migrations/migrations.test.ts` (strict step 4 and newer-version refusal), `src/core/save/save.test.ts` (accepted states and invalid record/flag pairs), `tests/e2e/play.spec.ts` (Move on shown after loading a Phase 1 save). |
| AC8 | Given the shipped config, when the Phase 1 harness runs, then it records the region 1 final win at 1.4, stays there to the later of that win or the existing income-curve horizon, and reports nominal passes for the applicable targets. | `src/sim/run.test.ts` (stops at the 1.4 win, handles the horizon and keeps explicit time windows), `src/sim/phase-1-exit.test.ts` (nominal targets), `tests/make/ci-files.test.ts` (golden comparison). |

</frozen-after-approval>

## Code Map

- GDD “Level Types”, “Locations and rival names”, “Items by region” and “Region tier-up” give the content and formulas. `src/data/regions.ts` already has the location IDs and branches. `src/data/items.ts` already lists all four GDD pairs (190,000 / 750, 2,300,000 / 6,000, 28,000,000 / 48,000 and 340,000,000 / 380,000).
- `src/core/rival/win.ts` makes the last-location record. `src/core/state/moveon.ts` owns reset, Float in the Till and departure outbox. `src/core/rival/dominance.ts` scores the departure from the current win and clock. `src/core/state/shares.ts` already scales each record by its region. `src/core/state/apply.ts` currently builds current-region-only shops, despite the architecture's description of cumulative access.
- `src/core/save/payload.ts` currently uses the flag to admit a current-location record. For v5 the guard is a win at the current region's last location. Keep rejection of future and duplicate records and require a record with the terminal flag. Preserve checksum-before-migration and the typed import refusal.
- `src/sim/run.ts`, `driver.ts` and `recorder.ts` use `endOfSlice` for three different jobs (completion time, Move on suppression, region stage). Phase 1 needs the region 1 last win for all three. Keep the fixed-window recipe for `src/sim/save-fixture.ts` populated and deterministic.
- `src/ui/play.ts` has the destination selector and shared equipment ordering for `ItemList.tsx` and digit input in `src/app/play-controller.ts`. `LocationStatus.tsx` and `MapTab.tsx` use the destination. `EndOfSlice.tsx` and the controller currently couple the dialog to an achievement condition; make dialog display and announcement follow the terminal transition. The existing dialog can say “End of this slice”; say that bulk-buy unlocks at 1.4, where it happens.
- AR26 watch `epic-10-retro-item-98-carry-watches-into-phase-2-src-app-main` read. Put region routing in `src/core/prestige/region.ts`. Keep `moveon.ts` in place under the size limit and keep wiring out of `src/app/main.ts`. Reuse the runtime hooks.

## Tasks & Acceptance

Write or update each named test first and witness the expected failure before implementing. Keep existing coverage and list any changed test setup with the before, after and reason in the PR.

- [x] `src/core/config/schema.ts` and `fixture.ts` — validate the 1-based cutoff, add the tier label and give synthetic one-region configs a cutoff of 1. AC1, `config.test.ts`.
- [x] `src/data/index.ts` and `regions.ts` — ship cutoff 3 and the GDD names, IDs and tier labels. Pin the existing item economics and shared rival rules. AC1/AC4, `rival-data.test.ts`, `events.test.ts`, `tier-up.test.ts`.
- [x] `src/core/state/apply.ts` — let both the shop query and normal buy entry point accept the ordered cumulative region roster. AC4, `buy.test.ts` and `tier-up.test.ts`.
- [x] `src/core/prestige/region.ts` — resolve the next place from the validated cutoff and region data for both core and UI. AC2/AC3/AC5, `win.test.ts`, `dominance.test.ts` and `play.test.ts`.
- [x] `src/core/rival/win.ts` and `src/core/state/types.ts` — record a regional final win and emit its region once, setting the terminal flag only at the unlock cutoff. AC2/AC5, `win.test.ts`.
- [x] `src/core/state/moveon.ts` — use the next place, reset via the existing path and replace the departed record in place when already present. AC3/AC5, `dominance.test.ts`, `shares.test.ts`, `tier-up.test.ts` and `autosave.test.ts`.
- [x] `src/core/config/schema.ts`, `src/core/achievements/achievements.ts` and `src/data/achievements.ts` — let the Fête condition read durable region 1 completion with the same achievement ID and buy unlock. AC6, `hand-made-achievements.test.ts` and `bulk-buy.test.ts`.
- [x] `src/core/save/migrations/v4.schema.ts` and `migrations/index.ts` — freeze the old input and register 4→5. AC7, `migrations.test.ts` and `save-fixtures.test.ts`.
- [x] `src/core/save/payload.ts` — validate early final wins and their current record and validate the terminal win/flag pair. AC5/AC7, `save.test.ts` and `save-fixtures.test.ts`.
- [x] `tests/fixtures/saves/v5.json` — generate with `npm run fixture:save`. Keep the deterministic recipe in `src/sim/save-fixture.ts` exercising its populated fields. Verify the recipe again after harness wiring and refresh v5 before release if the recipe changes. AC7, `save-fixtures.test.ts`.
- [x] `src/sim/phases.ts`, `cli.ts`, `run.ts`, `driver.ts` and `recorder.ts` — wire the Phase 1 stop rule while the player core continues through region 3. Preserve shipped config, overrides and explicit run windows. Refresh `tests/fixtures/reports/phase1.json` and explain any movements in the PR. AC8, `run.test.ts`, `cli.test.ts`, `phase-1-exit.test.ts` and `tests/make/ci-files.test.ts`.
- [x] `src/ui/play.ts` — share the next destination with core and expose the cumulative equipment roster for buttons and digit input. AC2/AC3/AC4/AC7, `play.test.ts`, `play.spec.ts` and `accessibility.spec.ts` (Move on focus).
- [x] `src/ui/EndOfSlice.tsx` and `src/app/play-controller.ts` — keep the real dialog and keyboard/focus flow, announce the slice ending at 3.4 from the flag and keep the bulk-buy announcement at 1.4. AC5/AC6, `src/ui/end-of-slice.test.ts`, `src/app/play-controller.test.ts` and the AC5/AC6 browser tests.

## Implementation Notes

- The acceptance audit traced AC1–AC8 to the named tests, including live wins in the browser at 1.4, 2.4 and 3.4, migration and departure from all four released save versions, and the Phase 1 stop rule on the shipped config.
- The Phase 1 golden report changes only its config hash (`8227a6e59144ae7e` to `fc47904978bbea3b`) across all 20 profile and seed combinations. All applicable measured targets pass at their nominal bounds.
- AR26 watch: `src/core/state/apply.ts` grew from 501 to 504 lines to construct the cumulative equipment lists. `src/app/main.ts` has 522 lines on both the base and this branch.

## Spec Change Log

- 2027-01-01, AC7 (P7). Every saved regional final win must have a conquered record for its current location. The live final-win check writes the win and record together so Move on can re-score that record. `save.test.ts` checks refusal at `payload.conquered` before the cutoff and at `payload.endOfSlice` for a terminal win. `save-fixtures.test.ts` checks that each released v1–v4 save retains its win and record and can re-score the record on tier-up.

## Review Triage Log

Build review: not run. Owner instruction (2026-12-31): no review during the story; the independent bmad-code-review pass is the story's review.

Independent review: Blind Hunter, Edge Case Hunter, Verification Gap and Acceptance Auditor each ran as a separate Sonnet-high subagent. The Acceptance Auditor's verdict was “pass with findings”. The completed review exercised 10 mutants and killed 9.

| Finding | Disposition |
|---|---|
| 1 | P1 corrected the Move on refusal comment in `de299ea`. |
| 2 | P2 seeded the held 1.4 record in the autosave fixture in `725d352`, with formatting in `bc40176`. |
| 3 | P3 asserted the original backup record and the single re-scored current record in `725d352`, with formatting in `bc40176`. |
| 4 | P4 checked exactly one persisted Fête unlock before and after reload in `5ae800f`. |
| 5 | P5 made the harness use the selected phase's final location and corrected four clock fixtures in `7edb7fb` and `0970648`. |
| 6 | P6 bounded the `regionComplete` selector and covered the evaluator in `0934d2d` and `b5018c2`. |
| 7 | P7 required a current-location record for regional final wins and retained v5 in `7824fae`, `01ce048` and `af34be7`. |
| 8 | P8 clarified departure, announcements, horizon and equipment constraints in `de299ea`. |
| 9 | P9 pinned third-region Shares growth and the total in `7eb009a`, with formatting in `bc40176`. |
| 10 | P10 pinned the Fête bonus and region 2 item income across Stand and Van in `7eb009a`. |
| 11 | P11 checked saved achievements across v1–v4 and renamed the browser load case in `5ae800f`. |
| 12 | P12 covered the shipped Phase 1 natural endpoint in `7edb7fb`. |
| 13 | P13 restored the spec's `review` sync and recorded the completed independent review in this commit. |
| 14 | P14 aligned the architecture, epics and GDD in `aeb814a`. PR #173 records the dialog assertion changes. |
| 15 | P15 recorded FINISH's nightly and integration results in PR #173. D2 tracks the suspected local timing flake, owner unassigned. |
| 16 | Deferred as D1, owner story 11.4, for the tier-up dialog and its live announcement. |
| 17 | P16 covered `nextPlace` directly in `7eb009a` and recorded the v5 fixture scope in PR #173. |
| 18 | Dismissed. Normal progression at a held 1.4 win already has dividend lines from the three earlier departures, so the empty state is unreachable there. |
| 19 | Dismissed. The active config bounds the cutoff and the reader rejects a terminal flag outside it. The config hash is informational, and saves with a different hash are accepted. |

P17 fixed the keyboard tier-up test's held-win seed by adding its conquered record in `8a2d9ce`. It kept all assertions.

## Design Notes

- Subscriber exceptions remain reported, with the action applied and later subscribers run. A partial step failure retains prior committed steps, rebuilds RNG from state and stops. Stopped dispatch applies without scheduling, and restart drops the stopped gap. Existing tests in `src/app/runtime.test.ts` cover these paths. The tier-up uses the same dispatch and checkpoint path.
- Dispatch waits for pending time to clear before applying. An unchanged clock permits a valid immediate Move on with the actual hold time of zero when just won. See `src/app/runtime.test.ts` (pending and invalid clocks) and `src/core/rival/dominance.test.ts` (immediate and held departures).
- For bad input, use the config cutoff checks, core buy action guards and save refusal tests in AC1, AC4 and AC7. Runtime clock input continues through its existing guard. These are synthetic tests.

## Verification

- **Always** — Run focused red/green ATDD, `scripts/toolchain-check.sh` and `make lint unit`. Check PR `test` and `integration` on the final build and status commits.
- **Balance-affecting** — Run `npm run sim -- --phase 1 --profile idle,active,baseline,activeHeld --seeds 1-5`, `npm run sim:nightly` and `make integration`. Verify nominal Phase 1 results and existing nightly bands. Record the golden comparison and explain any change. Refresh the hash for the shipped config only after comparing pacing.
- **UI when `src/ui`, `src/app` or `src/debug` changes** — Run `npm run test:e2e`. Cover Move on and tier-up in `tests/e2e/play.spec.ts` and focus in `tests/e2e/accessibility.spec.ts`. Cover the final dialog in `tests/e2e/end-of-slice.spec.ts`, `welcome-back.spec.ts` and `reflow.spec.ts`, and bulk-buy in `settings.spec.ts`. Record keyboard, announcement, axe and 320 CSS px evidence and complete the accessibility checklist in the PR.
