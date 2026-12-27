---
title: 'Story 10.3: Tabs for Phase 1 features'
type: 'feature'
created: '2026-12-27'
baseline_commit: '94ec1c5dd7e73942b4730bb1807cdf817e98c640'
status: 'in-progress'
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

**Acceptance Criteria (test that checks each):** recorded under Implementation Notes once the tests exist.

## Implementation Notes

## Spec Change Log

## Review Triage Log
