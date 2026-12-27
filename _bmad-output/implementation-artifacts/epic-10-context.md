# Epic 10 Context: UI shell and polish

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

A player can play all of region 1 in a portrait-first, keyboard-accessible interface and reach the end-of-slice screen. This turns the finished core into a playable, accessible and verified Phase 1 test build, so the owner can judge whether the loop is fun (G1) while the balance harness still models the whole economy (G2). Epics 7 and 9 built only minimal accessible components; this epic builds the shell around them.

## Stories

- Story 10.1: Shell, layout and store hook
- Story 10.2: Play screen, share bar and rival events
- Story 10.3: Tabs for Phase 1 features
- Story 10.4: Keyboard play
- Story 10.5: Welcome-back and end-of-slice screens
- Story 10.6: Accessibility pass
- Story 10.7: End-to-end, accessibility and CI
- Story 10.8: Performance and bundle gates
- Story 10.9: Phase 1 exit verification

## Requirements & Constraints

- Portrait-first UI that reflows at 320 CSS px with no horizontal scroll and scales up to desktop. Phase 1 shows only the Map, Upgrades, Shares, Achievements and Settings tabs; Dimension and Arcade are absent.
- The whole game is playable by keyboard. The share bar is a progressbar with a numeric label; colour is never the only signal.
- Accessibility: WCAG 2.2 A and AA plus the adopted-by-default AAA criteria (1.4.6, 2.1.3, 2.2.6, 2.4.12, 2.4.13, 2.5.5). Any criterion set aside needs a reason recorded in the story and the PR. Each PR completes the UI checklist in `docs/standards/accessibility-web.md`. Reduced motion is honoured by the setting and by `prefers-reduced-motion`.
- Performance: 60 fps over a 10-minute active session and first load under 3 s on 4G; web bundle under 150 kB gzip. Gated in CI on desktop Chromium with 4x CPU throttle and Slow 4G, then checked by hand on the owner's iPhone SE (3rd generation), Safari.
- A hidden achievement's name must never appear in visible text or an accessible name while locked, and the core achievements list must stop returning it.
- Definition of done for every story: the Epic 1 gates plus the UI checklist. No story changes balance, so no harness run is needed. A story that changes what a save holds states whether `SCHEMA_VERSION` bumps (it is 4; the Timing setting change keeps it).
- Phase 1 exit (Story 10.9): harness targets pass on nominal bounds for `idle`, `active` and `baseline` on seeds 1 to 5 (first location win 5 to 15 min, region complete 1 to 3 h), with no tolerance pass unless the owner records an exception. The owner completes a full playthrough checklist and records a fun verdict.

## Technical Decisions

- UI is Preact, a thin layer over the runtime store: `ui/` only reads store snapshots and dispatches actions. No component holds game state.
- `useGame(selector)` is a small custom hook over `getSnapshot`/`subscribe` (no `preact/compat`). Selectors return primitives or stable references, so a component re-renders only when its slice changes. Lists use stable item-ID keys.
- Per-frame effects are CSS animations toggled by class, never component state. Nothing runs on `requestAnimationFrame` while hidden.
- All numbers go through `ui/format` (named, scientific, logarithmic), built in Story 7.5.
- The key map is one table in `ui/input/keymap.ts`. Shortcuts for digits and `B` work only while the play area has focus and can be turned off in Settings (WCAG 2.1.4). A handler must ignore events a mini-game has already handled (`defaultPrevented`). Held keys stay within the core's `CLICK_CAP`, enforced in the core.
- `data/artSlots.ts` lists fixed art slots (stand per tier, rival shop per region, customer per type, map tiles); Phase 1 renders placeholder cards so Phase 5 art needs no layout change.
- Settings live in `sc:settings` (version 1), including Reduced motion, Timing (Relaxed today; Story 10.6 adds Standard, Relaxed x2 and Customers wait), and keyboard shortcuts.
- Shell errors show a fixed plain message with no error text or stack, and the message goes to `errors`. Story 10.1 owns fatal-error routing: how a failed runtime step reaches the UI, what boot failure shows (a blank page today), and where listener and `onEvents` errors go (they are effectively silent today). Each `deferred-work.md` entry with `owner: story 10.1` must be read before that story starts.
- Accessibility conventions (Story 10.6): every live region is mounted empty before its first message and uses `role="status"`; `role="alert"` wraps error text only; an identical consecutive message is announced again. One shared focus-return helper moves focus when a focused control leaves the page, never to `<body>`. The reduced-motion class moves to `document.documentElement` so overlays outside `<main>` are covered. Sausage Catch announces catches, burnt catches and misses, at most once a second.
- Testing: component tests for `useGame` and the keymap; Playwright for end-to-end with `@axe-core/playwright` (a new dependency) on every tab; a keyboard-only test plays a location to Move on. `make integration` runs the harness and the e2e suite. Do not edit `.github/workflows/`; `ci.yaml` already installs Chromium.

## UX & Interaction Patterns

- Main screen: the stand faces the rival, the share bar runs across the top, the item list sits below. Grill Master is focused by default on the Map tab.
- Tabs follow the `role="tablist"` pattern with arrow-key movement. Every control is a native element with an accessible name, a visible focus indicator and a target size meeting 2.5.5.
- A won location shows a Move on button; nothing advances until the player presses it. A click shows feedback even when the cap ignores it.
- Rival events and Food critic boosts show name, effect, time left and progress as text, with start and end announced politely. A Bulk order announcement states the Cash paid.
- A customer's free reward (Take) is one Tab from the customer button. Customers, events, dialogs and mini-games can be opened, acted on and dismissed by keyboard, with focus returning where it was.
- Welcome-back dialog shows time away, credited time, Cash and Shares earned, whether the cap was hit, and share before and after (how far the rival pulled ahead), with the x2 play, before-you-go boost and close, all keyboard-reachable with no focus trap.
- End-of-slice screen follows the region-complete achievement, says Phase 1 ends here, notes bulk-buy is unlocked, offers to keep playing the won location, and shows again on reload without repeating the achievement.
- Mini-game views carry instructions, a Paused overlay with a resume button and on-screen touch buttons. A "DEBUG BUILD" strip shows on dev builds.

## Cross-Story Dependencies

- 10.1 builds the shell, `useGame` and fatal-error routing that 10.2 to 10.5 build on; 10.2 reuses Epic 9's customer component and Story 7.5's formatter.
- 10.6 runs after 10.1 to 10.5 have built the screens and before 10.7 adds axe to CI; it also carries the manual screen-reader pass and the `owner: story 10.6` deferred entries.
- 10.7 follows 10.6 and adds the e2e and axe checks; 10.8 and 10.9 come last. 10.9 reads the `owner: story 10.9` deferred entries and updates the GDD, architecture and epics for any behaviour that changed.
- Depends on Epics 7 (settings, format, export and import), 9 (customer, mini-game host, Sausage Catch, offline offers) and Epic 6 (welcome-back and before-you-go records). Phase 2 starts only after 10.9.
