---
title: 'Story 10.3: Tabs for Phase 1 features'
type: 'feature'
created: '2026-12-27'
baseline_commit: '94ec1c5dd7e73942b4730bb1807cdf817e98c640'
status: 'in-review'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/docs/standards/accessibility-web.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The five tabs of Story 10.1 hold placeholders. Dividends, Night Shift, Shares, the Franchise tree, achievements and the Epic 7 settings, saving and diagnostics sections have no place in the game's screen (they sit below the page, or have no UI at all), and `core.achievements.list` still returns the name of a hidden achievement that is locked.

**Approach:** Fill the tabs. Map lists the region's locations as Won, Current or Locked in words. Upgrades shows each conquered location's dividend line ("Parish Green: £X/s") with its upgrade priced in seconds of income, Night Shift, and a Before you go panel. Shares shows the balance, the rate and the four Franchise upgrades with level, cost and effect. Achievements lists unlocked and locked ones and the bonus total, and a locked hidden one reads "Hidden achievement". Settings holds the Epic 7 settings, export, import and Copy diagnostics. Purchases dispatch the core's own actions. `core.achievements.list` gives a locked hidden achievement the name "Hidden achievement". Serves FR47, UX-DR2, G1. WCAG 1.3.1, 2.4.6, 2.4.10.

## Boundaries & Constraints

**Always:** No balance constant, item, region, event, franchise or target moves, and the golden report does not change (OD2). `SCHEMA_VERSION` does not bump: nothing here is saved, and the achievements list is derived from the saved ids. Game values come from `useGame`; UI-only state (what a purchase said) lives in `src/app/play-controller.ts` and reaches components through `PlayProps`. A purchase is never `disabled`: a press reaches the core, a refusal is said in words and in a polite live region (as Story 10.2). Cash, Shares, costs and levels go through `ui/format`. Every live region is mounted empty, `aria-live="polite"`, no `role="status"`. A tab's panel has an `h2` and a name from its tab; sections inside a panel are `h3`. Nothing is signalled by colour alone; native controls; 44 px targets.

**Never:** The keymap (10.4), the welcome-back and end-of-slice screens (10.5; the welcome-back offer stays where it is), the accessibility pass (10.6), axe in CI beyond the tests here (10.7), a restore-backup control, a new dependency, an edit to `.github/workflows/` or to `src/data`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Map | region 1, location index L, `win` set or not | each location: "Won" before L, "Current" at L (and "won, ready to move on" when `win`), "Locked" after, in text | N/A |
| No dividends | nothing conquered | Upgrades says there are none yet; Night Shift and Before you go still show | N/A |
| Dividend line | a conquered location | "Name: £X/s", its percentage, an Upgrade button naming the next percentage, the cost and its seconds of income | `insufficient`: "Not enough Cash" said politely |
| Dividend at cap | `maxed` | the line says it is at its cap; no button | N/A |
| Night Shift | level k of max | level, cost and seconds of income, effect per level, a Buy button | `insufficient` or `maxed`: said; maxed has no button |
| Before you go | the offer from the offers controller | text and button in the Upgrades tab; waiting boost: text only; game open: says so | N/A |
| Shares | Shares and rate | balance, rate per second, the four upgrades with level of max, effect now, cost in Shares, Buy | `insufficient`: "Not enough Shares" said; maxed: no button |
| Achievements | unlocked, locked, hidden locked, hidden unlocked | unlocked and locked by name with the word; hidden locked "Hidden achievement, locked"; hidden unlocked by name; the bonus total | the real name appears in no text, attribute or accessible name while locked |
| Core list | locked hidden achievement | `name` is "Hidden achievement"; `hidden` true | unlocked: the real name |
| Settings | a running game | the Epic 7 settings, export, import, Copy diagnostics in the tab | halted or failed game: drawn where they were |
| Each tab | opened | an `h2`, the tab's name on the panel, axe reports nothing | N/A |

</frozen-after-approval>

## Code Map

