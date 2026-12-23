---
title: 'Story 8.3: Hidden joke achievements'
type: 'feature'
created: '2026-12-23'
baseline_commit: '7575f33fa42e95fa559bfd10948a07570a52d637'
status: 'in-progress'
route: 'dispatch'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The GDD's three hidden jokes do not exist, so a player who plays oddly earns nothing, and the achievement list has no way to say "show this only once earned". Serves FR37a, G1 (epics.md, Story 8.3). Balance-affecting (marked with the balance sign). Changes the payload: `SCHEMA_VERSION` 2 to 3.

**Approach:** Add Cod Almighty, Mushy Pea Soup and Wrong Sauce to `data/achievements.ts`, each +1% like any other, with a `hidden` flag the derived list (`core.achievements.list`) carries. Three new condition shapes: a win with no counted click in the location (a saved per-location click count, reset by Move on), a rival event that ran out (a new `eventExpired` core event), and a counter reached while an item is still at level 0. Retune within owner decision OD3b only if the harness needs it.

## Boundaries & Constraints

**Always:**
- Cod Almighty: wins a location while that location run holds zero counted clicks; one counted click (a click that paid) prevents it for that location. A capped click is not counted.
- Mushy Pea Soup: the `free-mushy-peas` event reaches its natural end uncountered. An early counter, Move on mid-event and a reload mid-event (the active event is never saved) all prevent it.
- Wrong Sauce: Grill Master at `wrongSauceLevel` (100, a config key in `data/achievements.ts`) while the location run holds no Condiment Station. Both reset on Move on, so it is per location run.
- Each of the three reads state or the outbox the way the existing kinds do; unlocked once, +`ACHIEVEMENT_BONUS` each.
- `SCHEMA_VERSION` 3: `migrations[2]` sets `locationClicks` to the save's total `clicks` (a conservative upper bound: a mid-location v2 save cannot falsely earn Cod Almighty, and one with no clicks yet is correct at 0); `tests/fixtures/saves/v3.json` from `npm run fixture:save`; `v1.json` and `v2.json` are never regenerated.
- A table test per achievement: fires at the right time and not otherwise.

**Never:** Change `ACHIEVEMENT_BONUS`, targets, `TOLERANCE`, formulas or the OD1 thresholds. Add generated families (8.4) or the bulk-buy and auto-counter consumers (8.5). Show hidden achievements in the UI (Epic 10). Edit `.github/workflows/`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected | Error Handling |
|----------|--------------|----------|----------------|
| Cod Almighty | win with `locationClicks` 0, then with 1 | unlocks only at 0 | N/A |
| Cod Almighty after Move on | clicks in location 1, Move on, win location 2 unclicked | unlocks in location 2 | N/A |
| Cod Almighty on a load | v3 save with `win` set and `locationClicks` 0 | unlocks on load | N/A |
| v2 save mid-location | `clicks` > 0 | `locationClicks` = `clicks`, cannot earn it there | N/A |
| Mushy Pea Soup | event runs to its end; an early counter; Move on mid-event; save and load mid-event | unlocks only for the first | N/A |
| Other events | any other rival event ends | no unlock | N/A |
| Wrong Sauce | Grill Master 99 / 100 with no Condiment Station; 100 with one owned | unlocks only at 100 with none | N/A |
| Derived list | config order | each entry has `hidden` and `unlocked` | N/A |
| Config | `winWithoutClicks` with a stray key; `counterWithoutItem` with an unknown item or a fractional threshold; `eventExpired` with an unknown event id | refused with the path | `ConfigError` |
| Save | `locationClicks` above `clicks`, or negative | refused | `SaveError('invalid')` |
| Harness | four CI profiles, seeds 1-5 | every target passes | N/A |

</frozen-after-approval>

## Code Map

- `src/data/achievements.ts` -- list, `HAND_MADE_THRESHOLDS`; add the three entries and `wrongSauceLevel`.
- `src/core/config/schema.ts` -- `ConditionSchema` kinds, `ACHIEVEMENT_EVENT_TYPES`, `EVENTS_WITH_ID`, the cross-checks (item known, whole counter); `hidden` on `AchievementSchema`.
- `src/core/achievements/achievements.ts` -- `met` switch; add `list(state)`. `src/core/index.ts` exposes it.
- `src/core/state/types.ts`, `state.ts` -- `locationClicks` on `GameState`, `initialState`, `serializeState`; `eventExpired` in `GameEvent`.
- `src/core/state/apply.ts` (`clickTrain`) counts it; `moveon.ts` resets it; `src/core/rival/events.ts` (`eventEnd`) raises `eventExpired`.
- `src/core/save/payload.ts` -- schema and reader; `migrations/index.ts` (`SCHEMA_VERSION`, `migrations[2]`), new `migrations/v2.schema.ts`.
- `src/sim/save-fixture.ts`, `tests/fixtures/saves/v3.json`, `tests/fixtures/reports/phase1.json`.
- Tests: `src/core/achievements/hidden.test.ts` (new), `src/core/save/hidden-save.test.ts` (new), `src/sim/hidden-achievements.test.ts` (shipped config), `src/sim/save-fixtures.test.ts`, `src/core/save/achievements-save.test.ts` and `default-chain.test.ts` (schema version), `src/sim/night-shift-policy.test.ts`, `src/sim/offline-profiles.test.ts` (held ids from config).

## Tasks & Acceptance

**Execution:**
- [ ] Tests first in their own `test:` commit (red for the right reason).
- [ ] `locationClicks`, `eventExpired`, condition kinds, `hidden`, `list`, data entries.
- [ ] v3 payload, `migrations[2]`, `v3.json`.
- [ ] Harness before and after, retune only if a target fails, golden regenerated with the exact "what moved" statement.
- [ ] Docs (architecture 6.7 and 9, testing.md, epics.md as built), deferred-work (`resolved:` or re-owned), spec and sprint status.

**Acceptance Criteria:** the five Given/When/Then blocks of epics.md Story 8.3, each mapped to a test in the PR.

## Implementation Notes

## Spec Change Log

## Review Triage Log

## Design Notes

**Owner-to-confirm readings** (documents silent; simplest reading taken):
- "Counted clicks in that location" is `locationClicks`, a per-location run count saved in the payload (owner decision OD6) and reset by Move on. A win recorded while it is 0 unlocks; the achievement is permanent.
- Mushy Pea Soup needs the event to reach its natural end. A new `eventExpired { at, id }` core event marks that (the existing `eventCountered` marks only an early end). Move on and a reload void a running event, so neither earns it.
- "The achievement list is derived" is read as a pure function of the state, `core.achievements.list(state)`, returning `{ id, name, hidden, unlocked }` in config order; the UI (Epic 10) decides how to show a hidden one.
- Wrong Sauce reads state (Grill Master level and Condiment Station level in the same location run), so it holds on a load.
- The v2 to v3 default for `locationClicks` is the total `clicks`, never lower.

## Verification

**Commands:**
- `scripts/toolchain-check.sh`, `make lint unit` -- expected: pass
- `npm run sim -- --phase 1 --profile idle,active,baseline,activeHeld --seeds 1-5`, `npm run sim:nightly`, `make integration` -- expected: pass
- `npm run test:e2e` -- expected: pass (the Copy diagnostics e2e pins the schema version)
