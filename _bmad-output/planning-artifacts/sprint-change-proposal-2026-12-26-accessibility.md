# Sprint Change Proposal: Epic 10 accessibility story

- **Date:** 2026-12-26
- **Trigger:** Epic 9 retrospective action 2 (`sprint-status.yaml` item `epic-9-retro-item-78-…`), which also covers `epic-7-retro-item-62-…` (one named accessibility story in Epic 10) and `epic-8-retro-item-72-…` (hidden name, Buy amount announcement, text spacing, toast burst and redraw gaps).
- **Mode:** incremental; every proposal below was approved by the owner one by one in the session. The four decisions in section 3 were the owner's.
- **Scope:** Moderate. Planning documents change in this PR; the code lands in the new Story 10.6 and in Stories 10.2 to 10.5 as they are built. No done story reopens.

## 1. Issue summary

Epic 10 had accessibility criteria in Story 10.1 (320 px reflow, focus indicator, reduced motion) and Story 10.6 (axe, keyboard-only play) only. Epics 7 to 9 left 41 `deferred-work.md` entries owned by `epic 10`; about 26 of them are accessibility gaps that no story owned by name. The UI checklist items for 1.4.12 text spacing (PRs #73, #75, #76, #77) and 320 px reflow (Story 7.2 and 7.6 screens, and the Epic 9 customer, host and game screens) were never measured.

Evidence, by summary text in `deferred-work.md` and from the Epic 9 retro (L5, action 2):

1. **WCAG 2.2.1 Timing Adjustable is not met as written.** Customers stay 15 s (30 s under Relaxed timing) and now carry a reward (Story 9.2). 2.2.1 needs the limit turned off, adjustable over at least 10x, or extendable; x2 plus Dismiss is none of these, and the reward is not essential to the limit (Story 9.1 entry "WCAG 2.2.1 Timing Adjustable asks…").
2. **Take sits behind the open offer.** A keyboard user needs Tab, Enter, Tab, Enter inside the stay to take the free reward (Story 9.2 entry).
3. **Live regions and focus.** Regions mounted already holding their text, `role="alert"` on whole sections, identical messages not re-announced, `aria-live` used instead of `role="status"` because of an unscoped debug locator, and focus falling to `<body>` after Dismiss, expiry, a refused Play, Cancel or Replace, and Start a new game (Stories 7.2, 7.4, 7.6, 9.1, 9.3, 9.6 entries).
4. **Numbers.** No screen yet prints a `Big` through `format`, and its scientific forms read letter by letter (Story 7.5 entry).
5. **Sausage Catch.** Non-visual play is impossible (Story 9.4 entry); a keyboard-only player reaches the top band (22) on about 20% of seeds at one lane per 800 ms (Story 9.4 review question 1); the Burnt label clips at 200% text.
6. **Mini-game cooldown** is learned only by pressing Play (Stories 9.5, 9.6 entries).

## 2. Impact analysis

- **Epic impact:** Epic 10 gains a named Story 10.6, Accessibility pass. Today's 10.6, 10.7 and 10.8 become 10.7, 10.8 and 10.9. Order is unchanged otherwise. No other epic is affected; Phase 2 mini-games inherit the D37 rule.
- **Story impact:** new Story 10.6; Stories 10.2, 10.3 and 10.4 each gain one criterion; Story 10.9 (exit) gains a keyboard-only Sausage Catch checklist line.
- **Artefact conflicts:** `epics.md` (NFR4, Epic 10 header, Stories 10.2 to 10.9, Open Items rows 5, 7, 11); GDD (Accessibility, Settings, decisions D36 and D37) and the decision log (D35 story number, D36, D37); `game-architecture.md` §6.8 customers, §9.1 settings, §16 accessibility; `prd.md` M4 story number; `sprint-status.yaml`; `deferred-work.md` owners. UX: the GDD holds the UX (UX-DR1 to UX-DR9); no separate UX document.
- **Technical impact (in Story 10.6, not this PR):** `sc:settings` gains a timing level and bumps its own `SETTINGS_VERSION` (1 to 2, `relaxedTiming: true` read as Relaxed). `src/core/customers/customers.ts` schedules no `customerLeave` under Customers wait and draws the next spawn after a serve or dismissal. The customer and its boundaries are never saved (architecture §6.8, `UNSAVED_BOUNDARY_KINDS`), so **`SCHEMA_VERSION` stays 4**. The harness profiles keep Standard timing, so no balance target moves.

## 3. Recommended approach

**Direct adjustment.** Add one named story and route the screen-specific gaps to the stories that build those screens. Rollback is not relevant (nothing shipped is wrong, only unfinished); an MVP review is not needed (NFR4 keeps its scope, and the change is how 2.2.1 is met).

Owner decisions in the session:

| # | Question | Decision |
|---|---|---|
| 1 | Where does the named story sit? | New Story 10.6, after the screens (10.1 to 10.5) and before axe in CI; renumber 10.6 to 10.8 as 10.7 to 10.9 |
| 2 | How is 2.2.1 met? | A Customers wait level of the Timing setting (turn off); mini-games keep x2 under the essential exception (D36) |
| 3 | Sausage Catch non-visual play and the keyboard top band? | Announced catches and misses plus a recorded 1.1.1 exception (optional game, free reward always offered); the top band goes to the Phase 1 playtest, controls unchanged (D37) |
| 4 | Review mode | Incremental |

- **Effort:** low for this PR (documents); medium for Story 10.6 (settings level and customer scheduling, live-region and focus conventions across about ten components, Playwright reflow and text-spacing runs, a manual screen-reader pass).
- **Risk:** low. Customers wait changes only the shell setting and customer scheduling; the core keeps the one-customer-at-a-time rule.
- **Timeline:** Epic 10 grows by one story.

## 4. Detailed change proposals (all approved)

### P1. New Story 10.6: Accessibility pass (`epics.md`)

Inserted after Story 10.5; full text as applied in `epics.md`. Serves FR48, NFR4, NFR5, UX-DR3, UX-DR5, UX-DR6; WCAG 1.1.1, 1.3.1, 1.4.4, 1.4.10, 1.4.12, 2.1.1, 2.2.1, 2.4.3, 4.1.2, 4.1.3. Criteria: the Timing setting with Customers wait (D36); Take one Tab from the customer; every live region mounted empty with `role="status"` and `role="alert"` on error text only, identical messages re-announced, debug locators scoped; focus moved through one helper to a named target whenever a focused control leaves, and `detail` 0 clicks refocusing the play area; the cooldown shown before Play; `format` accessible text read as words; every screen at 320 px, with 1.4.12 overrides and at 200% text; reduced motion on `document.documentElement`; Sausage Catch announcements and the D37 exception; a manual screen-reader pass with the UI checklist for every screen.

### P2. Criteria added to Stories 10.2, 10.3 and 10.4

- **10.2:** a running Food critic boost shows its multiplier and time left as text and announces its end; a Bulk order's announcement states the Cash paid.
- **10.3:** a locked hidden achievement's visible text and accessible name never contain its name, and `core.achievements.list` stops returning it.
- **10.4:** the shortcut handler ignores `defaultPrevented` events, so a game key never also buys an item or changes the buy amount.

### P3. Renumbering

10.6 to 10.7 (End-to-end, accessibility and CI), 10.7 to 10.8 (Performance and bundle gates), 10.8 to 10.9 (Phase 1 exit verification), in `epics.md` (headings, Open Items rows 5, 7 and 11, carry notes), `sprint-status.yaml` (keys, item 82 text), `deferred-work.md` owner lines, `prd.md` M4, GDD decision log D35, and the comment in `playwright.config.ts`. Retros, earlier specs and the earlier 2026-12-26 proposal stay as written (historical record). Story 10.9 gains: "the checklist includes a keyboard-only Sausage Catch run (arrow keys only), with a note on whether the top band is reachable (D37)".

### P4. `deferred-work.md` re-owning

- **To `story 10.6` (21):** Settings, Diagnostics and Problems pass; `reduced-motion` on `<main>`; `aria-live` versus `role="status"`; `format` a11y text; LoadFailed import inside `role="alert"`; LoadFailed and RestoredNotice regions; focus after Dismiss and `onNewGame`; the achievement toast burst on load; the Buy amount control unannounced, its untested redraw and its text spacing; focus on customer expiry; an identical arrival not re-announced; the 2.2.1 extend entry (decided: D36); Take behind the offer; the host's first announcement; Sausage Catch non-visual play (decided: D37); Burnt label clipping; the `refocusPlayArea` half of the `detail` 0 entry; the cooldown learned by pressing; focus and re-announcement after a refused Play. The existing `story 10.6` entry for the manual screen-reader pass (T8) now means the new story.
- **Split:** the `MiniGameHost` view-map half of the `detail` 0 entry becomes its own entry, `owner: unassigned` (read when a second mini-game is added).
- **To other stories:** boost indicator to `story 10.2`; hidden achievement name to `story 10.3`; `defaultPrevented` and the `keyboardShortcuts` half of the sound and shortcuts entry to `story 10.4`; before-you-go placement to `story 10.5`; axe (T4) to `story 10.7`; the two exit-playthrough entries to `story 10.9`.
- **Unchanged (`owner: epic 10`, not accessibility):** 21 entries: autosave re-arm, the welcome-back boost line and boost-waiting state, `boostSharesEarned`, the buy buttons' `buyAction` wiring, the welcome-back listener, cooldown selector, dismiss action and `shareBefore`, `pageshow`, `applyResult`, shares-only summary, damaged-current backup, restore-backup control, Blob revoke, `saveNow` `onResult`, the `mount()` unsubscribe, host styling and redraw, the `*.testing.ts` lint rule, the `opened` flag, the boost-across-settle wording, and the mini-game pause button and forfeit confirmation. (The session counted 18; the edit pass found 21, the same set plus the three named first above, none of them accessibility.)

### P5. GDD

Accessibility "Timing gap" rewritten for the three-level Timing setting (D36), a new "Non-visual play" bullet (D37), Settings lists "Timing (Standard, Relaxed, Customers wait)", and D36 and D37 added to the GDD decision table and the decision log.

### P6. Architecture, NFR4, sprint status

- `game-architecture.md` §6.8 customers: under Customers wait no `customerLeave` is scheduled and the next spawn is drawn on a serve or dismissal; `SCHEMA_VERSION` stays 4.
- §9.1 settings (the session said §11; settings live in §9.1): `sc:settings` version 2 with a timing level (planned, Story 10.6; the spec settles the exact shape).
- §16: the Timing bullet follows D36; four conventions added (live regions, focus-return helper, reduced motion on the root, the D37 exception).
- `epics.md` NFR4: 2.2.1 met through the Timing setting's Customers wait level, with the mini-game clock under the essential exception (D36). Epic 10's header names Story 10.6 as its accessibility story.
- `sprint-status.yaml`: `10-6-accessibility-pass` added (backlog); `epic-7-retro-item-62`, `epic-8-retro-item-72` and `epic-9-retro-item-78` set to `done`.

## 5. Implementation handoff

| Who | What | Done when |
|---|---|---|
| Agent, this PR (`agent/docs/epic-10-a11y-correct-course`) | P1 to P6 document edits, this proposal, the `playwright.config.ts` comment | Owner approves the PR |
| Developer agent, Stories 10.2 to 10.5 | The P2 criteria and the entries re-owned to them | Each story's own review |
| Developer agent, Story 10.6 | P1, including the `sc:settings` bump with its migration test, and the 21 entries | Every criterion met; the manual screen-reader pass and UI checklist in the PR |
| Owner | Merge; play the keyboard-only Sausage Catch run in Story 10.9 | — |

Success criteria: Epic 10 has one named accessibility story; every accessibility entry formerly `owner: epic 10` names a story; 2.2.1 has a conforming mechanism (D36) and the Sausage Catch exception is recorded (D37).