- `src/core/achievements/achievements.ts` (`list`) -- masks the name of a locked hidden entry; `AchievementLine` unchanged. Only `src/core/achievements/hidden.test.ts` and `src/sim/hidden-achievements.test.ts` read the list.
- `src/ui/Shell.tsx`, `App.tsx`, `app.css` -- panels are built from props, not a module constant; `App` hands the Settings content and the offers to `Shell`. `TabBar.tsx` and `tabs.ts` are unchanged.
- New `src/ui/MapTab.tsx`, `UpgradesTab.tsx`, `SharesTab.tsx`, `AchievementsTab.tsx`, `BeforeYouGo.tsx`, `upgrades.ts` (seconds of income, effect words). The Settings content is built in `App.tsx` (`settingsParts`).
- `src/ui/SettingsPanel.tsx`, `ExportSave.tsx`, `ImportSave.tsx`, `Diagnostics.tsx` -- a `nested` prop makes the heading an `h3`; the settings heading becomes "Preferences" so it differs from the tab's "Settings".
- `src/ui/OfflineOffers.tsx`, `src/app/offline-offers-controller.ts`, `src/app/main.ts` -- the before-you-go offer is hosted by the Upgrades tab (`hosted` flag); focus after its game closes goes to its panel.
- `src/ui/play.ts` (`PlayProps`, `NO_PLAY`), `src/app/play-controller.ts` -- `onBuyDividend`, `onBuyNightShift`, `onBuyFranchise` and `upgradeNote`, `sharesNote`.
- `src/core/state/derive.ts` (`dividends`, `nightShift`, `franchise`, `sharesPerSecond`, `achievementMultiplier`) -- read only. `DIVIDEND_UPGRADE_SECONDS`, `NIGHT_SHIFT_BASE_HOURS` and the growths are in `config.balance`.
- `tests/e2e/*.spec.ts` -- the Settings content moved into a tab: specs that read it open the tab first.
- Do not change: `src/data/*`, `src/core/state/*` behaviour, `.github/workflows/`.

## Tasks & Acceptance

**Execution:**
- [x] `src/core/achievements/hidden.test.ts`, `src/ui/tab-panels.test.ts`, `src/app/play-controller.test.ts`, `src/app/offline-offers-controller.test.ts`, `src/ui/shell-failure.test.ts`, `tests/e2e/tabs.spec.ts` -- failing acceptance tests first, own commit
- [x] `src/core/achievements/achievements.ts` -- mask the name
- [x] `src/ui/*.tsx`, `src/ui/upgrades.ts`, `src/ui/app.css` -- the five tabs, the heading level, the hosted before-you-go panel
- [x] `src/app/play-controller.ts`, `src/app/offline-offers-controller.ts`, `src/app/main.ts` -- purchases, notes, focus
- [x] `tests/e2e/*.spec.ts` -- open the Settings tab where the settings are read
- [x] `_bmad-output/implementation-artifacts/deferred-work.md` -- close or re-own each entry owned by this story

**Acceptance Criteria (test that checks each):**
- Map lists region 1's locations as won, current and locked in text -> `src/ui/tab-panels.test.ts` ("the Map tab") and `tests/e2e/tabs.spec.ts` ("the Map tab lists the locations as Won, Current and Locked in text").
- Upgrades shows each conquered location's dividend line, its upgrades with the cost in seconds of income, Night Shift and a Before you go panel -> `src/ui/tab-panels.test.ts` ("the Upgrades tab: dividends", "Night Shift", "Before you go and messages"), `src/app/play-controller.test.ts` ("buying a dividend upgrade, Night Shift and Franchise upgrades"), `src/app/offline-offers-controller.test.ts` ("hands the route to the focus function ...") and `tests/e2e/tabs.spec.ts` ("the Upgrades tab").
- Shares shows the balance, the rate and the four Franchise upgrades with level, cost and effect -> `src/ui/tab-panels.test.ts` ("the Shares tab") and `tests/e2e/tabs.spec.ts` ("the Shares tab").
- Achievements lists unlocked and locked, hides locked hidden names, shows the bonus total -> `src/ui/tab-panels.test.ts` ("the Achievements tab"), `tests/e2e/tabs.spec.ts` ("the Achievements tab").
- A locked hidden achievement's name is in no visible text or accessible name, and `core.achievements.list` stops returning it -> `src/core/achievements/hidden.test.ts` ("withholds the name of a locked hidden achievement ..."), `src/sim/hidden-achievements.test.ts` ("does not return the shipped names ...") and the two e2e checks above (page text, `aria` snapshot, labels, titles, markup).
- Settings holds the Epic 7 settings, export, import and Copy diagnostics -> `src/ui/settings-tab.test.ts`, `tests/e2e/tabs.spec.ts` ("the Settings tab") and the Settings-tab opening added to `tests/e2e/settings.spec.ts`, `transfer.spec.ts`, `play.spec.ts` and `shell-layout.spec.ts`.
- Each tab has a heading and an accessible name, and axe reports no violations -> `src/ui/tab-panels.test.ts` ("every tab"), `tests/e2e/tabs.spec.ts` ("each tab has a heading ...", "accessibility": every tab of a populated game, with messages and a maxed line).

