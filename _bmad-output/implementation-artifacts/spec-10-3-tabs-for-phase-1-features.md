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
- `src/ui/Shell.tsx`, `TabBar.tsx`, `tabs.ts`, `App.tsx`, `app.css` -- panels are built from props, not a module constant; `App` hands the Settings content and the offers to `Shell`.
- New `src/ui/MapTab.tsx`, `UpgradesTab.tsx`, `SharesTab.tsx`, `AchievementsTab.tsx`, `SettingsTab.tsx`, `BeforeYouGo.tsx`, `Heading.tsx` (heading level by context), `upgrades.ts` (seconds of income, effect words).
- `src/ui/SettingsPanel.tsx`, `ExportSave.tsx`, `ImportSave.tsx`, `Diagnostics.tsx` -- headings through `Heading`; the settings heading becomes "Preferences" so it differs from the tab's "Settings".
- `src/ui/OfflineOffers.tsx`, `src/app/offline-offers-controller.ts`, `src/app/main.ts` -- the before-you-go offer is hosted by the Upgrades tab (`hosted` flag); focus after its game closes goes to its panel.
- `src/ui/play.ts` (`PlayProps`, `NO_PLAY`), `src/app/play-controller.ts` -- `onBuyDividend`, `onBuyNightShift`, `onBuyFranchise` and `upgradeNote`, `sharesNote`.
- `src/core/state/derive.ts` (`dividends`, `nightShift`, `franchise`, `sharesPerSecond`, `achievementMultiplier`) -- read only. `DIVIDEND_UPGRADE_SECONDS`, `NIGHT_SHIFT_BASE_HOURS` and the growths are in `config.balance`.
- `tests/e2e/*.spec.ts` -- the Settings content moved into a tab: specs that read it open the tab first.
- Do not change: `src/data/*`, `src/core/state/*` behaviour, `.github/workflows/`.

## Tasks & Acceptance

**Execution:**
- [ ] `src/core/achievements/hidden.test.ts`, `src/ui/tab-panels.test.ts`, `src/app/play-controller.test.ts`, `src/app/offline-offers-controller.test.ts`, `src/ui/shell-failure.test.ts`, `tests/e2e/tabs.spec.ts` -- failing acceptance tests first, own commit
- [ ] `src/core/achievements/achievements.ts` -- mask the name
- [ ] `src/ui/*.tsx`, `src/ui/upgrades.ts`, `src/ui/app.css` -- the five tabs, the heading level, the hosted before-you-go panel
- [ ] `src/app/play-controller.ts`, `src/app/offline-offers-controller.ts`, `src/app/main.ts` -- purchases, notes, focus
- [ ] `tests/e2e/*.spec.ts` -- open the Settings tab where the settings are read
- [ ] `_bmad-output/implementation-artifacts/deferred-work.md` -- close or re-own each entry owned by this story

**Acceptance Criteria (test that checks each):**
- Map lists region 1's locations as won, current and locked in text -> `src/ui/tab-panels.test.ts` ("the Map tab") and `tests/e2e/tabs.spec.ts` ("the Map tab lists the locations as Won, Current and Locked in text").
- Upgrades shows each conquered location's dividend line, its upgrades with the cost in seconds of income, Night Shift and a Before you go panel -> `src/ui/tab-panels.test.ts` ("the Upgrades tab: dividends", "Night Shift", "Before you go and messages"), `src/app/play-controller.test.ts` ("buying a dividend upgrade, Night Shift and Franchise upgrades"), `src/app/offline-offers-controller.test.ts` ("hands the route to the focus function ...") and `tests/e2e/tabs.spec.ts` ("the Upgrades tab").
- Shares shows the balance, the rate and the four Franchise upgrades with level, cost and effect -> `src/ui/tab-panels.test.ts` ("the Shares tab") and `tests/e2e/tabs.spec.ts` ("the Shares tab").
- Achievements lists unlocked and locked, hides locked hidden names, shows the bonus total -> `src/ui/tab-panels.test.ts` ("the Achievements tab"), `tests/e2e/tabs.spec.ts` ("the Achievements tab").
- A locked hidden achievement's name is in no visible text or accessible name, and `core.achievements.list` stops returning it -> `src/core/achievements/hidden.test.ts` ("withholds the name of a locked hidden achievement ..."), `src/sim/hidden-achievements.test.ts` ("does not return the shipped names ...") and the two e2e checks above (page text, `aria` snapshot, labels, titles, markup).
- Settings holds the Epic 7 settings, export, import and Copy diagnostics -> `src/ui/settings-tab.test.ts`, `tests/e2e/tabs.spec.ts` ("the Settings tab") and the Settings-tab opening added to `tests/e2e/settings.spec.ts`, `transfer.spec.ts`, `saves.spec.ts`.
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
9. The e2e specs that read the settings, export, import or diagnostics now open the Settings tab first, and the before-you-go specs open the Upgrades tab. The settings are not on the page until their tab is open.


## Spec Change Log

## Review Triage Log