## Implementation Notes

**SCHEMA_VERSION: no bump.** No payload field is added, removed, renamed or re-typed, and no cap, cost, `maxLevel`, band fraction or location moves. The achievements list is derived from the saved ids, so withholding a name changes nothing saved. OD2 holds: no file under `src/data` changed, and the harness does not read the list's name, so the golden report is unchanged (`make integration` confirms).

**What was built.**
- `core.achievements.list` returns `name: "Hidden achievement"` (`HIDDEN_NAME`) for a hidden achievement that is locked, and the real name once unlocked (`src/core/achievements/achievements.ts`).
- Five tab components (`MapTab`, `UpgradesTab`, `SharesTab`, `AchievementsTab`, and the Settings content `App` hands to `Shell`), with `BeforeYouGo` hosted by the Upgrades tab. `upgrades.ts` holds the seconds-of-income and effect wording; a test pins it to the cost the core reports.
- `PlayProps` gains `onBuyDividend`, `onBuyNightShift`, `onBuyFranchise`, `upgradeNote` and `sharesNote`; `createPlayController` dispatches the core's `buyDividend`, `buyNightShift` and `buyFranchise` and says each result politely, as it does for a buy.
- The Settings, Export, Import and Diagnostics sections take a `nested` prop: in the tab they are `h3` under the tab's `h2`, and the settings section reads "Preferences". With no running game (a halted game, a failed load) `App` draws them where they were, as `h2`.
- `OfflineOffers` takes `hosted`: the welcome-back offer and the live region stay in the offers section, the before-you-go offer moves to the Upgrades tab. The offers controller's `focusRegion` takes the route, so the closing mini-game returns focus to the panel of the offer that was played.

**Owner-to-confirm (OD10, simplest reading taken).**
1. A locked hidden achievement is listed as "Hidden achievement: locked" (so the player can see how many remain), not left out. The epic's two sentences ("hidden ones appear only once unlocked" and the placeholder name) were read as: the name appears only once unlocked.
2. `core.achievements.list` still returns a hidden entry's `id` (for example `cod-almighty`). No screen prints it, but it is the name in kebab case. Masking it too would change `src/sim/hidden-achievements.test.ts` and any caller matching on ids.
3. The Upgrades, Shares and Night Shift entries carry Buy buttons although the epic's criteria only say "shows". Without them no player could buy a dividend upgrade, a Franchise upgrade or a Night Shift level (the Night Shift deferred entry says no UI buys one).
4. The Achievements tab also lists the generated milestone families (next threshold), because the bonus total counts them.
5. Night Shift's cost is shown in seconds of income (7,200 at level 0) as the dividend's is, though the GDD prices it in hours.
6. The Map tab shows the region being played (region 1 in Phase 1), not a world map.
7. A zero price (no income at a new location) reads "Not enough Cash yet", because the core refuses it.
8. The settings section is renamed "Preferences" inside the tab, so the tab's "Settings" heading is not repeated.
10. The Buy amount control is in the Settings tab while the Buy buttons stay on the play screen, so changing the amount means opening another tab. The before-you-go offer is drawn only while the Upgrades tab is open (it was always on the page), with no cue on the tab bar. Both follow from the epic's tab criteria; owner to confirm.
9. The e2e specs that read the settings, export, import or diagnostics now open the Settings tab first, and the before-you-go specs open the Upgrades tab. The settings are not on the page until their tab is open.


## Spec Change Log

Recorded in the build's own review, 2026-12-27. The owner confirms each in the PR.

1. **Locked hidden row wording (matrix).** The matrix says "Hidden achievement, locked"; the screen reads "Hidden achievement: locked", the same `name: state` form as every row, and the tests assert it. Reason: one pattern for every row. Owner to confirm.
2. **Code Map names.** `Heading.tsx` (heading level by context) and `SettingsTab.tsx` were not built: the existing sections are plain components with no hooks (their tests call them as functions), so a `nested` prop sets the heading level, and `App` builds the Settings content. `TabBar.tsx` and `tabs.ts` needed no change. Corrected in place.
3. **Night Shift in seconds (matrix, Intent).** The GDD prices Night Shift in hours; the screen shows its cost in seconds of income like a dividend upgrade, as the epic's criterion says "cost in seconds of income".
4. **Zero price (matrix).** A row whose price is 0 (no income at a new location) says "No price yet: earn some income first" with "Not enough Cash yet", because the core refuses it. Found by the independent-style build review.
5. **Existing tests changed** (listed for the PR): `src/core/achievements/hidden.test.ts` expected `name: 'Cod Almighty'` for a locked hidden entry and now expects `'Hidden achievement'` (the criterion itself); `src/ui/shell-failure.test.ts` `namesIn` also walks a shell's `settingsTab` prop, since the import control moved inside it; `tests/e2e/transfer.spec.ts` finds the import preview by `getByRole('region', ...)` because `locator('section', {has})` now also matches the Tabs section around it. No bound, tolerance, time, count or seed moved.

## Review Triage Log

**Build's own review (bmad-build step 4), 2026-12-27.** Layers that ran, as subagents on Sonnet at high effort: Blind Hunter, Edge Case Hunter, Verification Gap. The Acceptance Auditor does not run in `bmad-build`; the independent `bmad-code-review` pass (with the Auditor) is recorded here when it runs. Verdicts are mine; reviewers' severities were disregarded.

| # | Layer | Finding | Verdict, disposition |
|---|---|---|---|
| 1 | Verification Gap | "Not enough ..." wording never asserted absent for an affordable row; zero-price branch untested | medium, patched: `tab-panels.test.ts` "the shortfall words"; mutant (short always true) killed |
| 2 | Verification Gap | `hosted` unproven: a duplicate before-you-go offer would pass | medium, patched: `offline-offers.test.ts` "a before-you-go offer hosted by the Upgrades tab", e2e count 0 in the offers region; mutant (hosted ignored) killed |
| 3 | Verification Gap | Map "last location" text unpinned | low, patched: `tab-panels.test.ts` |
| 4 | Verification Gap | `focusRegion` fallback when the panel is not drawn untested | low, deferred: owner story 10.6 (focus helper) |
| 5 | Verification Gap, Blind | spec lists `saves.spec.ts` | low, patched: spec corrected |
| 6 | Blind | spec bookkeeping (task boxes, log, status) and Code Map names stale | medium, patched: Spec Change Log 2, boxes ticked, this log |
| 7 | Blind | "Hidden achievement, locked" differs from the matrix | low, patched: Spec Change Log 1 |
| 8 | Blind, Edge | focus is lost when a purchase maxes out and removes its button | medium, deferred: owner story 10.6 (shared focus-return helper) |
| 9 | Blind, Edge | purchase notes persist and the live region re-mounts holding the old text; an identical refusal is not re-announced | medium, deferred: owner story 10.6 (live-region conventions, entry 2 of the 10.2 log) |
| 10 | Blind | existing test changes not listed; deferred entry says "page clock" | medium, patched: Spec Change Log 5; the entry reworded |
| 11 | Blind | Buy amount and before-you-go placement are usability changes | medium, patched: owner-to-confirm 10 |
| 12 | Blind, Edge | zero price shows "Costs £0" | low, patched: "No price yet" (Spec Change Log 4) |
| 13 | Blind | seconds figure re-derived from the formula; rounding in the pin | low, dismissed: the pin compares the formula with the core's cost over its income at levels 0 to 2; a non-integer retune would move the test, which is the point |
| 14 | Blind | Franchise effect words keyed on ids | low, patched: test that no config entry gets the generic text |
| 15 | Blind | no 44 px check in the new tabs | medium, patched: `tabs.spec.ts` "every button and control in every tab is named and at least 44 px" (the 320 px reflow per tab already ran in `shell-layout.spec.ts`) |
| 16 | Blind | halted-game fallback only tested in the fake DOM | low, deferred: owner story 10.7 (with the store-driven throw) |
| 17 | Blind | section landmarks repeat their headings; empty message wrappers | low, deferred: owner story 10.6 (screen-reader pass) |
| 18 | Blind | planning documents not updated | medium, patched: architecture and epics as-built notes |
| 19 | Blind | tautological "does not change what is saved" test; `AchievementsTab` reads the store at render | low, patched: test deleted; the second is false (the list reads only the saved ids and counts it subscribes to) |
| 20 | Edge | import preview pulls focus when the Settings tab is reopened | low, deferred: owner story 10.6 |
| 21 | Edge | Settings content sits inside the shell boundary | low, dismissed: a failed shell is followed by the stopped alert, which draws them on the page (as 10.2 finding 16) |
| 22 | Edge | levels and counts are raw numbers | low, dismissed: bounded by `maxLevel` and the achievement count; the buy note's `format` is for unbounded levels |
| 23 | Edge | Night Shift "5%" read as relative | low, patched: "raises what you earn while you are away by 5% of your income" |
| 24 | Blind | id of a hidden achievement still returned | owner to confirm (note 2) |
