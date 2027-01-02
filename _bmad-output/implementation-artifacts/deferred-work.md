## Deferred from: Epic 7 post-epic fixes (2026-12-22)

- source_spec: `_bmad-output/implementation-artifacts/spec-post-epic-7-fixes.md`
  summary: If `startNewGame()` succeeds on the all-keys-failed screen and `mount` then throws, the failed screen stays live (its import form works) beside a running game with an armed autosave, and an import would write under it. `leave` in `src/app/transfer-controller.ts` disposes only after its action returns.
  evidence: Edge Case Hunter, post-epic 7 build review; `controller.leave(() => mount(result.startNewGame()))` in `showFailure`, `src/app/show-failure.ts`.
  owner: story 10.1
  resolved: Story 10.1 (2026-12-27): `onNewGame` in `src/app/show-failure.ts` catches a failed `mount`, stops the started game's autosave and runtime, shows the boot failure screen, and the import controller is left by `leave`, so no import can write under the stopped game. Tested in `src/app/show-failure.test.ts` ("stops the started game and shows the boot failure when mounting it throws", "leaves the import screen once the mount has failed").
- source_spec: `_bmad-output/implementation-artifacts/spec-post-epic-7-fixes.md`
  summary: The all-keys-failed screen has no Copy diagnostics, so an import error reported there reaches `problems.errors()` and the console but cannot be copied, and the reload that follows discards it. Story 10.1 should give the failure screen the diagnostics control.
  evidence: Edge Case Hunter, post-epic 7 build review; `showFailure` in `src/app/show-failure.ts` builds no diagnostics controller.
  owner: story 10.1
  resolved: Story 10.1 (2026-12-27): `createShowFailure` takes a `diagnostics` supplier and passes it to the screen; `main.ts` builds it from `createBareDiagnostics` (`src/app/diagnostics.ts`: version, browser, errors, no save) and the Diagnostics text says it holds no save. Tested in `src/app/show-failure.test.ts` ("hands the shell the diagnostics control") and `src/app/diagnostics.test.ts` ("diagnostics without a save").
- source_spec: `_bmad-output/implementation-artifacts/spec-post-epic-7-fixes.md`
  summary: Nothing tests the `reportError` wiring in `src/app/main.ts`: replacing it with a no-op at its `createTransferController` or its `commitToGame` call leaves every test green (mutant M9). The failure screen's half (M10) is covered by `src/app/show-failure.test.ts` since the runtime split. What remains is a unit test of the `main.ts` game-screen wiring, which needs that wiring extracted into a factory like `createShowFailure`, or an e2e test with a rejecting import that checks the Copy diagnostics text.
  evidence: Verification Gap reviewer, post-epic 7 build review.
  owner: story 10.7
  re-owned: Story 10.1 (2026-12-27): the function is now `createReportError` (`src/app/report-error.ts`, tested in `src/app/report-error.test.ts`), and `prepareImport`, `onFile` and `attempt` call it (tests in `src/app/transfer.test.ts` and `src/app/transfer-controller.test.ts`). What is still untested is that `main.ts` hands it to `createTransferController`, `commitToGame` and `createShowFailure`; the e2e test with a rejecting import and the Copy diagnostics text is an end-to-end check, which Story 10.7 owns.
  resolved: Story 10.7 (2026-12-27): two e2e cases in `tests/e2e/failures.spec.ts`, "an import whose commit rejects says nothing was imported, and the cause is in Copy diagnostics" (the `commitToGame` hand-over) and "an export that cannot be prepared says so, and the cause is in Copy diagnostics" (the controller's own). A mutant that passes a no-op `reportError` to `commitToGame`, and one that passes it to `createTransferController`, each fail their case. The all-keys-failed screen's hand-over stays covered by `src/app/show-failure.test.ts`.
- source_spec: `_bmad-output/implementation-artifacts/spec-post-epic-7-fixes.md`
  summary: `prepareImport` in `src/app/transfer.ts` catches a throw that is not a `SaveError` and returns the plain failure message without reporting it, so an unexpected error while checking an import never reaches Copy diagnostics.
  evidence: Edge Case Hunter, post-epic 7 review (finding 15).
  owner: story 10.1
  resolved: Story 10.1 (2026-12-27): `prepareImport` takes a `reportError` and reports a throw that is not a `SaveError` (a refusal is not reported). Tested in `src/app/transfer.test.ts` ("prepareImport reporting").
- source_spec: `_bmad-output/implementation-artifacts/spec-post-epic-7-fixes.md`
  summary: The `onFile` read-failure handler and the bare `catch {}` in `exportProps.attempt` (`src/app/transfer-controller.ts`) swallow their errors, so a file that cannot be read or an export that throws is not in Copy diagnostics.
  evidence: Edge Case Hunter, post-epic 7 review (finding 16).
  owner: story 10.1
  resolved: Story 10.1 (2026-12-27): both call `deps.reportError` before showing their message. Tested in `src/app/transfer-controller.test.ts` ("swallowed errors reach reportError").
- source_spec: `_bmad-output/implementation-artifacts/spec-post-epic-7-fixes.md`
  summary: The save size limit has three copies (`MAX_SAVE_CHARS` in `src/core/save/index.ts`, `MAX_FILE_BYTES` in `src/app/transfer-controller.ts`, and the literal "1,048,576" in messages and `tests/e2e/transfer.spec.ts`); export one constant for the character limit and build the messages from it. The failure text "This save could not be read." is also written in both `failureOf` (`save-store.ts`) and `prepareImport`.
  evidence: Epic 7 retro finding F3, disposition "defer the size-limit export (low)". The `Date.now()` seed in `src/app/main.ts` is accepted by the retro and has no entry.
  owner: unassigned
- source_spec: `_bmad-output/implementation-artifacts/spec-post-epic-7-fixes.md`
  summary: Story 7.2's acceptance criterion (`epics.md`) and `_bmad-output/test-artifacts/test-design-qa.md` P0-33 say `current` "older than" `backup:1`, but the as-built check is the absolute difference (architecture 9.2 now says so). Reword the criterion and P0-33 to match when the owner next edits them.
  evidence: Acceptance Auditor, post-epic 7 review (finding 2).
  owner: unassigned
  resolved: owner, 2026-12-22, "all recommended" on PR #78: both reworded to the absolute difference (agent/docs/epic-7-owner-answers).

## Deferred from: Story 7.6 (2026-12-22)

- source_spec: `_bmad-output/implementation-artifacts/spec-7-6-settings-and-copy-diagnostics.md`
  summary: The buy-amount setting is stored and its control is built, but `bulkBuyUnlocked()` in `src/app/settings.ts` returns false because nothing can unlock bulk-buy yet. When the Epic 8 achievement unlocks it, supply the real value (from the achievements state) and update the test that pins the control hidden ("hides the buy amount while bulk-buy is locked", `src/ui/settings.test.ts`; "is locked until Epic 8 unlocks it", `src/app/settings.test.ts`).
  evidence: Owner decision OD3c; the acceptance criterion "shown only once bulk-buy is unlocked in Epic 8" is met vacuously until then.
  owner: story 8.5
  note: re-owned from epic 8 (Story 8.1, 2026-12-23, owner decision OD10): the bulk-buy control and `bulkBuyUnlocked()` belong to Story 8.5. Story 8.1 only adds `core.achievements.unlocked(state, 'bulk-buy')`, which 8.5 reads.
  resolved: Story 8.5 (2026-12-23): `bulkBuyUnlocked(core, state)` reads `core.achievements.unlocked(state, 'bulk-buy')`, `main.ts` supplies it from the loaded game and redraws when it changes, and the two pinning tests now check the real unlock (`src/app/settings.test.ts` and `src/app/buy-amount.test.ts`; `src/ui/settings.test.ts` keeps its prop-level hidden and shown tests); `tests/e2e/settings.spec.ts` checks the control hidden before and shown, with its options and keyboard use, after a save that holds the unlock.
- source_spec: `_bmad-output/implementation-artifacts/spec-7-6-settings-and-copy-diagnostics.md`
  summary: Relaxed timing exposes `timeScale` (`SettingsStore.timeScale()`, `timeScale` in `src/app/settings.ts`: `RELAXED_TIME_SCALE` when on, else 1) and nothing multiplies customer stay or mini-game time by it yet. Epic 9 must read it where customers and mini-games set their durations, with a test that the stay and the time limit follow it, and pass the store (or the value) into them.
  evidence: Owner decision OD3d; no customers or mini-games exist before Epic 9, so the criterion "exposed to customers and mini-games" is met by the exposure and its unit tests only.
  owner: story 9.3
  resolved: the customer half, by Story 9.1 (2026-12-25): `createCore`'s sixth parameter is a `timeScale` supplier, `main.ts` passes `() => settingsStore.timeScale()`, a customer's stay is `CUSTOMER_STAY_SECONDS x timeScale()` read at its arrival (`src/core/customers/customers.ts`), tested in `src/core/customers/customers.test.ts` ("time scale") and in `tests/e2e/customers.spec.ts` (stay 15, and 30 with Relaxed timing stored).
  note: re-owned to story 9.3 for the mini-game half (OD12): the host stretches `maxDurationMs` by the same supplier, with a test that the session limit follows it.
  resolved: the mini-game half, by Story 9.3 (2026-12-25): `main.ts` passes `() => timeScale()` (the settings store's `timeScale()`) to `createMiniGameController`, which reads it once when a session opens and gives it to `createSession`; the session's limit is `maxDurationMs x timeScale` and the game is handed the scale in `init`. Tested in `src/minigames/host.test.ts` ("the duration limit"), `src/app/minigame-controller.test.ts` ("stretches the limit by the time scale read when the session opened") and `tests/e2e/minigames.spec.ts` ("Relaxed timing doubles the limit").
- source_spec: `_bmad-output/implementation-artifacts/spec-7-6-settings-and-copy-diagnostics.md`
  summary: The `sound` and `keyboardShortcuts` settings are stored and switchable but nothing reads them except the mini-game keys (Story 9.3: A, D, W, S and the digits honour `keyboardShortcuts`): there is no audio and no other keyboard map before Story 10.4. Story 10.4 must make the digit and `B` shortcuts honour `keyboardShortcuts` (D20, WCAG 2.1.4) and whatever plays sound must honour `sound`, each with a test.
  evidence: Story 7.6 acceptance criterion 1 asks only for the switches; the switches change nothing today.
  owner: phase 5
  re-owned: owner decision 2026-12-26 (accessibility correct-course, `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-26-accessibility.md` P3/P4), from epic 10 to story 10.4: the keyboardShortcuts half goes to Story 10.4; the sound half stays with whatever first plays audio (Phase 1 has none).
  resolved: partly, the keyboardShortcuts half, by Story 10.4 (2026-12-27): the digit and `B` keys honour `keyboardShortcuts` through `GameView.keyboardShortcuts` and the play area's handler (`src/ui/input/play-keys.ts`, `src/ui/Shell.tsx`), tested in `src/ui/keyboard-play.test.ts` ("Keyboard shortcuts off") and `tests/e2e/keyboard.spec.ts` ("with Keyboard shortcuts off ...", "turning the setting off in the Settings tab ..."). The Settings hint now says what the shortcuts are.
  re-owned: the open sound half, by Story 10.4 (2026-12-27), to phase 5: the GDD (Audio and Music) puts audio in Phase 5 and Phase 1 has only event hooks, so nothing yet reads `sound`.
- source_spec: `_bmad-output/implementation-artifacts/spec-7-6-settings-and-copy-diagnostics.md`
  summary: `SettingsPanel`, `Diagnostics` and `Problems` sit under the placeholder shell as plain sections; Epic 10 arranges them into the Settings tab. The screen-reader and keyboard pass should cover: the always-mounted polite regions (settings notice, copy result), the `role="alert"` messages (mounted with their text), focus after Dismiss (the focused button leaves the page), the read-only diagnostics box shown after a refused copy, and the 24 px checkboxes inside 44 px label rows.
  evidence: Story 7.6 build; only tree-shape and Playwright role checks exist, which cannot check announcement or focus.
  owner: story 10.6
  re-owned: owner decision 2026-12-26 (accessibility correct-course, `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-26-accessibility.md` P3/P4), from epic 10 to story 10.6: accessibility item routed to its story.
  resolved: partly, Story 10.6 (2026-12-27): the settings notice and the Copy result are `LiveRegion`s (`role="status"`, in the page empty, a keyed child so a second identical message is announced again: `src/ui/live-region.test.ts`, `src/app/settings-controller.test.ts` "counts a second failed write as a new message"); every `role="alert"` wraps text only (`src/ui/live-conventions.test.ts`); focus after Dismiss goes to Click Grill Master (`tests/e2e/accessibility.spec.ts` problemDismissed). Listening to it in a screen reader, and the 24 px checkbox rows, are not done here: they are re-owned to the manual screen-reader pass entry (owner: owner decision, near the end of this file; OD4) and the PR checklist.
- source_spec: `_bmad-output/implementation-artifacts/spec-7-6-settings-and-copy-diagnostics.md`
  summary: The boot-failure and all-keys-failed screens show the plain unexpected-error message and the settings but no Copy diagnostics, because the diagnostics hold the save of a running game and there is none; a boot that throws still leaves a blank page with only the console message (`main.ts`). Story 10.1 decides how a failed boot reaches the player and whether it offers the diagnostics (without a save) and the recorded error text (`app/problems.ts`).
  evidence: Owner decision OD3e leaves boot failure and fatal-error routing with Story 10.1.
  owner: story 10.1
  note: Story 7.6 review (findings 11, 12): when a render throws, the plain message replaces the page but the runtime and autosave keep running, so the saved game can be overwritten by the state that broke the render; Story 10.1 decides whether to stop them. A redraw requested while a draw is in progress is dropped, not queued. A boot that rejects before the first draw (`readSettings`, `createSettingsStore`, `bootGame`) leaves a blank page, because `redraw` is still a no-op; 10.1 should render the plain `role="alert"` message there.
  resolved: partly, Story 10.1 (2026-12-27): the boot failure screen (`src/app/show-boot-failure.ts`, `src/ui/BootFailed.tsx`) has a Reload button and the diagnostics without a save, and `main.ts` shows it for an error before the first screen (the `error` and `unhandledrejection` listeners and the boot chain's catch). A render that throws calls the guard's `onBroken`, which stops the autosave and the runtime (`src/app/render-guard.test.ts` "onBroken"). A redraw requested while a draw is in progress is still dropped; `main.ts` redraws only on the events it listens for, and no test backs the claim that the next one picks the change up, so this stays open for Story 10.7 (the wiring entry below). Tests: `src/app/show-boot-failure.test.ts`, `tests/e2e/shell-layout.spec.ts` ("boot failure").
- source_spec: `_bmad-output/implementation-artifacts/spec-7-6-settings-and-copy-diagnostics.md`
  summary: Settings are read once at start. A change made in another open tab is not seen here until a reload, and this tab's next change writes all six values and so overwrites it. A stored value from a newer build (unknown `version`) reads as the defaults and is replaced at the next change. Owner-to-confirm, recommended: accept for Phase 1 (one device, one tab); a `storage` event listener or a per-field merge would be the fix.
  evidence: Story 7.6 design (`readSettings` once, `createSettingsStore.set` writes the whole object).
  owner: unassigned
- source_spec: `_bmad-output/implementation-artifacts/spec-7-6-settings-and-copy-diagnostics.md`
  summary: The forced import backup goes through `saveNow` (`src/app/transfer.ts`, `backUp: autosave.saveNow('import')`), not `trigger`, so its failure never raises or clears the "not being saved" alert; the import reports its own backup failure through its import error. Epic 10 decides whether `saveNow` should tell `onResult` too.
  evidence: Story 7.6 review finding 4. Owner-to-confirm, low (recommended: the import flow's own error is enough).
  owner: epic 10
  resolved: Story 10.3, 2026-12-27: kept as it is, as recommended. `saveNow` still does not tell `onResult`; an import whose backup fails reports it through the import's own error, which the Settings tab shows (the import control moved there). No code changed.
- source_spec: `_bmad-output/implementation-artifacts/spec-7-6-settings-and-copy-diagnostics.md`
  summary: The `reduced-motion` class is only on `<main>` (`src/ui/App.tsx`); the debug panel, `html { scroll-behavior }` and any future overlay or portal outside `main` are not covered. Move the class to `document.documentElement`, or require overlays to live inside `main`. Also, a settings notice with identical text on a second failed write is not re-announced by a screen reader (`SettingsPanel`'s polite region).
  evidence: Story 7.6 review findings 9 and 16.
  owner: story 10.6
  re-owned: owner decision 2026-12-26 (accessibility correct-course, `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-26-accessibility.md` P3/P4), from epic 10 to story 10.6: accessibility item routed to its story.
  resolved: Story 10.6 (2026-12-27): the render guard puts the class on `document.documentElement` (`src/app/render-guard.test.ts` "puts the reduced-motion class on document.documentElement"; `tests/e2e/accessibility.spec.ts` "the class is on the document root"), and the settings notice with identical text is announced again (`src/app/settings-controller.test.ts`).
- source_spec: `_bmad-output/implementation-artifacts/spec-7-6-settings-and-copy-diagnostics.md`
  summary: New live regions use `aria-live="polite" aria-atomic="true"` and not `role="status"` because the unscoped `page.getByRole('status')` in `tests/e2e/debug.spec.ts` assumes the debug panel's status is the page's only one. Scope those locators to the debug panel, then move the notices to `role="status"`. A locator change, not a weaker check.
  evidence: Story 7.6 review finding 25.
  owner: story 10.6
  re-owned: owner decision 2026-12-26 (accessibility correct-course, `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-26-accessibility.md` P3/P4), from epic 10 to story 10.6: accessibility item routed to its story.
  resolved: Story 10.6 (2026-12-27): every region is a `LiveRegion` (`role="status"`); the debug e2e locators are scoped to `[data-sc-debug-panel]` (a locator change, not a weaker check; before and after are in the PR); `src/ui/live-conventions.test.ts` fails on any `aria-live=` attribute in `src/ui` or `src/debug`.

## Deferred from: Story 7.5 (2026-12-22)

- source_spec: `_bmad-output/implementation-artifacts/spec-7-5-number-formatting.md`
  summary: Story 7.6 must pass `{ numberFormat }` (default `'named'`) to `format` from the stored setting; the settings type there should reuse `NumberFormat` from `src/ui/format`.
  evidence: Story 7.5 defines the formats and the one setting field they read; settings storage is Story 7.6.
  owner: story 7.6
  resolved: `createSettingsStore` (`src/app/settings.ts`) holds the stored `numberFormat` (type `NumberFormat` from `src/ui/format`, default `'named'`) and its `format(value)` passes `{ numberFormat }` to `ui/format` `format`; the settings screen's examples use the same function. Tests "passes the stored number format to format, and Named by default" in `src/app/settings.test.ts` and "carry the stored values, the relaxed multiplier and one example per format" in `src/app/settings-controller.test.ts`. No screen prints a `Big` yet, so Epic 10 screens call `settings.format` (entry below, `owner: epic 10`). (Story 7.6, 2026-12-22)
- source_spec: `_bmad-output/implementation-artifacts/spec-7-5-number-formatting.md`
  summary: The formatter is not used by any screen yet (the shell prints no `Big`). Every cost, income, Cash and Shares figure in the Epic 10 screens must go through `format`, and its a11y text (a screen reader reads `1.23e45` and `e45.08` letter by letter) is worth a check in the Epic 10 screen-reader pass.
  evidence: Story 7.5 scope; epics.md Story 10.2 already says "costs and levels formatted by Story 7.5".
  owner: story 10.6
  re-owned: owner decision 2026-12-26 (accessibility correct-course, `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-26-accessibility.md` P3/P4), from epic 10 to story 10.6: accessibility item routed to its story.
  note: Story 10.1 (2026-12-27): the first screen that prints a `Big`, the item list (`src/ui/ItemList.tsx`), formats costs through `ui/format` with the stored number format (`GameView.format`, built in `src/app/main.ts`). Every later Epic 10 figure follows the same path; the screen-reader check stays with Story 10.6.
  resolved: Story 10.6 (2026-12-27): `formatSpoken` reads each figure as words in every number format (`src/ui/format/spoken.test.ts`), and `Num` draws the written form hidden from assistive technology beside the words (`src/ui/figure.test.ts`; `tests/e2e/accessibility.spec.ts` "under Scientific a large figure has a visually hidden twin"). Cash, income, costs, levels, Shares and milestone figures all use it.
- source_spec: `_bmad-output/implementation-artifacts/spec-7-5-number-formatting.md`
  summary: Number format choices the documents left open, taken as the simplest reading and to be confirmed: trailing zeros dropped above 1e6 in Named and Scientific (`1 million`, not `1.00 million`) while Logarithmic keeps two decimals; negatives print `-` before the magnitude's text (`-e6.17` in Logarithmic); a nonzero value under 0.01 reads `0`; the 100 unit names (Conway-Wechsler with `quindecillion`, `sexdecillion`, `novemdecillion` as the dictionary spells them; the others from the systematic rule, for example `tresvigintillion`).
  evidence: Story 7.5 spec Design Notes; OD4 states only the two-decimal, grouping, truncation and zero rules.
  owner: owner decision
  resolved: owner, 2026-12-22, "all recommended" on PRs #72-#78: all as built (PR #76 owner-to-confirm 6).
- source_spec: `_bmad-output/implementation-artifacts/spec-7-5-number-formatting.md`
  summary: Story 7.5 review questions the documents leave open (owner-to-confirm, all low): Logarithmic truncates, so `1.23e45` reads `e45.08` while the seed and GDD example says `e45.09` (OD4 c wins); a value within 1e-11 above a hundredth boundary reads one hundredth low (about 297 doubles); a saturated Infinity reads `1e9000000000000000` (Epic 10 may choose friendlier text; unreachable in play); typed decimals stored just under the true value can read one hundredth low (`fromString('0.57')` reads `0.56`); Logarithmic keeps `e6.00` while Named and Scientific drop trailing zeros.
  evidence: Story 7.5 review report and resolve-and-fix notes, PR 76.
  owner: owner decision
  resolved: owner, 2026-12-22, "all recommended" on PRs #72-#78: keep truncation (`1.23e45` reads `e45.08`), accept the near-boundary readings, keep the saturated Infinity text, keep `e6.00`, accept typed-decimal readings (PR #76 owner-to-confirm 1-5). Correcting the `e45.09` example in the seed and GDD is a `gds-gdd` proposal (Epic 7 retro action 5).

## Deferred from: Story 7.4 (2026-12-22)

- source_spec: `_bmad-output/implementation-artifacts/spec-7-4-export-and-import.md`
  summary: Importing from the all-keys-failed screen overwrites the damaged `current` with no copy of its text, as "Start a new game" does at its first save. For a `current` that failed only its migration or came from a newer build, that text is lost. It is the same replacement as the Story 7.3 entry on a failed `current`, on a third route; decide them together (rotate the failed text into a backup first, or make the screen refuse to overwrite it).
  evidence: Story 7.4 owner-to-confirm; `commitToFailed` in `src/app/transfer.ts`; the confirm text says the listed saves are replaced.
  owner: owner decision
  review (2026-12-22): the build keeps this behaviour and `epics.md` Story 7.4 now says the failed-screen import takes no forced backup. Recommended single policy for all three routes (this one, the Story 7.3 failed-migration `current`, and Story 7.2 "Start a new game"): rotate the damaged `current` text into a backup before overwriting it, in one later fix once the owner answers.
  decided: owner, 2026-12-22, "all recommended" on PRs #72-#78: one policy for the three routes (this import, the failed-migration `current`, "Start a new game"): rotate the damaged `current` text into a backup before it is overwritten. Built by `agent/fix/damaged-current-backup`.
  resolved: 2026-12-23, `agent/fix/damaged-current-backup` (spec-fix-damaged-current-backup.md): `createSaveStore` in `src/runtime/save-store.ts` rotates the failed `current` text into backup 1 (the older backups shift down first) before any write replaces it, so all three routes are covered; architecture 9.2 and 9.4 say so.
  note: the summary and evidence above describe the behaviour before this fix; the text is now rotated into backup 1, and the follow-up `agent/fix/damaged-current-followup` keeps it pending until a write has stored `current`.
- source_spec: `_bmad-output/implementation-artifacts/spec-7-4-export-and-import.md`
  summary: A player has no control to restore backup 1 to 3 (the replaced game after an import is kept there, as the story asks, but only a manual storage edit gets it back). If a restore control is wanted it belongs with settings or the Epic 10 screens.
  evidence: Story 7.4 AC "a forced backup is written, then it commits" holds; nothing reads a backup on demand.
  owner: owner decision
  re-owned: Story 10.3, 2026-12-27: no Story 10.3 criterion asks for a restore control (the Settings tab holds "the Epic 7 settings, export and import, and Copy diagnostics"), so it is not built. Recommended: not in Phase 1; a player can export, and the backups are kept for the owner's support.
- source_spec: `_bmad-output/implementation-artifacts/spec-7-4-export-and-import.md`
  summary: The import control inside `LoadFailed` sits in a `role="alert"` section and has its own `role="alert"` error, so a screen reader may read the whole screen again when the error changes; the file input's focus after a failed check, and focus after Cancel or after the import stops (the preview unmounts with the focused button), are not moved; the export `role="status"` notice and the "Importing" status are mounted already holding their text, which a screen reader may not announce. Only tree-shape and Playwright role and focus-on-open checks exist. Add to the Epic 10 screen-reader and keyboard pass. Review (2026-12-22): an always-mounted, empty live region that is filled later is the cheap fix for the notice and the "Importing" status; focus is lost after Cancel or Replace.
  evidence: Story 7.4 review; `src/ui/ImportSave.tsx`, `src/ui/LoadFailed.tsx`.
  owner: story 10.6
  re-owned: owner decision 2026-12-26 (accessibility correct-course, `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-26-accessibility.md` P3/P4), from epic 10 to story 10.6: accessibility item routed to its story.
  resolved: Story 10.6 (2026-12-27): LoadFailed's section is no longer an alert, only its error paragraph (`src/ui/live-conventions.test.ts`); the import status region is in the page in every stage and says "Importing" when it starts; focus goes to the preview heading when it opens, to the import heading after Cancel, a working import and a refused import, and not when the Settings tab is reopened (`src/app/transfer-controller.test.ts` "focus after a control leaves"; `tests/e2e/accessibility.spec.ts` importPreview, importCanceled, importFailed).
- source_spec: `_bmad-output/implementation-artifacts/spec-7-4-export-and-import.md`
  summary: Story 7.6 adds the settings, so repeat the byte-identical `sc:settings` check of Story 7.4 with real settings values, on both import routes (`src/app/transfer.test.ts`, "leaves the raw settings value byte-identical").
  evidence: Owner decision OD3b; Story 7.4 asserts the raw key only.
  owner: story 7.6
  resolved: `src/app/transfer.test.ts` "leaves real settings byte-identical and still reading as chosen, on both routes (Story 7.6)" writes `serializeSettings` of non-default settings, commits an import into a game and onto the all-keys-failed screen, and checks the raw value is unchanged and `readSettings` returns the chosen settings; `tests/e2e/transfer.spec.ts` now seeds a real, oddly spaced settings value and checks it byte-identical and in force after the import. (Story 7.6, 2026-12-22)
- source_spec: `_bmad-output/implementation-artifacts/spec-7-4-export-and-import.md`
  summary: The import preview shows "Dimension 1" from a constant (`DIMENSION` in `src/app/transfer.ts`) because the payload has no dimension before Phase 2. When the dimension reset adds a payload field, its migration story must make the preview read it.
  evidence: Story 7.4 AC "a preview shows dimension, location and saved time".
  owner: unassigned
- source_spec: `_bmad-output/implementation-artifacts/spec-7-4-export-and-import.md`
  summary: An import into a game whose runtime has halted (a core failure) stops at the backup step, because a forced save refuses a runtime that is not running; the message tells the player to reload, after which the import works from the all-keys or running screen. Fatal-error routing is Story 10.1's, which may offer import directly.
  evidence: Story 7.4 matrix row "Runtime not running"; `commitToGame` in `src/app/transfer.ts`.
  owner: story 10.1
  resolved: Story 10.1 (2026-12-27): decided: no direct import from the stopped screen. A halted runtime shows the stopped message ("Reload the page to carry on"), and after the reload the import works from the game or all-keys screen, as before. `Problems` says so (`src/ui/Problems.tsx`).
- source_spec: `_bmad-output/implementation-artifacts/spec-7-4-export-and-import.md`
  summary: A second tab that still runs the old game keeps autosaving, so within 30 s of an import in another tab (or after the reload) its save can overwrite the imported `current`. The retire step stops only this tab's autosave. There is no cross-tab lock or storage-event listener anywhere (Story 7.2 did not add one).
  evidence: Story 7.4 review (Blind Hunter); `commitToGame` in `src/app/transfer.ts` stops `game.autosave` and `game.runtime` of the importing page only.
  owner: unassigned
- source_spec: `_bmad-output/implementation-artifacts/spec-7-4-export-and-import.md`
  summary: The export Blob URL is revoked 10 seconds after the click (`download` in `src/app/main.ts`) and no test covers the revoke, nor that the download starts. The preview shows an absolute date and time (`toLocaleString`), not "saved 3 days ago" (architecture 9.4 gives that as an example); recorded in the 9.4 as-built note, owner-to-confirm (low).
  evidence: Story 7.4 review (Verification Gap, mutant S15; Acceptance Auditor).
  owner: owner decision
  resolved: partly, Story 10.3, 2026-12-27: the revoke is now tested in a real browser (`tests/e2e/transfer.spec.ts`, "the export's Blob URL is revoked 10 seconds after the download starts", with the page's own 10 second timer held and fired by the test); the download itself was already covered ("export as a file downloads ..."). Not done: the relative date ("saved 3 days ago") in the import preview. No Story 10.3 criterion asks for it and an absolute date and time is the clearer text for a screen reader, so it re-owns to the owner. Recommended: keep the absolute date.

## Deferred from: Story 7.3 (2026-12-22)

- source_spec: `_bmad-output/implementation-artifacts/spec-7-3-migration-chain-and-fixtures.md`
  summary: When `current` fails (a broken migration, or damage) and a backup loads, the first autosave writes `current` over the failed text, which is then lost. For damage that is nothing; for a save that failed only its migration, a fixed build could have read it. Keeping such a `current` (a diagnostics copy, or a fifth key) was not asked for. A second route: every key fails with `migration`, the player starts a new game from the all-keys-failed screen, and the first autosave replaces the intact but unmigratable `current` with no copy. Recommended: rotate the failed text into a backup before replacing it (a store change), or make "new game" refuse to overwrite it.
  evidence: Story 7.3 AC "the original save is untouched and the player is offered the backup" holds at load; the store's rule "a save made while `current` is damaged rotates nothing" (Story 7.2) then lets the next write replace it. `src/app/migration-backup.test.ts`, "a current that failed only its migration, and the first autosave", pins today's behaviour on both routes; change those tests with the decision.
  owner: owner decision
  decided: owner, 2026-12-22, "all recommended" on PRs #72-#78: rotate the failed `current` text into a backup before it is replaced (see the Story 7.4 entry). Built by `agent/fix/damaged-current-backup`.
  resolved: 2026-12-23, `agent/fix/damaged-current-backup` (spec-fix-damaged-current-backup.md): `createSaveStore` in `src/runtime/save-store.ts` rotates the failed `current` text into backup 1 (the older backups shift down first) before any write replaces it, so all three routes are covered; architecture 9.2 and 9.4 say so.
  note: the summary and evidence above describe the behaviour before this fix; the text is now rotated into backup 1, and the follow-up `agent/fix/damaged-current-followup` keeps it pending until a write has stored `current`.
- source_spec: `_bmad-output/implementation-artifacts/spec-7-3-migration-chain-and-fixtures.md`
  summary: The game has no real migration yet (`migrations` is empty) and the v1 fixture is a 7,000 s real run (win, conquests, boost, levels; regenerated in Story 7.3's review, no v1 save having been released) with no saved boundary, because no handler owns a saved boundary kind. The story that first bumps `SCHEMA_VERSION` must freeze the v1 payload schema as that step's input (`v1.schema.ts` beside it, architecture 9.3), commit `v2.json`, and widen the recipe in `src/sim/save-fixture.ts` (or add a second fixture) if its step touches a field the v1 run leaves at its default. The shape test is blind to the inner shape of `boundaries` only (a separate test pins a saved boundary to `at` and `kind`); the first story to register a saved boundary kind must add one to the recipe. Also for that story: every step's `input` schema must be strict (`v.strictObject`; a loose one strips unlisted keys before `up` runs, a trap noted on `migration()` in `migrations/index.ts`), and a test or lint that catches a loose schema was not built. Two more gaps of the same test: `MAP_FIELDS` in `src/sim/save-fixture.ts` is a hand-kept list (a new id-to-value map field must be added to it), and nothing enforces that a released fixture stays frozen (`--overwrite` and hand edits are not detected; pinning each released fixture's hash would).
  evidence: Story 7.3 built the machinery against a synthetic chain (H-2) and the one real version.
  owner: unassigned

## Deferred from: Story 7.2 (2026-12-22)

- source_spec: `_bmad-output/implementation-artifacts/spec-7-2-autosave-storage-protocol-and-backups.md`
  summary: A failed autosave is reported to the error handler (the console) only, so a player whose storage is full or blocked plays on with no saves and is not told. The same holds when storage cannot be read at start: the load offers a new game, and the game then runs unsaved.
  evidence: Story 7.2 `autosave.ts` `trigger` and `boot.test.ts` ("treats storage that cannot be read as a failure"); OD3e puts the plain unexpected-error message and the diagnostics text in Story 7.6.
  owner: story 7.6
  resolved: `autosave.ts` now reports a refused write as a `SaveWriteError` and tells `onResult` after each autosave; `bootGame` passes it as `onSaveResult`; `app/problems.ts` shows a persistent alert (`ui/Problems.tsx`) while the last save failed and clears it when one stores, and keeps the message for the diagnostics. A game started after an unreadable storage shows it at its first failed save (`src/app/boot.test.ts` "is told false for the first autosave of a new game started after storage could not be read"). Tests in `src/app/autosave.test.ts` ("a save that is not stored"), `src/app/boot.test.ts` ("onSaveResult"), `src/app/problems.test.ts`, `src/ui/settings.test.ts` (Problems) and `tests/e2e/settings.spec.ts` ("a game that cannot be saved says so"). The plain unexpected-error message (OD3e) is the same module. (Story 7.6, 2026-12-22)
- source_spec: `_bmad-output/implementation-artifacts/spec-7-2-autosave-storage-protocol-and-backups.md`
  summary: `createSaveStore.write` issues its writes in order and does not await between them (a `pagehide` handler cannot), so it relies on the adapter applying calls in call order. `localStorage` does; a Capacitor Preferences or SQLite adapter (Phase 4) may not, and would need the store to serialise the writes (losing the pagehide guarantee) or the adapter to queue.
  evidence: Story 7.2 write protocol; `StorageAdapter` documents only that a `pagehide` write has stored before it returns.
  owner: unassigned
- source_spec: `_bmad-output/implementation-artifacts/spec-7-2-autosave-storage-protocol-and-backups.md`
  summary: `Autosave` does not re-arm its timer after the runtime has stopped and started again (only a hot reload does that, and it rebuilds both). When Epic 10's shell can pause and resume the runtime, call `autosave.start()` again or arm the timer from `Runtime.start`.
  evidence: Story 7.2 `autosave.ts` (`arm` stops at the first tick that finds the runtime not running).
  owner: phase 4
  re-owned: Phase 2 epics (2026-12-31, `bmad-create-epics-and-stories`): from phase 2 to phase 4. No Phase 2 story stops and restarts the runtime: Ascend is a core action like Move on, and the hosted build and playtest add no pause or resume, so the first consumer is Phase 4's Capacitor pause and resume. A Phase 2 story that does restart the runtime reads this entry (AR26 carries the `epic-10-retro-item-98` watch).
  re-owned: Story 10.1 (2026-12-27): the Phase 1 shell never pauses and resumes the runtime: it starts once at boot and stops only at a hot reload (which rebuilds both) or a failure (which ends autosave on purpose). Nothing in Epic 10 calls `runtime.start()` a second time, so there is no consumer to test against (unchecked until stories 10.3 to 10.5 are built: recheck at the Epic 10 retro). A Capacitor app-lifecycle pause (Phase 4) is where it matters.
  re-owned: phase 2 (post-epic 10, 2026-12-27, `epic-10-retro-item-98`): the Epic 10 retro rechecked this entry and found no Epic 10 consumer (`runtime.start()` is called only at `src/app/boot.ts:76`), so the Phase 2 first-story context reads it and re-owns it to `phase 4` if it still has no consumer (a Capacitor pause and resume of the runtime is where it matters).
- source_spec: `_bmad-output/implementation-artifacts/spec-7-2-autosave-storage-protocol-and-backups.md`
  summary: Story 7.3 calls `autosave.saveNow('migration')` before a migration commits, and must meet architecture 9.3 ("the pre-migration envelope is backed up first"). `saveNow` does NOT do that today: a forced save writes the NEW state to backup 1 and `current`, so the old on-disk `current` is never kept, and migration runs on load before any runtime exists (`saveNow` then resolves `{ ok: false, failedKeys: [] }`). Story 7.3 needs a forced mode (or a store method) that shifts the existing raw `current` text into backup 1 before writing, so the raw pre-migration text ends in backup 1. Story 7.3's AC "a forced backup was written first" is the home. It must also refresh the store's picture of the keys (a `load()`) if it writes by another route.
  evidence: Story 7.2 review finding 3 (`save-store.ts` `issue`, `meta.force` branch); Story 7.2 acceptance criterion 1 ("Move on, import or a migration is about to run"); only Move on exists today and is sound, because its `beforeAction` checkpoint passes the pre-move state.
  owner: story 7.3
  resolved: `createSaveStore.load()` keeps the raw text of a `current` that needs migrating in backup 1, older backups shifted down first and `current` never written, before it returns the migrated save; it skips the copy when backup 1 already holds the text, and fails the load with a `storage` failure (the old save stays) when the copy cannot be stored. No `saveNow` call and no new forced mode: a migration runs before any runtime exists. Tests under "a migrated current is kept first" in `src/app/migration-backup.test.ts`; architecture 9.3 "As built (Story 7.3". (Story 7.3, 2026-12-22)
- source_spec: `_bmad-output/implementation-artifacts/spec-7-2-autosave-storage-protocol-and-backups.md`
  summary: Story 7.4 calls `autosave.saveNow('import')` before an import commits, then writes the imported state; the forced rotation puts the imported state in backup 1, so check that the replaced game is recoverable as the story's AC requires. If it writes by another route it must refresh the store's picture of the keys (a `load()`). Story 7.3 did not add a forced mode to `saveNow` (its migration backup is written by `store.load()`), so this entry stands alone; `SaveReason` still lists `'migration'`, which nothing calls, and Story 7.4 may drop it.
  evidence: Story 7.2 acceptance criterion 1 and review finding 21 (the entry was owned only by story 7.3).
  owner: story 7.4
  resolved: `commitToGame` in `src/app/transfer.ts` calls `autosave.saveNow('import')` first; the forced rotation puts the replaced game in backup 1 (and shifts the older backups), and the import stops, writing no imported state, if that did not store or the runtime is not running (the forced save itself can leave some keys written; each is a whole valid save of the same game). The imported state is then written to `current` through the same store (`store.write`, so its picture of the keys is kept), with `savedAt` now so the next autosaves do not shift the replaced game down. `'migration'` is dropped from `SaveReason` and `FORCED`. Tests "backs up the replaced game to backup 1 first", "keeps the replaced game in a backup through the autosaves that follow" and the two backup-failure cases in `src/app/transfer.test.ts`; "has no 'migration' reason" in `src/app/autosave.test.ts`. (Story 7.4, 2026-12-22)
- source_spec: `_bmad-output/implementation-artifacts/spec-7-2-autosave-storage-protocol-and-backups.md`
  summary: `LoadFailed` and `RestoredNotice` need a screen-reader and keyboard pass: `role="alert"` is on the whole section (a heading, a list and a button), `role="status"` is mounted with its content (a live region announces reliably when it already exists and its text changes), and focus is not moved after Dismiss or Start a new game (the focused button leaves the page). Epic 10 arranges the screens, so decide there.
  evidence: Story 7.2 review (Blind Hunter); only tree-shape and role tests exist, which cannot check announcement or focus.
  owner: story 10.6
  re-owned: owner decision 2026-12-26 (accessibility correct-course, `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-26-accessibility.md` P3/P4), from epic 10 to story 10.6: accessibility item routed to its story.
  resolved: Story 10.6 (2026-12-27): LoadFailed's error paragraph is the alert and its heading takes focus after No (`tests/e2e/accessibility.spec.ts` newGameKept); the restored notice is a named region with an empty live region filled after the first draw (`src/ui/screens.test.ts` "RestoredNotice announcement"; e2e noticeDismissed and "regions are in the page empty even when the screen opens with something to say"), and Dismiss puts focus on Click Grill Master.
- source_spec: `_bmad-output/implementation-artifacts/spec-7-2-autosave-storage-protocol-and-backups.md`
  summary: `GAME_VERSION` (`src/app/version.ts`) is a literal `'0.1.0'` that nothing ties to a release; the `gameVersion` in every envelope and in the diagnostics will go stale at the first release.
  evidence: Story 7.2 review (Blind Hunter); `package.json` has no `version` and no build define exists.
  owner: story 7.6
  resolved: `GAME_VERSION` stays a literal in `src/app/version.ts` but `package.json` now carries `version` (and the lockfile's root entry), and `src/app/version.test.ts` fails when they differ, so a release changes one number and a mismatch cannot ship; no build define was added. (Story 7.6, 2026-12-22)
- source_spec: `_bmad-output/implementation-artifacts/spec-7-2-autosave-storage-protocol-and-backups.md`
  summary: A backup that cannot be read (a `storage` error) behind a good `current` leaves a null slot in the store's picture, so the next rotation can overwrite a possibly sound backup; the "an unreadable key stops the load" protection covers only `current` and the slots before the first good one. If wanted: a per-slot "unreadable" flag that `put` skips until a re-read succeeds. Recommended for Phase 1: acceptable as is.
  evidence: Story 7.2 review finding 23 (`save-store.ts` `issue`, `shiftDown`, `put(1, ...)`).
  owner: unassigned
- source_spec: `_bmad-output/implementation-artifacts/spec-7-2-autosave-storage-protocol-and-backups.md`
  summary: Two tabs sharing the keys each keep their own picture of the slots, and one tab's rotation can overwrite the other's newer backups; nothing listens to the `storage` event. Also, `LoadFailed` has no "Try again" (a reload retries), and the documents do not ask for one.
  evidence: Story 7.2 review findings 4 and 25; architecture 9.2 names no multi-tab rule.
  owner: owner decision
  resolved: owner, 2026-12-22, "all recommended" on PRs #72-#78: acceptable for Phase 1; no "Try again" (a reload retries) (PR #73 owner-to-confirm 7 and 9).
- source_spec: `_bmad-output/implementation-artifacts/spec-7-2-autosave-storage-protocol-and-backups.md`
  summary: Focus and announcement gaps on the load screens beyond the existing Epic 10 entry: focus is lost after Dismiss on the restore notice; `onNewGame` has no try/catch, so a throw while starting the game leaves the confirm step on screen with nothing said; and a `role="status"` region mounted already populated may not be announced.
  evidence: Story 7.2 review finding 24; the confirm step moves focus to its prompt (`LoadFailed.tsx`), the rest is open.
  owner: story 10.6
  re-owned: owner decision 2026-12-26 (accessibility correct-course, `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-26-accessibility.md` P3/P4), from epic 10 to story 10.6: accessibility item routed to its story.
  resolved: Story 10.6 (2026-12-27): Dismiss and No return focus through `returnFocus` (e2e noticeDismissed, newGameKept); `onNewGame` has caught a failed mount since Story 10.1; the restored notice's region is mounted empty and filled after the first draw.

## Deferred from: Story 7.1 (2026-12-22)

- source_spec: `_bmad-output/implementation-artifacts/spec-7-1-save-envelope-and-payload-schema.md`
  summary: Architecture 9.1 lists payload groups that have no state yet (`dimension`, the permanent tree levels, `achievements` and the `counters` other than clicks and events countered). Each story that adds one adds its field to the payload schema, bumps `schemaVersion` and ships a migration with its fixture (Story 7.3's machinery).
  evidence: Story 7.1 saves only what `GameState` holds today; the payload stays flat, as `serializeState` already was.
  owner: story 12.1
  re-owned: Phase 2 epics (2026-12-31, `bmad-create-epics-and-stories`): from P2-E2 to Story 12.1, which adds the `dimension` group and `sharesEarnedThisDimension` with their `SCHEMA_VERSION` bump. The permanent-tree levels follow in Story 14.1, which states its own bump; the Auto-buy switch in Story 14.3.
  note: re-owned from epic 8 (Story 8.1, 2026-12-23, owner decision OD10): Story 8.1 added the `achievements` group (unlocked ids) and the remaining counters (`cashEarned`, `highestIncome`, `customersServed`) with `SCHEMA_VERSION` 2, `migrations[1]` and `tests/fixtures/saves/v2.json` (`_bmad-output/implementation-artifacts/spec-8-1-achievement-framework-and-income-bonus.md`). What is left is the `dimension` group and the permanent tree levels, which are Phase 2 state, so the entry goes to the Phase 2 dimension-prestige epic.
  resolved: partly, by Story 8.1 (achievements and counters); the rest is re-owned as above.
- source_spec: `_bmad-output/implementation-artifacts/spec-7-1-save-envelope-and-payload-schema.md`
  summary: The save reader accepts non-event boundaries in time order but does not check that they are not already due, that no more than `MAX_BOUNDARIES_PER_STEP` are due at the loaded time, or that a kind scheduled once is not duplicated. Nor does it refuse a saved boundary whose `at` is earlier than the saved `time`. Today no non-event kind is saved, so none is reachable.
  evidence: Story 7.1 Edge Case Hunter finding (unverified: the first saved boundary kind makes it real).
  owner: story 14.3
  re-owned: Phase 2 epics (2026-12-31, `bmad-create-epics-and-stories`): from phase 2 to Story 14.3. Auto-buy's boundary is the first saved non-event boundary kind, so it makes these checks reachable; the story's save-reader criterion lists the three checks and the refusal of an `at` earlier than the saved `time`.
  note: re-owned from epic 9 (Story 9.1, 2026-12-25): customer boundaries (`customerSpawn`, `customerLeave`) are never saved, as the event kinds are not (`UNSAVED_BOUNDARY_KINDS`; the reader skips them and `src/core/save/customers-save.test.ts` pins it), so Epic 9 saves no boundary kind and the checks are still unreachable. The first saved kind is Phase 2's Auto-buy boundary (architecture 6.2), whose story must add the checks and a test for each.
- source_spec: `_bmad-output/implementation-artifacts/spec-7-1-save-envelope-and-payload-schema.md`
  summary: `core.save.encode` does not check that its text will decode (a non-finite value becomes `null`, a Big past the exponent limit throws, text over 1,048,576 characters would be refused as too large). Specifically: `encode` throws a raw `RangeError` (from `encodeBig`) for a non-finite Big, and writes a negative `cash` or a `NaN` time that `decode` then refuses. Autosave must not replace a good `current` with a save it cannot read back: verify with `decode` before writing, or run the shared rules.
  evidence: Story 7.1 review findings (Blind Hunter and Edge Case Hunter).
  owner: story 7.2
  resolved: `createSaveStore` runs `decode` on what `encode` produced before any write, and rejects with nothing written when either throws (a non-finite Big, a negative Cash, a non-finite time); the autosave reports it and the old keys stay. Tests under "what is written is checked first" in `src/app/save-store.test.ts`, and "reports a state that cannot be written" in `src/app/autosave.test.ts`. (Story 7.2, 2026-12-22)
- source_spec: `_bmad-output/implementation-artifacts/spec-7-1-save-envelope-and-payload-schema.md`
  summary: `settleOffline` drops a running rival event without running the win check, so the state it returns can hold a share above the recorded `win.peakShare` until the next check. The load runs the check, so a saved-and-loaded state can show a higher peak than the live one had.
  evidence: Found by the save round-trip property (`save-property.test.ts`, which compares against a checked reference); harmless to the economy, but dominance reads the peak.
  owner: unassigned
- source_spec: `_bmad-output/implementation-artifacts/spec-7-1-save-envelope-and-payload-schema.md`
  summary: `decode` never branches on `e.schemaVersion`: any version from 1 to `SCHEMA_VERSION` goes to the current reader. Story 7.3 must add the migration seam (an older version goes through the chain, then the current reader); until a second version exists only 1 is possible.
  evidence: Story 7.1 review finding 23.
  owner: story 7.3
  resolved: `decode` runs `migratePayload(chain, e.schemaVersion, payload)` after the checksum and before the current reader (`src/core/save/index.ts`, `src/core/save/migrations/index.ts`); tests in `src/core/save/migration-seam.test.ts`. (Story 7.3, 2026-12-22)
- source_spec: `_bmad-output/implementation-artifacts/spec-7-1-save-envelope-and-payload-schema.md`
  summary: Retune policy for the reader. A Franchise level above a lowered `maxLevel`, and Shares spent that a raised `baseCost` or `costGrowth` prices above Shares earned, are refused, while a dividend level and a dominance bonus are clamped. Recommendation: a retune that lowers a cap ships a migration (architecture 9.3), so refusing is acceptable for Phase 1. Also: a content update that adds a location after a finished region's last one makes `endOfSlice` saves refuse (`p.location !== lastLocation`); a migration must move them.
  evidence: Story 7.1 review finding 4 and question 2; owner-to-confirm 3 on the pull request.
  owner: story 7.3
  resolved: policy, not code. A retune that a saved value could break (a lowered `maxLevel`, a raised `baseCost` or `costGrowth`, a location added after a finished region's last one) bumps `SCHEMA_VERSION` and ships a step that rewrites the value, with a new fixture; the reader keeps refusing what is not clamped, and the clamps stay (a player paid for a level or a bonus). Recorded in architecture 9.3 "As built (Story 7.3"; owner-to-confirm on the Story 7.3 pull request. (Story 7.3, 2026-12-22)
- source_spec: `_bmad-output/implementation-artifacts/spec-7-1-save-envelope-and-payload-schema.md`
  summary: `metaSchema` in `save/index.ts` takes `configHash` and `gameVersion` as free strings of at most 64 characters and returns them in `meta`. Restrict them by pattern before the import preview shows them.
  evidence: Story 7.1 review finding 25.
  owner: story 7.4
  resolved: `metaSchema` in `src/core/save/index.ts` restricts `gameVersion` to `^[0-9A-Za-z][0-9A-Za-z._+-]{0,63}$` and `configHash` to `^[0-9a-f]{1,64}$`, on read and on write, with a message that does not echo the value. Tests "gameVersion and configHash are restricted by pattern" in `src/core/save/transfer.test.ts`, "markup in the game version" in `src/app/transfer.test.ts`, "imported markup is shown as text and never runs" in `tests/e2e/transfer.spec.ts`. (Story 7.4, 2026-12-22)
- source_spec: `_bmad-output/implementation-artifacts/spec-7-1-save-envelope-and-payload-schema.md`
  summary: A `SaveError` has a `.stack` as any Error does. The screen that shows a load failure must show `message` only.
  evidence: Story 7.1 acceptance criterion 5 and owner-to-confirm 7.
  owner: story 7.2
  resolved: A slot failure leaves `save-store.ts` (`failureOf`) as `{ slot, code, message }` only, and `LoadFailed` takes plain messages, so no stack can reach the screen. Tests: "shows only messages" in `src/app/boot.test.ts`, "shows messages only" in `src/ui/screens.test.ts`, the alert text in `tests/e2e/saves.spec.ts`. (Story 7.2, 2026-12-22)
- source_spec: `_bmad-output/implementation-artifacts/spec-7-1-save-envelope-and-payload-schema.md`
  summary: Copy diagnostics must include `debugUsed` (split from the Story 3.3 entry that Story 7.2 owns, which keeps Reset highWater).
  evidence: Story 7.1 review finding 18; the payload now carries `debugUsed`.
  owner: story 7.6
  resolved: `createDiagnostics` (`src/app/diagnostics.ts`) writes `debugUsed` from the state beside the other fields; tests "gives each field its value" and "shows debugUsed once the debug hooks have been used" in `src/app/diagnostics.test.ts`, and `tests/e2e/settings.spec.ts` "Copy diagnostics copies the fields and the save". (Story 7.6, 2026-12-22)
- source_spec: `_bmad-output/implementation-artifacts/spec-7-1-save-envelope-and-payload-schema.md`
  summary: `startDividendPct`, `peakShare` and `dominance` of a conquered record are bounded to 0 to 1 only; they are not cross-checked against the config or each other (as `dominanceBonus` is clamped). A hand-edited save can claim a better dividend than play would have earned.
  evidence: Story 7.1 review question 3; owner-to-confirm, low priority, no code change now.
  owner: unassigned
- source_spec: `_bmad-output/implementation-artifacts/spec-7-1-save-envelope-and-payload-schema.md`
  summary: Reloading during a rival event drops the event, so a win its share hid is recorded at the load (`heldSince` is the save time) that continuing play would not have recorded (the rival grows, so the share can fall below the threshold before the event ends). This follows from architecture A-5 (events are dropped on reload); the same reload also removes any other event penalty. Pinned by `save.test.ts` ("a reload during a rival event"). Decide whether to accept it, or to save the active event (which reverses A-5).
  evidence: Reproduced during the Story 7.1 review resolution (review question 1); owner-to-confirm 6 on the pull request.
  owner: owner decision
  resolved: owner, 2026-12-22, "all recommended" on PRs #72-#78: accepted; follows from A-5, pinned by `save.test.ts` (PR #72 owner-to-confirm 4).
- source_spec: `_bmad-output/implementation-artifacts/spec-7-1-save-envelope-and-payload-schema.md`
  summary: Property counterexample, now covered by a 1e-12 relative bound: rival base 1, growth 0, cash 999999999.9999975, steps `time dt=4.761904761904762e-9` then `clickBatch count 0`, seed 7. The loaded `cash` was not exactly equal to the live one, because `encodeBig` normalizes an unnormalized mantissa through `fromParts` (an ulp).
  evidence: Found while tightening `save-property.test.ts` to compare Big fields by value, not through `encodeBig` (review finding 12); an ulp, not a logic error.
  owner: unassigned
  resolved: `spec-fix-save-e2e-tests.md`, 2026-12-23: the 1e-12 bound is gone. `expectSameBig` is exact against the library's canonical form plus at most 2 x 2^-52 for the live value, and a fixed test pins `add(99999.99999999975, 1e-13)`; the one-ulp difference itself stays (owner decision Q13: no Big canonicalisation).

## Deferred from: Story 6.4 (2026-12-22)

- source_spec: `_bmad-output/implementation-artifacts/spec-6-4-before-you-go-boost.md`
  summary: The offline rate is `OFFLINE_RATE + BEFORE_YOU_GO_RATE * CAP * fraction` plus, in Story 6.5, the Night Shift steps, and nothing caps it at 1. At the shipped values the boost alone reaches 0.7 and the schema allows a config above 1 (offline earning faster than playing). Decide whether to clamp in `derive` or to add a schema rule once the Night Shift is built.
  evidence: Story 6.4 owner-to-confirm 1 (the rate raise is additive, as the epic words it).
  owner: story 6.5
  resolved: Story 6.5 added a schema rule (`OFFLINE_RATE` plus the best boost, `BEFORE_YOU_GO_RATE * MINIGAME_REWARD_CAP` at fraction 1, plus `NIGHT_SHIFT_MAX_LEVEL * NIGHT_SHIFT_RATE_STEP` must not exceed 1; the shipped values reach 0.95). Owner-to-confirm 2 in the 6.5 spec; `derive` does not clamp.
- source_spec: `_bmad-output/implementation-artifacts/spec-6-4-before-you-go-boost.md`
  summary: `core.normalizeLoaded` also validates a pending boost (a band id and that band's own fraction, else dropped), and `serializeState` writes `beforeYouGo`. The save envelope reader and the load must carry it and call the normaliser.
  evidence: Story 6.4 saves the boost so closing the tab to leave keeps it; OD3 puts the wiring with the real save load.
  owner: story 7.2
  resolved: `bootGame` loads through `core.save.decode`, which runs `normalizeLoaded` and carries `beforeYouGo` (Story 7.1); the save-load test is "carries a waiting before-you-go boost across the load" in `src/app/boot.test.ts`. (Story 7.2, 2026-12-22)
- source_spec: `_bmad-output/implementation-artifacts/spec-6-4-before-you-go-boost.md`
  summary: `claimBeforeYouGo` takes its band from the action and the release build can dispatch it, as the x2 claim can. Epic 9 must take the band from a finished session only before any screen offers it, and replaces the stub for the boost (Story 9.6).
  evidence: Story 6.4 scope: band from tests and the debug panel (OD6).
  owner: epic 9
  resolved: Story 9.6 (2026-12-25): `claimBeforeYouGo` is gone. `startOfflineGame` opens a core session on the boost route and `claimOfflineGame` takes `{ gameId, score }`, resolving the band in the core (`src/core/state/apply.ts`); the shipped Before-you-go offer plays Sausage Catch (`src/app/offline-offers-controller.ts`); tests: `src/core/offline/offline-games.test.ts` ("claiming the before-you-go boost from a finished session", "no action takes a band"), `src/app/debug-claim.test.ts`.
- source_spec: `_bmad-output/implementation-artifacts/spec-6-4-before-you-go-boost.md`
  summary: The welcome-back screen should show `summary.boostCashEarned` ("your boost added ..."), and a "boost waiting" state with a claim control before the player leaves. Nothing outside the debug panel shows or claims it.
  evidence: Story 6.4 is data and core only (UX-DR7); the screen is Epic 10's.
  owner: epic 10
  resolved: Story 10.5, 2026-12-27: the welcome-back dialog says "Your before-you-go boost added X Cash and Y Shares." when a boost was spent (`summaryLines` in `src/app/offline-offers-controller.ts`; test "says what the before-you-go boost added, in Cash and in Shares, and says nothing when none was spent" in `src/app/offline-offers-controller.test.ts`, and "says what a waiting before-you-go boost added, in Cash and in Shares" in `tests/e2e/welcome-back.spec.ts`). The boost-waiting state is the dialog's boost offer ("Your before-you-go boost is waiting ...", no button) and the Upgrades panel's; both are tested ("says a waiting boost is waiting, and offers no second one").
- source_spec: `_bmad-output/implementation-artifacts/spec-6-4-before-you-go-boost.md`
  summary: No harness run has an absence, so the boost's added earnings never appear in a report: `active` claims at the end of its window and `RunResult.finalState` is settled only in tests. `mixed` and `longAbsence` must claim before leaving, return, and show the added earnings (`boostCashEarned`) in the report.
  evidence: Owner decision OD1 (2026-12-22): the `mixed` part of Story 6.4's harness criterion is met in Story 6.6.
  owner: story 6.6
  resolved: closed by Story 6.6: `mixed` and `longAbsence` leave through `settleOffline`, claim the boost before each absence and report `boostCashEarned` per absence and in total (`offline` in the report, `src/sim/offline-profiles.test.ts`).
- source_spec: `_bmad-output/implementation-artifacts/spec-6-4-before-you-go-boost.md`
  summary: `OfflineSummary` has `boostCashEarned` but no `boostSharesEarned`, although the boost also raises the Shares credited. A screen that says what the boost was worth shows Cash only until this is added.
  evidence: Story 6.4 review finding 13; owner-to-confirm 9 (the boost lifts Shares).
  owner: epic 10
  resolved: Story 10.5, 2026-12-27: `OfflineSummary.boostSharesEarned` (`src/core/offline/settle.ts`, `src/core/state/types.ts`), the Shares the boost added, tested in `src/core/offline/welcome-back-screen.test.ts`. `SCHEMA_VERSION` stays 4: a summary is never saved.
- source_spec: `_bmad-output/implementation-artifacts/spec-6-4-before-you-go-boost.md`
  summary: A boost saved before a band-fraction change is dropped on load, because `normalizeLoaded` keeps it only when its fraction equals the band's own. Rebuilding the fraction from the band id would keep it.
  evidence: Story 6.4 review finding 14.
  owner: story 7.3
  resolved: policy, as the retune entry above: a change to a band's fraction bumps `SCHEMA_VERSION` and its step rebuilds the saved boost's fraction from its band id, so the boost is kept instead of dropped by `normalizeLoaded`. No step is written now, because no fraction has changed. (Story 7.3, 2026-12-22)
  note: re-owned from story 7.2 (Story 7.2, 2026-12-22): a band-fraction retune is a retune of a saved value, so it follows the policy of the Story 7.1 retune entry (a retune ships a migration, architecture 9.3); rebuilding the fraction from the band id is one option for that migration. Nothing in the autosave or load wiring depends on it.

## Deferred from: Story 6.3 (2026-12-22)

- source_spec: `_bmad-output/implementation-artifacts/spec-6-3-welcome-back-summary-and-x2-claim.md`
  summary: The save load must call `core.normalizeLoaded(state)` on the restored state (it drops an unclaimed welcome-back offer, "unclaimed offer + reload = dropped") and restore `minigameReadyAt` from the payload's `cooldowns`. The function and its tests exist; nothing calls it yet.
  evidence: Owner decision OD3 (2026-12-22): build the core function now, wire it with the real save load. `serializeState` already writes `minigameReadyAt` and never the record.
  owner: story 7.2
  resolved: `save.decode` calls `normalizeLoaded` (Story 7.1) and `bootGame` loads only through it, so an unclaimed welcome-back never survives a load and `minigameReadyAt` is restored and capped; tested in `src/app/boot.test.ts` ("passes a time-based save through the normalizer") and `src/core/save/save.test.ts`. (Story 7.2, 2026-12-22)
- source_spec: same
  summary: Architecture 9.1 lists `cooldowns` in the payload. The envelope reader (Story 7.1) must carry `minigameReadyAt` (a simulation time, the same frame as `time`; it can be negative, because a settle moves it back by the absence) there and refuse a non-finite one. `core.normalizeLoaded` resets a non-finite value and caps a far-future one as a second line.
  evidence: Story 6.3 stores the one shared cooldown as `GameState.minigameReadyAt`.
  owner: story 7.1
  resolved: `payload.ts` requires a finite `minigameReadyAt` (a negative one is kept) and `save.decode` runs `normalizeLoaded`, which resets or caps it; tests under "cooldown and boost" in `src/core/save/save.test.ts`. (Story 7.1, 2026-12-22)
- source_spec: same
  summary: The reward bands' `minScore` values (0, 25, 50, 75 on a 0 to 100 score) are placeholders, and differ from the GDD's Sausage Catch figures (0, 10, 16, 22). The real table belongs to the game, tuned by playtest.
  evidence: Owner decision OD5 (2026-12-22): placeholders to confirm; `data/minigames.ts`.
  owner: epic 9
  resolved: owner, 2026-12-22, all recommended: `data/minigames.ts` carries the GDD's Sausage Catch scores 0 / 10 / 16 / 22 (`data.test.ts`); the golden report's config hash moved. Story 9.4 reads them as an input and may retune by playtest.
  resolved (Story 9.4, 2026-12-25): kept at the GDD's 0 / 10 / 16 / 22; `game.test.ts` ("keeps the shipped bands reachable") shows a run that avoids every burnt sausage reaches the top band on the shipped numbers (the game deals 36 sausages, about 29 good). Playtest retunes stay a config change.
- source_spec: same
  summary: The runtime still offers a welcome-back through `onWelcomeBack` as well as holding the record in `GameState.welcomeBack`. The screen should read the state (it survives a missed listener) and the listener can then go.
  evidence: Story 6.2 owner-to-confirm 8 left the choice to 6.3; both are kept so no caller changes in this story.
  owner: owner decision
  re-owned: Story 10.5, 2026-12-27: the screen now reads `GameState.welcomeBack` (`dialog` in `src/app/offline-offers-controller.ts`), so a missed listener no longer matters. Removing the listener would change the runtime's public API and eight test files, and no criterion asks for it; recommended: keep it as it is. Owner to confirm.
- source_spec: same
  summary: An absence that ends while the shared cooldown still runs makes a fresh offer that `apply` refuses as `cooldown`. The screen must compare `state.minigameReadyAt` with `state.time` to grey the offer or show the wait; no selector exists.
  evidence: Story 6.3 review (edge-case hunter, blind hunter): the record does not say it is blocked.
  owner: epic 10
  resolved: Story 10.5, 2026-12-27: the dialog's two play offers say "If Sausage Catch is still resting, a press is refused and says how long to wait." when `minigameReadyAt` is above `time` at the draw (`resting` in the controller; tests "says Sausage Catch is resting while the shared cooldown runs, on both offers, before anything is pressed" and the e2e test "says Sausage Catch is resting while the shared cooldown still runs"). Partly resolved: the sentence is conditional and has no seconds, because the dialog redraws on a change and not on a tick; a press still says how long. Showing the wait as seconds, the Upgrades panel and a countdown are Story 10.6's ("the cooldown shown before Play").
- source_spec: same
  summary: A welcome-back record that is never claimed stays in state until a later absence replaces it (Move on keeps it, D16). The screen must dismiss it, which needs an action, because nothing clears it today.
  evidence: Story 6.3 scope: the screen is Epic 10's; the epic says only that a record is held and that Move on keeps it.
  owner: epic 10
  resolved: Story 10.5, 2026-12-27: `dismissWelcomeBack` (`src/core/state/apply.ts`) clears the record, `noOffer` with none and `inSession` while the welcome-back game is open; the dialog's Close and Escape dispatch it. Tests: `src/core/offline/welcome-back-screen.test.ts` and "Close dismisses the record through the core, redraws, and puts focus on the play area" in the controller test. Closing forfeits an unclaimed x2: owner to confirm. `SCHEMA_VERSION` stays 4: the record is never saved.
- source_spec: same
  summary: The claim takes its band from the action, and the release build can dispatch it. No UI calls it yet, but Epic 9 must take the band from a finished session only (never from a client choice) before any screen offers the claim, and add a test that the band source is the game.
  evidence: Story 6.3 review (blind hunter); owner decision OD6: the band comes from tests and the debug panel until then.
  owner: epic 9
  resolved: Story 9.6 (2026-12-25): `claimWelcomeBack` is gone; the x2 is claimed through `startOfflineGame` and `claimOfflineGame` from a core-opened session, and the test that the band source is the game is `src/core/offline/offline-games.test.ts` ("reads the score and ignores a band beside it", "has no claimWelcomeBack action any more") with `src/sim/welcome-claim.test.ts` (the harness passes the band's `minScore`, never a band).
- source_spec: same
  summary: The harness has no absences yet, so the `active` claim runs only in tests that start from a returned state (`RunOptions.start`). `mixed` and `longAbsence` must drive real absences and claim, per Story 6.6.
  evidence: Owner decision OD1 (2026-12-22): the `mixed` part of Story 6.3's harness criterion is met in Story 6.6.
  owner: story 6.6
  resolved: closed by Story 6.6: `mixed` and `longAbsence` claim the welcome-back x2 on each return with the scripted band and report what it paid (`welcomeBonus`), tested in `src/sim/offline-profiles.test.ts`.
- source_spec: same
  summary: `settle` moves `minigameReadyAt` back by every absence and nothing clamps it, so it drifts negative without bound; near 1e308 it could reach -Infinity, which serialises as null. Clamp at 0 on settle or on load.
  evidence: Story 6.3 review finding 14; real exposure nil (the clock guard bounds absences).
  owner: story 7.2
  resolved: `settleOffline` floors `minigameReadyAt` at 0 (`src/core/offline/settle.ts`); test "stops at 0 instead of drifting negative" in `src/core/offline/welcome-back.test.ts`. A negative value in a save is still read and kept (Story 7.1 test), which is harmless. (Story 7.2, 2026-12-22)
- source_spec: same
  summary: An offer whose `cashEarned` is 0 can be claimed, pays 0 and still starts the shared cooldown. Either `settle` skips the record when `cashEarned` is 0, or the claim refuses it; the owner decides.
  evidence: Story 6.3 review finding 16 and question 2.
  owner: epic 9
  resolved: Story 9.6 (2026-12-25, owner decision OD10): the core also refuses it. A welcome-back whose `cashEarned` is 0 is `emptyOffer` at `startOfflineGame` and at `claimOfflineGame`, with the state unchanged and no cooldown (`offline-games.test.ts`, "refuses an offer whose cashEarned is 0"); the shell says there is nothing to claim. Earlier (owner, 2026-12-22, all recommended): `settle` skips the record when `cashEarned` is 0, and the runtime queues no offer for it (`welcome-back.test.ts`, `src/app/welcomeback.test.ts`; spec-post-epic-6-fixes.md).

## Deferred from: Story 6.2 (2026-12-22)

- source_spec: `_bmad-output/implementation-artifacts/spec-6-2-away-detection-hidden-tabs-and-the-clock-guard.md`
  summary: The save load must pass the save's `highWater` to `createRuntime({ highWater })`; the first start then settles the gap since it, whatever its length. It must validate `highWater` first: the runtime throws `RangeError` for a non-finite one and does not range-check it, and `clockGuard.read` throws `StateError` for the same fault, so settle one error type and reject negative or absurdly far-future values in the loader. (Amended by agent/fix/clock-guard, ADR-9: the guard now re-anchors a `highWater` more than `CLOCK_JUMP_MAX_DAYS` from the first reading, either way, with no credit, so the loader rejects only what the runtime cannot take, a non-finite value, and need not range-check it; the first start settles the gap "whatever its length" only within that bound.) It must also write `runtime.getHighWater()` into the envelope on autosave, hidden and `pagehide` (null only if no finite wall reading was ever seen; the loader chooses what to store then). The core and runtime sides are built and unit-tested; no save exists yet (owner decision OD3).
  evidence: Story 6.2 criterion "a load of a saved game settles the gap since highWater"; the runtime stamps `highWater` on hidden and `pagehide` but there is no autosave to write it to.
  owner: story 7.2
  resolved: `bootGame` passes `meta.highWater` (finite and 0 or more, by the envelope schema) to `createRuntime`, so the runtime's `RangeError` cannot happen and one error type is settled; the runtime's `getSaveInput().highWater` is written on the 30 s timer, hidden and pagehide, with the save time when no wall reading was ever taken. Tests: `src/app/boot.test.ts` ("loads the state and settles the gap since the save once"), `src/app/autosave.test.ts` ("stores the runtime's highWater", the null fallback). (Story 7.2, 2026-12-22)
- source_spec: same
  summary: Customers must not spawn while `state.attention` is false (the tab is hidden), as rival events already do; no customer code exists yet, so Story 6.2 could only test events.
  evidence: Story 6.2 criterion "customers and events stay paused while hidden"; `customerArrived` is a GameEvent type but nothing raises it.
  owner: story 9.1
  re-owned: owner decision 2026-12-23 (pre-Epic-8 triage): from epic 8 to story 9.1, whose criterion "`attention` is false or the game is offline ... no customer appears" is where customers are built.
  resolved: Story 9.1 (2026-12-25): a `customerSpawn` due while `attention` is false is dropped and `prepare` draws afresh when it returns; `settleOffline` clears the customer and its boundaries (`src/core/customers/customers.test.ts`, "attention and offline").
- source_spec: same
  summary: The jump bound is permanent: a reading more than `CLOCK_JUMP_MAX_DAYS` past `highWater` is ignored and `highWater` never moves to it, so a real player who returns after more than a year (or loads a save that old), and a new game whose first wall reading is far from the true time, gets no offline credit at all and every later wake is measured from the stale `highWater`. Architecture 8.3 says "ignored"; it names the debug panel's Reset highWater as the recovery, but that control is dev-only and disabled. Decide whether a production re-anchor is wanted (adopt the far reading without credit, or credit the cap).
  evidence: Story 6.2 review (edge-case and blind hunters); `wakeup.test.ts` pins the current behaviour.
  decided: owner, 2026-12-22 (Epic 6 retro action item 8; architecture 8.3 "Decided", ADR-9): a reading more than `CLOCK_JUMP_MAX_DAYS` from `highWater`, ahead or behind, re-anchors `highWater` with no credit, on the wake-up and load paths.
  resolved: agent/fix/clock-guard (2026-12-22, `spec-fix-clock-guard.md`): `clockGuard.read` re-anchors both ways; `guard.test.ts` and `wakeup.test.ts` pin it on both paths.
- source_spec: same
  summary: A wall clock set back and then corrected double-counts: while it reads behind `highWater`, play steps at full rate and `highWater` stays put, so when the clock is corrected the whole interval since the stale `highWater` is an absence and is settled again at the offline rate on top of what was earned live. Suggested fix: track the monotonic seconds stepped since `highWater` last moved and subtract them from the wall gap before `isAway`.
  evidence: Story 6.2 review (finding 1); `wakeup.test.ts` "resumes offline credit once the wall clock passes highWater again" pins the current behaviour.
  decided: owner, 2026-12-22 (Epic 6 retro action item 8; architecture 8.3 "Decided", ADR-9): build the suggested fix; the seconds stepped live since `highWater` last moved come off the wall gap, and the pinned test changes to match.
  resolved: agent/fix/clock-guard (2026-12-22, `spec-fix-clock-guard.md`): the runtime's `steppedSinceAnchorMs` comes off the wall gap and resets when `highWater` moves; `wakeup.test.ts` "does not credit twice an interval played live while the clock read behind".
- source_spec: same
  summary: A wall clock moved back before a long sleep gives wall gap 0, so the wake-up steps the whole monotonic gap at full rate (architecture 7.2 table: within the limit means running). Where the browser's monotonic clock keeps counting through sleep, that earns an absence at 100% instead of the offline rate. The guard stops the wall clock minting credit, not the monotonic one. Consider settling a monotonic gap above the limit offline too when the wall gap is refused.
  evidence: Story 6.2 review (edge-case hunter); the architecture accepts live play on the monotonic clock (7.1, 8.3), and browsers differ on whether `performance.now` advances in sleep.
  decided: owner, 2026-12-22 (Epic 6 retro action item 8; architecture 8.3 "Decided", ADR-9): measure first. Measure `performance.now` through sleep on desktop Chromium, desktop Firefox and the reference iPhone SE Safari; settle such a gap as an absence only where it advances. Forward edits within the bound are accepted (point 4).
  owner: owner decision
  re-owned by the Story 10.9 build (the Phase 1 exit check is this story): the hand measurement is owner item O4 in `_bmad-output/implementation-artifacts/phase-1-exit-report.md`; then a fix if any browser advances.
- source_spec: same
  summary: Three runtime behaviours are not pinned by a unit test: removing `accMs = 0` in `settleAway`; the debug skip passing `lastWake` rather than `lastWake + 1000` to `settleAway`; `pagehide` calling the wake path rather than only stamping. The debug panel's mode wiring is covered by e2e only.
  evidence: Story 6.2 review (finding 10).
  owner: story 6.3
  resolved: closed by Story 6.3: `src/app/welcomeback.test.ts` pins each (the `accMs` reset, the debug skip's `lastWake`, `pagehide` stepping the carried gap exactly), each seen failing against a mutant. The panel's mode wiring stays e2e-only.
- source_spec: same
  summary: `dispatch` and the debug changes on a stopped or halted runtime still go through `catchUp`, so a long wall gap is settled offline, which contradicts "a restart drops the stopped gap"; after a failed settle a restart moves `highWater` and drops that absence. Either refuse `dispatch` when the runtime is not running, or record it as a consequence of the spec's assumption 4.
  evidence: Story 6.2 review (finding 12).
  owner: story 7.2
  resolved: Recorded as a consequence of the Story 6.2 assumption 4, not changed (the existing test "dispatch on a stopped runtime steps to now" pins it): architecture 9.2 "As built (Story 7.2)" says so. What 7.2 adds is that the autosave never saves for a runtime that is not running (`Runtime.isRunning`); tests "stopped dispatch" in `src/app/checkpoint.test.ts` and "does not save a runtime that has stopped" / "a core failure halted" in `src/app/autosave.test.ts`. (Story 7.2, 2026-12-22)
- source_spec: same
  summary: The debug panel's offline skip message says "Skipped N seconds offline" even when `OFFLINE_CAP_HOURS` clipped the credit. Show the credited seconds, or a "capped" note; needs the skip to return the summary.
  evidence: Story 6.2 review (finding 13, optional).
  owner: story 6.3
  resolved: closed by Story 6.3: `hooks.skip(seconds, 'offline')` returns the settle's summary and the panel says "Skipped N seconds offline; the cap credited M seconds." when `capped` (`debug-claim.test.ts`, `tests/e2e/debug.spec.ts`). An uncapped skip keeps its old message.

- source_spec: same
  summary: A property test in `src/core/offline/settle.test.ts` (the "never raises share ... (A-1, property)" block near line 199) failed once in a full `make unit` run during the Story 6.2 fixes and passed on eight isolated reruns; the first failing counterexample was not captured. It failed twice more in the PR #65 CI runs (once on `test-windows`, once on `test`), both times with the counterexample `[1260, 22617.768424810703, false]` (count, away, won), and it is deterministic: `settleOffline` on `owned: { 'bun-tray': 1260 }`, no win, away 22617.768424810703 s returns `shareBefore` 0.9999999999999999 and `shareAfter` 1, so the property `shareAfter <= shareBefore` fails by one rounding step. Replaying the CI seeds does not reproduce it because fast-check shrinks to that input only when it generates a neighbouring one; a test with the three constants does. The cause is rounding in the share curve (`rival.share`) near 1, not in this PR (settle's share maths is unchanged); pin the counterexample as a fixed case, then fix the rounding or state the tolerance. It is a real defect, found by chance, so it is not only a flake. `settle.ts` is unchanged by 6.2. Originally filed as a flake; it is a rounding defect in `shareOf`, fixed on `agent/fix/a1-share-rounding` (see `resolved:`). TEA test review was to pin the counterexample and fix the test or the settle (the property test runs unseeded at 200 runs; retro action item 5, sprint-status id 45; re-owned from `epic 6` at the Epic 6 close).
  evidence: Story 6.2 resolve run; one failure in `make unit`, none in isolation.
  owner: unassigned
  resolved: owner, 2026-12-22: not a flake but a rounding defect in `shareOf` (the library divides by a rounded reciprocal, so `yours / (yours + rival)` is not monotone in the rival). `shareOf` now computes `1 / (1 + rival / yours)`, which rounds monotonically; the counterexample is pinned in `settle.test.ts` and `rival.test.ts` (branch `agent/fix/a1-share-rounding`).

## Deferred from: Story 6.1 (2026-12-22)

- source_spec: `_bmad-output/implementation-artifacts/spec-6-1-offline-settle-in-closed-form.md`
  summary: `settleOffline` derives with an empty entitlement set, like `step` and `checkWin`. When an entitlement changes income, the offline rate or the cap, the settle must take the live set.
  evidence: Raised by the Story 6.1 review; no entitlement affects those figures yet.
  owner: story 6.5
  resolved: Story 6.5 threaded one context (`core.context()`, built from the `entitlements` supplier of `createCore`) through `apply`, `step`, the win check, Move on, rival events, `settleOffline`, the runtime snapshot and the harness; `context.test.ts` pins each path and that `apply` and `derive` agree on cost, and a scan fails on a new private empty context.
- source_spec: same
  summary: `summary.shareBefore` is measured without a running rival event (so `shareAfter <= shareBefore` holds for any event), which can differ from the share the player last saw. The welcome-back screen should show it as "before you left" knowing that.
  evidence: Raised by the Story 6.1 review; owner-to-confirm 2 in the spec.
  owner: epic 10
  note: Story 6.3 is the data side only (UX-DR7); the welcome-back screen that shows "before you left" is Epic 10's, so the entry moves there.
  resolved: Story 10.5, 2026-12-27: the dialog's share line reads "Your market share was X% when you left and is Y% now, so the rival pulled ahead by Z points. A rival event that was running is not counted in either figure." (`summaryLines`; test "names the time away, the credited time, whether the cap was hit, the Cash and Shares, and the share before and after").
- source_spec: same
  summary: `settleOffline` is not idempotent for an interval: settling the same absence twice credits it twice. The wake-up and load paths must call it once per absence and advance `highWater`.
  evidence: Raised by the Story 6.1 review; the clock guard and wake-up are Story 6.2, the save load is Story 7.2.
  owner: story 6.2
  resolved: closed by Story 6.2 for the wake-up path: `catchUp` in `src/runtime/wake-up.ts` settles a wall gap above `BACKGROUND_MAX_GAP_SECONDS` once, drops the monotonic gap it covers and moves `highWater` to the reading, so a second wake or an action credits nothing more (`wakeup.test.ts`). The load path is the second owner, story 7.2.
- source_spec: same
  summary: The save load (Story 7.2) must also settle each absence once and advance `highWater`; this is the second owner of the settle-once entry above.
  evidence: Raised by the Story 6.1 review (finding 10).
  owner: story 7.2
  resolved: The load starts the runtime with the save's `highWater`; `start()` settles the gap once and moves `highWater`, and the next save writes it. Tests "settles the gap since the save once" and "writes the advanced highWater into the next save" in `src/app/boot.test.ts`. (Story 7.2, 2026-12-22)
- source_spec: same
  summary: The settle shifts `arrivedAt` and `win.heldSince` back while `time` stays put, but the sim reads both as real timestamps: `src/sim/driver.ts` line 52 (`heldSince + moveOnDelay`, so the bot moves on early after a settle) and `src/sim/recorder.ts` around lines 134, 177-178 and 184 (`windowStart`, `reachedAtSec`, `durationSec` skew). The `mixed` and `longAbsence` profiles must account for the shifts (an offline-held offset or clamping).
  evidence: Raised by the Story 6.1 review (finding 1); no profile calls the settle until Story 6.6.
  owner: story 6.6
  resolved: partly, by Story 6.6 (the recorder half is fixed; the driver half is declared intentional, A-6, and is pinned by one unit test only): the recorder keeps a wall clock (`noteAway`) and dates stages, arrival and the dividend window on it, reading `arrivedAt` and `heldSince` before a settle moves them (`src/sim/absence-clock.test.ts`). Move on's delay reads the shifted `heldSince` on purpose: credited seconds count as time held (A-6); a test pins it.
- source_spec: same
  summary: `settleOffline` ignores `pending` when working out a `yours` event's time left, so an event that ended inside `pending` time is credited at its multiplier for too long. Either state it in the architecture 8.1 "As built" paragraph or have the wake-up drain `pending` first. The runtime wake-up now drains `pending` first (Story 6.2, `settleAway`); the save load must do the same, or state it.
  evidence: Raised by the Story 6.1 review (finding 9, question 4); the spec rejected the branch as `step` drains `pending` first.
  owner: story 7.2
  resolved: The load settles through `runtime.start()`, whose `settleAway` finishes `pending` first; test "finishes pending time before it settles the gap" in `src/app/boot.test.ts` (a save with `pending` 40 and a one-hour gap ends with `pending` 0 and `time` 40). (Story 7.2, 2026-12-22)
- source_spec: same
  summary: The settle drops a running rival event without raising an `eventEnd` on the outbox, so a banner built from the outbox would not clear. Decide in the wake-up whether the UI reads `state.activeEvent` or the outbox.
  evidence: Raised by the Story 6.1 review (question 3); the architecture says an event is dropped, never saved, and no event runs offline.
  owner: story 6.2
  resolved: closed by Story 6.2: the outbox has no `eventEnd` event type at all (the end is a boundary, not an outbox event), so a banner reads `state.activeEvent` from the snapshot, which the settle sets to null. Pinned in `wakeup.test.ts`; stated in architecture 7.2 "As built".
- source_spec: same
  summary: `src/sim/offline-benchmark.test.ts` cannot tell a closed form from a per-second loop (a looped cash mutant passed), and its second test calls the capped 8 h path 200 times inside 1 s, a possible CI flake. Assert derive and add call counts equal for 8 h and a month, or drop the second test.
  evidence: Raised by the Story 6.1 review (finding 11).
  owner: story 6.6
  resolved: partly, by Story 6.6 (the call count catches a per-second loop over Big values, not one over plain numbers; see the follow-up below): the benchmark now counts derive, add, mul and fromNumber calls for 1 hour, 8 hours and a month and requires them equal (a looped mutant fails it); the 200-call timing test is gone.
- source_spec: same
  summary: The equivalence test runs `reference.step` with no boundaries, so Cash and Shares reduce to rate x seconds on both sides. A property varying event multiplier, `endsAt` and absence would cover the segment arithmetic; there is no test for `endOfSlice: true`, a zero cap (`OFFLINE_CAP_HOURS` 0), or `heldSince` after the cap bites past the clamp.
  evidence: Raised by the Story 6.1 review (finding 12); TEA test-review follow-up.
  owner: story 6.6
  resolved: closed by Story 6.6: a property over event multiplier, end time and absence, an `endOfSlice` test, a zero-cap test and a capped `heldSince` test are in `settle.test.ts`; mutants of the segment arithmetic and the held shift fail them.

## Deferred from: code review of spec-1-1-project-scaffold (2026-12-12)

- Resolved: the `AGENTS.md` Project commands row no longer mentions a database.

## Deferred from: code review of spec-1-2-big-number-facade-and-codec (2026-12-14)

- source_spec: `_bmad-output/implementation-artifacts/spec-1-2-big-number-facade-and-codec.md`
  summary: Prove in a production Vite build that `break_infinity.js` default import is the class, not the namespace.
  evidence: `core/big/library.ts` casts the default import for typing only. Nothing in `src/app` imports core yet, so `npm run build` cannot exercise it; Story 1.7 (runtime) is the first story that bundles core. Add a smoke assertion there.
  owner: unassigned
- Decided in the Epic 1 cleanup: NaN is rejected at the input boundaries, not in the `Big` facade. Config validation rejects NaN and Infinity for every number (`v.finite()`, tested for balance, items, locations and overrides) and `decodeBig` never returns NaN. Still to do at the remaining boundaries: `owned` counts when saves load (Story 7.1) and action payloads (Epic 2).
  resolved: the decision is recorded; the `owned` count check at save load is the Story 7.1 entries below, and action payloads were Epic 2's (agent/fix/epic-4-decisions, 2026-12-21).
- source_spec: `_bmad-output/implementation-artifacts/spec-1-2-big-number-facade-and-codec.md`
  summary: Contract round-trip for break_eternity.js is epsilon-only and positive-only.
  evidence: break_eternity's `fromMantissaExponent` perturbs the mantissa by an ulp, so exactness cannot be asserted for it. Zero and negatives are covered for the facade in `codec.test.ts` only.
  owner: unassigned

## Deferred from: code review of spec-1-3-config-schema-data-modules-and-validation (2026-12-14)

- source_spec: `_bmad-output/implementation-artifacts/spec-1-3-config-schema-data-modules-and-validation.md`
  summary: Add upper bounds to config values.
  evidence: Every range is open-ended above, so a huge cost or rate validates. Pick limits once the harness shows real ranges (Epic 3).
  owner: unassigned
- Closed by design in the Epic 1 cleanup: `core/config/fixture.ts` is deliberately not kept equal to `data/balance.ts`, so retuning does not break core tests. Its keys are type-checked and its validity is tested; the fixture comment says so.

## Deferred from: code review of spec-1-4-seeded-rng-with-named-streams (2026-12-14)

- source_spec: `_bmad-output/implementation-artifacts/spec-1-4-seeded-rng-with-named-streams.md`
  summary: Decide how a save from before a new RNG stream was added restores it.
  evidence: `restoreRng` requires exactly the five known streams and throws on a missing or extra one, and the snapshot carries no version. Story 7.1 (save envelope) and 7.3 (migrations) own the policy, for example deriving a missing stream from the seed. Unverified until a stream is added.
  owner: story 7.1
  resolved: owner decision OD5. Schema version 1 requires exactly the five streams (`rngSchema` is strict, so a missing or extra stream is a refusal); a future added stream bumps `schemaVersion` and its migration derives the stream from the saved seed, as architecture 9.3 puts defaults in migrations. Tests under "RNG streams" in `save.test.ts`. (Story 7.1, 2026-12-22)

## Deferred from: code review of spec-1-5-game-state-and-exact-stepping (2026-12-14)

- source_spec: `_bmad-output/implementation-artifacts/spec-1-5-game-state-and-exact-stepping.md`
  summary: Decide how a handler that reschedules itself at the current time is stopped, and whether `schedule` rejects past times or unregistered kinds.
  evidence: Only `MAX_BOUNDARIES_PER_STEP` bounds it, so a live loop would burn one cap per frame with `pending` never clearing. No real handler exists yet; settle it with the first story that adds a kind (Epic 4 or 9).
  resolved: Story 4.5 closed it; `core.step` throws when a whole `MAX_BOUNDARIES_PER_STEP` fires with the clock unmoved (agent/fix/epic-4-decisions, 2026-12-21).
- source_spec: `_bmad-output/implementation-artifacts/spec-1-5-game-state-and-exact-stepping.md`
  summary: Bound or drain the outbox in long runs.
  evidence: `emit` appends without a cap and copies the array; a long offline or harness run with no drain grows it. Story 1.7 (runtime) owns draining; the harness must drain too (Epic 3).
  resolved: the runtime drains the outbox (Story 1.7) and the harness recorder drains per slice (`src/sim/recorder.ts`) (agent/fix/epic-4-decisions, 2026-12-21).
- source_spec: `_bmad-output/implementation-artifacts/spec-1-5-game-state-and-exact-stepping.md`
  summary: Write the reader for `serializeState` and validate `owned` counts and ids.
  evidence: `derive` trusts `owned` (negative, fractional or unknown ids give wrong income). Story 7.1 owns the envelope and validation of untrusted saves (ASVS V2.2.1).
  owner: story 7.1
  resolved: `owned` keys must be config item ids (prototype keys and `grill-master` refused) and counts whole numbers from 0 to the safe-integer limit (`payload.ts`; tests under "items, Grill Master and clicks"). (Story 7.1, 2026-12-22)

## Deferred from: code review of spec-1-6-platform-ports-and-adapters (2026-12-14)

- source_spec: `_bmad-output/implementation-artifacts/spec-1-6-platform-ports-and-adapters.md`
  summary: Add a controllable fake `AdProvider` to `platform/memory`.
  evidence: The memory platform has no `ads`, so a test cannot reach the available, rewarded, dismissed or failed paths. Add it with the first story that consumes ads (Epic 6 or 9).
  owner: phase 4
  note: re-owned from epic 9 (Story 9.1, 2026-12-25, OD12): ads are Phase 4 and Epic 9's bigger rewards come through the mini-game, so Epic 9 consumes no ad.
  note: re-owned by Story 6.3 (owner decision OD6, 2026-12-22): Epic 6 claims take a band from tests and the debug panel only, so no fake ad provider is built there.
- source_spec: `_bmad-output/implementation-artifacts/spec-1-6-platform-ports-and-adapters.md`
  summary: Test the default browser-global wiring of the web adapters.
  evidence: Every web test injects its dependencies, so a wrong default (wall clock as monotonic, unbound `requestAnimationFrame`) would pass `make unit`. Story 1.7 is the first caller; add a `globalThis`-stub test or a Playwright check there.
  resolved: the default web wiring is exercised by the shell test in a real browser (Story 1.7, recorded under "From Story 1.7") (agent/fix/epic-4-decisions, 2026-12-21).

## From Story 1.6 second review

- Done in the Epic 1 cleanup: `cancel` releases the fallback frame timer; `createWebPlatform({ storage })` writes through the injected store. Widen overrides (clock, frames, lifecycle) only when a story needs them.
- Memory storage hooks to fail `read` and `remove`, with the first load-failure test (1.7 or Epic 7).
  owner: story 7.2
  note: re-owned from epic 7 (Story 7.1, 2026-12-22): storage failure paths belong to the autosave and load wiring of Story 7.2.
  resolved: `createMemoryStorage()` has `failReads`, `failRemoves`, `failAfter(n)` and `writeKeys()`; used by the first load-failure tests ("treats storage that cannot be read as a failure" in `src/app/boot.test.ts`, the crash test in `src/app/crash.test.ts`); `src/platform/memory/memory.test.ts`. (Story 7.2, 2026-12-22)
- Decide whether frame time and `Clock.monotonicNow` share an origin in the fake platform (1.7).
  resolved: frame time is ignored in favour of `Clock.monotonicNow` (Story 1.7, recorded under "From Story 1.7") (agent/fix/epic-4-decisions, 2026-12-21).
- bfcache restore signal (`pageshow`) and `persist` retry after denial, if the shell needs them. `pageshow` is still open after the Epic 2 retro fixes.
  owner: story 16.2
  re-owned: Phase 2 epics (2026-12-31, `bmad-create-epics-and-stories`): from phase 2 to Story 16.2 (saves across builds), which decides whether the hosted build needs a `pageshow` signal or a `persist` retry and closes the entry or builds the part it needs. Story 16.5's playtest kit asks friends to export saves, since Safari can clear storage after 7 days without a visit.
  re-owned: phase 2 (post-epic 10 fix F4, 2026-12-27): the Epic 10 retro rechecked only the autosave re-arm entry (`epic-10-retro-item-98`); this entry's Story 10.1 note stands (no Phase 1 screen needs a `persist` retry or a `pageshow` signal), and with no consumer in Epic 10 it waits for the Phase 2 first-story context.
  re-owned: Story 10.1 (2026-12-27): the earlier note stands: after a bfcache restore the runtime's next wake-up settles the wall gap, so no `pageshow` signal is needed; the `persist` retry needs a screen that tells the player storage may be cleared, and no Phase 1 UX requirement asks for one (unchecked until stories 10.3 to 10.5 are built: recheck at the Epic 10 retro).
  note: re-owned from epic 7 (Story 7.1, 2026-12-22): `pageshow` and the `persist` retry are storage and lifecycle wiring, which Story 7.2 builds.
  note: re-owned from story 7.2 (Story 7.2, 2026-12-22): not needed yet. After a bfcache restore the runtime's next wake-up reads the wall gap since the `highWater` stamped at `pagehide` and settles it, so no `pageshow` signal is required; a `persist` retry matters only once the shell can tell the player that storage may be cleared, which is a shell screen.

## From Story 1.7

- Resolved here: the outbox is drained by the runtime (`onEvents`); the Vite-bundle check of `core/big` runs through the Playwright shell test; frame time is ignored in favour of `Clock.monotonicNow`; the default web wiring is exercised by the shell test in a real browser.
- Still open from 1.6: memory storage failure hooks for `read` and `remove` (Epic 7); `pageshow` bfcache signal.
  resolved: duplicate of the two Story 1.6 second-review bullets above, which carry the owners (agent/fix/epic-4-decisions, 2026-12-21).
- The `Lifecycle` port cannot report current visibility, so `start()` assumes visible. Add a query if the shell can start in a background tab (Epic 6.2).
  owner: story 6.2
  resolved: closed by Story 6.2: `Lifecycle.isHidden()` (web reads `document.visibilityState`, the fake tracks `hide`/`show` and can start hidden); `start()` takes the 1 s timer and attention off when the page is already hidden.
- `Action` has one member. Click and buy (Epic 2) widen it, and `apply` then needs the `rng` parameter back if they draw.
  resolved: `Action` now has click, clickBatch, buy, moveOn and setAttention members (`src/core/state/apply.ts:16`) (agent/fix/epic-4-decisions, 2026-12-21).

## Deferred from: code review of spec-1-7-runtime-loop-and-store (2026-12-15)

- Done: the owner confirmed the reworded Story 1.7 AC on 2026-12-15.
- A step that fails mid-tick-loop leaves earlier ticks unpublished and halts the loop; decide how a fatal error reaches the UI (Story 10.1). Events queued by those earlier ticks are never delivered.
  owner: story 10.1
  resolved: Story 10.1 (2026-12-27): decided and pinned: the loop halts, `Runtime.onFailure` listeners are told once with the error, the earlier ticks' state and events are neither published nor delivered (that state may be the cause), a halted runtime saves nothing, and the shell shows "The game has stopped" (`Problems.stopped`, `main.ts`). Tests: `src/app/runtime.test.ts` ("runtime failure route"), `src/app/problems.test.ts` ("a stopped game").
- Done in the Epic 1 cleanup: `stop()` publishes pending throttled state (not after a failure).
- Events emitted while no `onEvents` listener exists are discarded; settle with Story 7.2, the first story to subscribe to `onEvents` (proposed note in `epics.md`; Epic 2 raises events but adds no consumer).
  owner: story 7.2
  resolved: Owner decision OD2 (2026-12-22): no buffer. The autosave registers its `onEvents` listener before `runtime.start()` (`bootGame`), tested in `src/app/autosave.test.ts` ("sees an event the start itself drains", "misses that event when it is registered after start"). `epics.md` Story 7.2 says so. (Story 7.2, 2026-12-22)
- Done in the Epic 1 cleanup: subscriber and `onEvents` listener errors go to the `reportError` dependency, so `dispatch` no longer throws for an applied action.
- Done in the Epic 1 cleanup: tests for hide/show from inside a subscriber during a wake, `start()` after `stop()` (drops the gap, assumes visible) and `dispatch` on a stopped runtime (steps to now, applies, schedules nothing); `main.ts` stops the runtime on hot reload.
- `main.ts`: blank page on boot failure (Story 10.1, per the Epic 1 retro).
  owner: story 10.1
  resolved: partly, Story 10.1 (2026-12-27): see the 7.6 entry above: the boot failure screen replaces the blank page; the `main.ts` wiring is tested only through its extracted parts (`mountOrStop`, `routeFailures`, `createShowBootFailure`), and Story 10.7 owns the end-to-end check.
- `main.ts` passes `console.error` as `reportError`, so subscriber and listener failures are effectively silent in production until Story 10.1 routes them to the UI.
  owner: story 10.1
  resolved: partly, Story 10.1 (2026-12-27): `reportError` is `createReportError` (`src/app/report-error.ts`): the console and the problems log, which shows the plain message and feeds Copy diagnostics. It had recorded to the problems log since Epic 7; Story 10.1 extracts and tests it. That `main.ts` passes it to every consumer is untested (Story 10.7 entry below).
- Homes in `epics.md`: fatal-error routing, boot failure and silent `reportError` are proposed notes at the end of Story 10.1 (before 10.2); events with no listener is a proposed note at the end of Story 7.2 (before 7.3). Both wait for the owner to confirm. Still without a home: `owned` count validation (Story 7.1) and action payload validation (Epic 2).
  owner: story 7.1
  resolved: `owned` count validation is in the save reader (`payload.ts`). Action payload validation stays with Epic 2, which this note already named. (Story 7.1, 2026-12-22)

## Deferred from: code review of spec-2-1-buy-items-and-earn-cash (2026-12-16)

- source_spec: `_bmad-output/implementation-artifacts/spec-2-1-buy-items-and-earn-cash.md`
  summary: Events raised with no `onEvents` listener are still discarded and the core outbox is only drained by the runtime.
  evidence: Story 2.1 raises `buy` events but the first event consumer is Story 7.2 (`beforeMoveOn` autosave trigger; proposed note in `epics.md`), ahead of audio (Phase 5); decide there whether to buffer.
  owner: story 7.2
  resolved: Owner decision OD2 (2026-12-22): no buffer, listener registered before start; see the Story 1.7 entry above. The first consumer is the autosave's `beforeMoveOn` listener. (Story 7.2, 2026-12-22)
- source_spec: `_bmad-output/implementation-artifacts/spec-2-1-buy-items-and-earn-cash.md`
  summary: `core.applyResult` has no production caller; the runtime's `dispatch` returns void, so the UI cannot yet see `insufficient` or `unknown`.
  evidence: Epic 10 UI should use `applyResult` or derive affordability from `derive`.
  owner: epic 10
  resolved: Story 10.2, 2026-12-27: `Runtime.dispatch` returns the core's `ApplyResult` (`src/runtime/runtime.ts`, tested in `src/app/runtime.test.ts` "dispatch result"), and the play controller uses it to say a click was capped and a buy was short (`src/app/play-controller.ts`).

## Deferred from: code review of spec-2-2-grill-master-click-item (2026-12-16)

- source_spec: `_bmad-output/implementation-artifacts/spec-2-2-grill-master-click-item.md`
  summary: The `buy` event carries no item id, so audio or UI cannot tell what was bought.
  evidence: `GameEvent` payloads are added by the consuming story (Phase 5 audio); add the id then.
  owner: owner decision
  re-owned: owner decision 2026-12-21 (agent/post-epic-5): Phase 5 (art direction and audio) has no epic or story yet, so the owner names the story that adds the payload when that phase is planned.
  decided: owner, 2026-12-23 (pre-Epic-8 triage, all recommended), T1 and Q6: stays owner-owned until Phase 5 is planned. Story 8.1 puts an id only in its own `achievementUnlocked` event; the story that consumes the `buy` payload adds it. Keeps the code.
- source_spec: `_bmad-output/implementation-artifacts/spec-2-2-grill-master-click-item.md`
  summary: Validate `grillMaster` and `clicks` when saves load.
  evidence: A negative, fractional or NaN level gives a NaN cost; Story 7.1 owns untrusted save validation.
  owner: story 7.1
  resolved: `grillMaster`, `clicks` and `eventsCountered` must be whole numbers from 0 (`payload.ts`; "items, Grill Master and clicks"). (Story 7.1, 2026-12-22)

## Deferred from: Story 2.3 (2026-12-16)

- source_spec: `_bmad-output/implementation-artifacts/spec-2-3-core-enforced-click-cap.md`
  summary: Story 7.1 must reset `clickTokenAt` to the loaded `time` and start a full bucket when loading a save.
  evidence: The bucket is not saved; a stale `clickTokenAt` of 0 would only over-fill to `CLICK_BURST`, but should be explicit.
  owner: story 7.1
  resolved: `save.decode` starts a loaded state with `clickTokens` at `CLICK_BURST` and `clickTokenAt` at the loaded `time` ("what a load resets" in `save.test.ts`). (Story 7.1, 2026-12-22)
- source_spec: `_bmad-output/implementation-artifacts/spec-2-3-core-enforced-click-cap.md`
  summary: The `clickBatch` window direction (ends at `state.time`) and the 1,000,000 count bound.
  evidence: The epic does not say which side of `state.time` the window lies on.
  resolved: the owner confirmed both as built on 2026-12-16 (see "Owner decisions, Epic 2 retro").

## Deferred from: Story 2.4 (2026-12-16)

- source_spec: `_bmad-output/implementation-artifacts/spec-2-4-milestone-tiers.md`
  summary: `click` and `buy` still derive with an empty `NO_ENTITLEMENTS` set, and `step` and the runtime use constant empty contexts.
  evidence: No story-2.4 criterion or derived value depends on entitlements. Thread the runtime's entitlements through `apply` and `step` with the first story whose derived value reads them (Story 6.5).
  owner: story 6.5
  note: the entitlements part is owned by Story 6.5, owner decision 2026-12-21.
  resolved: Story 6.5 threaded one context (`core.context()`, built from the `entitlements` supplier of `createCore`) through `apply`, `step`, the win check, Move on, rival events, `settleOffline`, the runtime snapshot and the harness; `context.test.ts` pins each path and that `apply` and `derive` agree on cost, and a scan fails on a new private empty context.
- source_spec: `_bmad-output/implementation-artifacts/spec-2-4-milestone-tiers.md`
  summary: Grill Master Big milestones count towards the global `MILESTONE_BIG_GLOBAL` factor and the factor does not multiply the flat click part.
  evidence: The epic says each Big milestone multiplies "all income"; Grill Master has the same milestone rules but earns no income itself.
  resolved: the owner confirmed both as built on 2026-12-16 (see "Owner decisions, Epic 2 retro").
- source_spec: `_bmad-output/implementation-artifacts/spec-2-4-milestone-tiers.md`
  summary: `milestone` events carry no level or tier.
  evidence: Payloads are added by the consuming story (Phase 5 audio).
  owner: owner decision
  re-owned: owner decision 2026-12-21 (agent/post-epic-5): as the entry above, Phase 5 audio has no epic or story yet.
  decided: owner, 2026-12-23 (pre-Epic-8 triage, all recommended), T2 and Q6: as the `buy` entry: stays owner-owned until Phase 5 audio is planned, and the consuming story adds the payload. Keeps the code.

- source_spec: `_bmad-output/implementation-artifacts/spec-2-5-signature-effects-at-level-1000.md`
  summary: Validate that the signature item ids (bun-tray, condiment-station, second-griddle, tea-urn) exist in config, and decide whether SIG_* values need bounds.
  evidence: Edge-case and blind reviewers; ids are fixed in core and a rename would silently disable an effect.
  resolved: done in the Epic 2 retro fixes. Config validation requires the four ids and bounds `SIG_CONDIMENT_INTERVAL` and `SIG_URN_EVENT` to (0, 1] and `CLICK_INCOME_SHARE * SIG_GRIDDLE_SHARE` to at most 1. Upper bounds for the other keys still wait for the harness (Story 1.3 entry).

## Deferred from: Epic 2 retrospective (2026-12-16)

- source_spec: `_bmad-output/implementation-artifacts/epic-2-retro-2026-12-16.md` (F3)
  summary: Entitlements are still not threaded through `apply`, `step` and the runtime; three separate empty contexts remain (`NO_ENTITLEMENTS` in `apply.ts`, `STEP_CONTEXT` in `step.ts`, `DERIVE_CONTEXT` in `runtime.ts`).
  evidence: No story reads entitlements yet, so nothing can disagree. Deferred unchanged. With the first story whose derived value reads them (Story 6.5), pass one context through all three and add a test that `apply` and `derive` agree on cost. The memo-key guard in `derive.test.ts` (F15) already fails if `derive` reads a new state field without a key change; entitlements are keyed by Set identity. Owned by Story 6.5, owner decision 2026-12-21.
  owner: story 6.5
  resolved: Story 6.5 threaded one context (`core.context()`, built from the `entitlements` supplier of `createCore`) through `apply`, `step`, the win check, Move on, rival events, `settleOffline`, the runtime snapshot and the harness; `context.test.ts` pins each path and that `apply` and `derive` agree on cost, and a scan fails on a new private empty context.
- Done (Epic 1 retro item 6): `tests/e2e/runtime.spec.ts` reads a probe that exists only in the `e2e` Vite mode build; `scripts/smoke.mjs` fails if the probe is in `dist/`. Hidden-tab time is not asserted: a hidden runtime still wakes once a second, so the test checks `attention` instead. The `pageshow` bfcache signal from the Story 1.6 follow-ups remains open.
- source_spec: `_bmad-output/implementation-artifacts/epic-1-retro-2026-12-15.md` (item 7)
  summary: Gates are not checked on Windows in CI.
  evidence: Needs a `windows-latest` job in `.github/workflows/ci.yaml`, which agents may not edit. Proposed in the Epic 2 retro fixes PR for the owner.
  owner: owner decision
  resolved: owner, 2026-12-16 (commit 0dd8869): `ci.yaml` carries a `test-windows` job (`windows-latest`: `make lint unit`, `make migrate seed integration`). Recorded in the pre-Epic-8 triage, 2026-12-23 (A1).
- source_spec: `_bmad-output/implementation-artifacts/epic-1-retro-2026-12-15.md` (item 9, remaining)
  summary: A handler that reschedules itself at the current time is still bounded only by `MAX_BOUNDARIES_PER_STEP`.
  evidence: Handler invariants (Epic 1 retro item 9, F15) are now checked in `step`: time, `pending`, boundary order, finite boundary times and no returned boundary earlier than the one handled; tested with fake handlers. Numbering follows the retro document; `sprint-status.yaml` calls this action `epic-1-retro-item-8-...`. `BACKGROUND_MAX_GAP_SECONDS` is homed in Story 6.2's criteria in `epics.md`, so no code waits on it here. The self-rescheduling handler waits for the first boundary kind (Epic 4); see the Story 1.5 entry.
  resolved: Story 4.5 added the first boundary kind and the unmoved-clock guard in `core.step` (agent/fix/epic-4-decisions, 2026-12-21).
- Done (Epic 1 retro item 5): the Story 1.7 open items (fatal-error routing, blank page on boot failure, silent `console.error`, events discarded with no listener) are noted in `epics.md` under Stories 10.1 and 7.2 as proposed carries, for the owner to confirm. Still open in their stories: `owned` count validation (Story 7.1), action payload validation (Epic 2).

## Owner decisions, Epic 2 retro

Recorded 2026-12-16, from the owner.

- F6, items from regions 2 and 3 being buyable: accepted for now. It will be gated later: `buy` will reject items outside the current region's `itemIds`, in Story 4.4 (criterion added to `epics.md` on 2026-12-16). Until then the Epic 3 harness bot restricts itself to the region 1 items (`regions[0].itemIds`), which Story 3.1 now states as a criterion and Story 4.4 removes.
- F7, confirmed as built.
  - Story 2.3: the `clickBatch` window ends at `state.time`; the batch count is capped at 1,000,000.
  - Story 2.4: Grill Master's Big milestones count towards the global income factor; the global factor does not multiply the flat click part; a level-1000 buy emits a `milestone` event with no extra multiplier; click and buy keep the empty-entitlements context for now.
  - Story 2.5: signature effects apply once at level 1000 or more; the threshold is read from the `huge` tier's `every`; `counterStrength` is a multiplier starting at 1 and Epic 4 supplies the base; "doubled" and "halved" are config multipliers; Bun Tray's bonus reaches the click income share but not the flat click part (Bun and Second Griddle compound; watch it in Epic 3).
- F11 (outbox not sorted by time) and F3 (threading entitlements through `apply`, `step` and the runtime) are deliberately deferred. Decide F11 at the first story that consumes events in order, and F3 in Story 6.5 (owner decision 2026-12-21).
  owner: unassigned

## Deferred from: Story 3.2 (2026-12-16)

- source_spec: `_bmad-output/implementation-artifacts/spec-3-2-targets-stall-detection-and-the-compare-command.md`
  summary: A floor for `HARNESS_MAX_JUMP`, or a wall-clock budget for a run, and a floor for `ITEM_COST_GROWTH` near 1 (bundle-cost precision).
  evidence: A tiny `HARNESS_MAX_JUMP` or a huge horizon now ends in a decision-limit fault (exit 3) rather than hanging, but the limit is in decisions, not seconds. Decide the floors with Story 3.4 when CI sets a time budget.
  owner: owner decision
  decided: owner, 2026-12-23 (pre-Epic-8 triage, all recommended), T3: no floor for `HARNESS_MAX_JUMP`, and none for `ITEM_COST_GROWTH` (the same reasoning). The decision-limit fault (exit 3) is the guard and CI runs in about 2 s. Keeps the code.
- source_spec: `_bmad-output/implementation-artifacts/spec-3-2-targets-stall-detection-and-the-compare-command.md`
  summary: Producers for the location, region, dividend and move-on stages, and a real three-location scenario.
  evidence: Their targets are `not-yet-available` and fail only a `--phase-exit` run; Epics 4 and 5 add the producers. Epic 2 retro item 14: income-curve passes now; Bun and Second Griddle compounding (click value x2.68 at level 1000) is for the owner to judge.
  owner: story 5.2
  resolved: closed by Story 5.2 (2026-12-21): the location and region stages came with Epic 4, the `dividend` producer (D21 window) and the paired `moveOn` stage with Story 5.2, and `scenario.test.ts` runs a three-location mini-config. The Epic 2 retro item 14 judgement is its own entry below.
- source_spec: `_bmad-output/implementation-artifacts/spec-3-2-targets-stall-detection-and-the-compare-command.md`
  summary: `track()` in `sim/run.ts` flags any fall in income, which a timed effect expiring would trigger falsely; and `exercise.ts` assumes the four signature ids and the `huge` tier.
  evidence: Review (edge-case hunter). No timed effects exist yet; the schema already requires the ids. Revisit with the first timed effect (Epic 4 events).
  resolved: closed by Story 4.5; the income-curve check reads income before event effects (agent/fix/epic-4-decisions, 2026-12-21).
- source_spec: `_bmad-output/implementation-artifacts/spec-3-2-targets-stall-detection-and-the-compare-command.md`
  summary: Review of PR 34, deferred. (a) The non-decreasing income check has no epsilon and no allowance for a timed effect expiring. (b) A run that stopped early still gets an `incomeCurve` stage: moot, since any early stop now fails the run (Story 3.1 owner decision), so the stage cannot turn a stopped run into a pass. (c) `no-stall` is close to vacuous at the default `--max-sim-days`. (d) `ratioToPrevious` is always null: populate it or drop it. (e) A profile with no target group (`longRun`) passes silently outside an exit run.
  evidence: (a) revisits with the first timed effect (Epic 4 events), (b) is closed; (c) when Story 3.4 sets a CI cap; (d) when the location stories give stages a comparable predecessor; (e) intended until later regions give `longRun` targets, and an exit run already fails it.
  owner: unassigned
- source_spec: `_bmad-output/implementation-artifacts/spec-3-2-targets-stall-detection-and-the-compare-command.md`
  summary: The `move-on-delay` run (a second run with `moveOnDelaySeconds` 0 against a wait of `DOMINANCE_TIME_CAP` at each win) is not built.
  evidence: Needs locations to wait at, so it moves to Epics 4 and 5 with the other producers. The target is `not-yet-available` and fails an exit run until then. Deliberate deferral, owner decision on PR 34.
  owner: story 5.2
  resolved: closed by Story 5.2 (owner decision OD3, 2026-12-21): `activeHeld` is paired with an `active` run of the same seed (`sim/pair.ts`, `cli.ts`) and the `moveOn` stage carries the ratio; about 1.2 on seeds 1 to 5.

## Deferred from: Story 3.3 (2026-12-16)

- source_spec: `_bmad-output/implementation-artifacts/spec-3-3-dev-only-debug-panel.md`
  summary: Wire `debugUsed` through the save loader and diagnostics, and enable reset `highWater` (the offline skip was enabled by Story 6.2).
  evidence: Stories 7.x provide the loader and diagnostics, and `highWater` lives in the runtime only until then; the panel shows Reset highWater disabled until then. The save payload carries `debugUsed` (Story 7.1), so what remains is the panel's Reset highWater (Story 7.2) and the diagnostics copy (Story 7.6, its own entry).
  owner: story 7.2
  note: re-owned from story 7.1 (Story 7.1, 2026-12-22): the payload carries `debugUsed` and a save loads it as written. Enabling the panel's Reset highWater needs the runtime to hold the loaded envelope, which is the save-load wiring of Story 7.2; the diagnostics copy is its own entry owned by story 7.6. There is no older save without the field to default: schema version 1 requires it.
  resolved: `debugUsed` loads as saved (Story 7.1; "keeps a debug flag across a load" in `src/app/boot.test.ts`), and the debug panel's Reset highWater is enabled: `debugHooks.resetHighWater()` (`src/runtime/debug-hooks.ts`), tests in `src/app/debug.test.ts` and `tests/e2e/debug.spec.ts`. The diagnostics copy is the Story 7.6 entry. (Story 7.2, 2026-12-22)
- source_spec: `_bmad-output/implementation-artifacts/spec-3-3-dev-only-debug-panel.md`
  summary: Run axe-core through Playwright on the panel and the app.
  evidence: The accessibility standard names axe-core in CI but it is not a dependency; adding one needs the owner's approval.
  owner: story 10.7
  re-owned: owner decision 2026-12-26 (accessibility correct-course, `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-26-accessibility.md` P3/P4), from story 10.6 to story 10.7: renumbered: the former Story 10.6 is now Story 10.7.
  resolved: Story 10.7 (2026-12-27): `@axe-core/playwright` came with Story 10.2 (OD3); `tests/e2e/axe.spec.ts` scans the whole page (header, tab bar, panels and the debug panel) on each of the five tabs, the debug panel alone, and Sausage Catch paused, with a planted violation to show both scans can fail. `tests/e2e/failures.spec.ts` scans the stopped, boot-failed and load-failed screens. No rule is disabled and nothing is excluded.
  decided: owner, 2026-12-23 (pre-Epic-8 triage, all recommended), T4: yes, add `@axe-core/playwright` (named in Story 10.6, AR14 and NFR4; `docs/standards/accessibility-web.md` "Machine-checkable"). Story 10.6 adds the dependency and says so in its PR.
  re-owned: owner decision 2026-12-23 (pre-Epic-8 triage, all recommended), T4: from owner decision to story 10.6, which adds the dependency.
- source_spec: `_bmad-output/implementation-artifacts/spec-3-3-dev-only-debug-panel.md`
  summary: `skip` bumps `revision` twice (marking, then the step).
  evidence: Harmless; revision only needs to change.
  owner: unassigned

## Deferred from: Story 3.4 (2026-12-16)

- source_spec: `_bmad-output/implementation-artifacts/spec-3-4-harness-in-ci-and-proposed-ci-changes.md`
  summary: Add a `--phase-exit` run to CI once Epics 4 and 5 supply the producers, and decide the `HARNESS_MAX_JUMP` floor and `--max-sim-days` cap.
  evidence: The CI run takes about 2 s at the default horizon, so no wall-clock cap was needed. `--phase-exit` fails today by design (not-yet-available stages).
  owner: owner decision
  evidence (Story 5.2): Story 5.2 supplied the producers; an exit run on the shipped config passes for the four CI profiles (a test runs it). The owner decided on 2026-12-21 (OD4(d)) to keep `--phase-exit` off in CI; switching it on is a change to the workflow arguments, which are the owner's, so the entry is owned by the owner decision (Story 10.8's acceptance criteria do not mention it). The `HARNESS_MAX_JUMP` floor and `--max-sim-days` cap are unchanged (see the Story 3.2 entry).
  decided: owner, 2026-12-23 (pre-Epic-8 triage, all recommended), T5: `--phase-exit` stays off in CI (OD4(d), 2026-12-21). Keep the 14 day `--max-sim-days` cap and no `HARNESS_MAX_JUMP` floor (T3). Keeps the code.
- source_spec: `_bmad-output/implementation-artifacts/spec-3-4-harness-in-ci-and-proposed-ci-changes.md`
  summary: Regenerate `tests/fixtures/reports/phase1.json` whenever the owner accepts a balance change; `compare` only informs.
  evidence: Owner decision: the golden never gates.
  owner: unassigned
- source_spec: `_bmad-output/implementation-artifacts/spec-3-4-harness-in-ci-and-proposed-ci-changes.md`
  summary: Serve `dist/` with the `_headers` CSP in Playwright and smoke, and fail on `securitypolicyviolation`.
  evidence: Do it in the story that adopts the file (review item 4).
  owner: unassigned
  decided: owner, 2026-12-23 (pre-Epic-8 triage, all recommended), T6: deferred until a host is chosen (seed section 5 leaves hosting to the user; architecture V3, AR16). Re-owned from owner decision to unassigned until then. Keeps the code.
  re-owned: owner decision 2026-12-23 (pre-Epic-8 triage, all recommended), T6: from owner decision to unassigned until a host is chosen.
  resolved: fix cloudflare-pages-deploy (2026-12-30): the host is Cloudflare Pages (D54). `public/_headers` ships in the build and `vite preview` serves its `/*` headers (`vite.config.ts`, `scripts/pages-headers.mjs`), so every `npm run test:e2e` flow runs under the production CSP (the `npm run perf` session does not yet: see the entry in the fix cloudflare-pages-deploy section). `tests/e2e/csp.spec.ts` fails on a `securitypolicyviolation` in the flows it drives: play, the tabs, a purchase, export, settings, Sausage Catch, Sausage Catch's falling items, a paused and a finished mini-game, the debug panel and the failed-load screen, and an injected inline script is its control. Smoke (`scripts/smoke.mjs`) is unchanged: it checks that the build boots, and its fixtures have no `_headers`, while the Playwright run already covers the CSP.
- source_spec: `_bmad-output/implementation-artifacts/spec-3-4-harness-in-ci-and-proposed-ci-changes.md`
  summary: `_headers` extras: Permissions-Policy, upgrade-insecure-requests, HSTS preload, CSP reporting, tighter Referrer-Policy regex.
  evidence: Owner decision: all stay deferred until the host is chosen (review item 5).
  owner: owner decision
  note: due: the host is chosen (Cloudflare Pages, fix cloudflare-pages-deploy, 2026-12-30). recommended: add a Permissions-Policy that turns off the features the game does not use (camera, microphone, geolocation and the like) and tighten the Referrer-Policy test regex to the exact value; leave out CSP reporting (no endpoint, and the GDD promises no telemetry) and upgrade-insecure-requests (`default-src 'self'` on an HTTPS-only host already covers it). HSTS preload does not apply to `pages.dev`, which is already on the preload list, and is the owner's choice for a custom apex domain. Nothing is built until the owner decides.
  decided: owner (Story 3.4 review item 5): all stay deferred until the host is chosen; seed section 5 leaves hosting to the user's choice. Recorded in the pre-Epic-8 triage, 2026-12-23 (A2).
  note: fix cloudflare-pages-deploy (2026-12-30): the host is now chosen (Cloudflare Pages, D54), so this decision is due. That PR adds none of the extras and lists them for the owner.
- source_spec: `_bmad-output/implementation-artifacts/spec-3-4-harness-in-ci-and-proposed-ci-changes.md`
  summary: Write the compare output to `GITHUB_STEP_SUMMARY`.
  evidence: Review item 8; information only.
  owner: unassigned
- source_spec: `_bmad-output/implementation-artifacts/spec-3-4-harness-in-ci-and-proposed-ci-changes.md`
  summary: Structural test that the `baseline` profile equals `active` minus ads and entitlements.
  evidence: Review item 10.
  owner: unassigned
- source_spec: `_bmad-output/implementation-artifacts/spec-3-4-harness-in-ci-and-proposed-ci-changes.md`
  summary: `integration`'s final line loses the 1/2/3 distinction between failing steps.
  evidence: Consider a closing stderr line naming the failing steps. Review of the PR 36 fix round.
  owner: unassigned
- source_spec: `_bmad-output/implementation-artifacts/spec-3-4-harness-in-ci-and-proposed-ci-changes.md`
  summary: The proposed `_headers` CSP is only regex-checked.
  evidence: A runtime check, an `includeSubDomains` assertion and a check that the headers are indented under `/*` stay deferred with the host decision. Review of the PR 36 fix round.
  owner: unassigned
  decided: owner, 2026-12-23 (pre-Epic-8 triage, all recommended), T7: deferred until a host is chosen, as the entry above (and A2). Re-owned from owner decision to unassigned until then. Keeps the code.
  re-owned: owner decision 2026-12-23 (pre-Epic-8 triage, all recommended), T7: from owner decision to unassigned until a host is chosen.
  resolved: fix cloudflare-pages-deploy (2026-12-30): the runtime check is `tests/e2e/csp.spec.ts`, which runs the game under the served headers. `tests/make/ci-files.test.ts` asserts `includeSubDomains`. `scripts/pages-headers.mjs` parses the file as Cloudflare Pages does and refuses a header before any path, a line that is neither a rule nor `Name: value`, or a rule other than `/*` (`tests/make/pages-headers.test.ts`).

- source_spec: `_bmad-output/implementation-artifacts/spec-3-3-dev-only-debug-panel.md`
  summary: Review of PR 35, deferred. (a) `check-release-bundle.mjs` registers signal handlers that cannot run during `spawnSync`; use async spawn so an interrupted run cleans its temp folder. (b) On Windows a temp path with spaces is unquoted in `--outDir` under `shell: true`. (c) `mountDebugPanel` returns early on hot reload and keeps the old runtime. (d) Manual accessibility pass: status re-announcement, 44 px radio targets vertical only, radio `checked` without `onChange`, contrast. (e) Tests: parser edge cases (`1e999`, `1e-3`, `5.`, `+5`), the grantCash "too large" path, the no-argument script path. (f) `debugUsed` is lost on reload until Story 7.1 (owner accepted).
  evidence: (a) and (b) matter only for an interrupted run or a Windows path with spaces; the handler comment now says so. (c) is dev-only. (d) needs a human with a screen reader; axe-core remains the open owner question. (e) low risk, covered indirectly. Also: `MAX_DEBUG_SKIP_SECONDS` must be re-checked against `MAX_PENDING_PASSES` when Epic 4 adds recurring boundaries.
  owner: owner decision
  re-owned: owner decision 2026-12-26 (accessibility correct-course, `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-26-accessibility.md` P3/P4), from story 10.6 to story 10.6: story 10.6 is now the Accessibility pass (the former 10.6 became 10.7); this manual screen-reader pass belongs to it.
  decided: owner, 2026-12-23 (pre-Epic-8 triage, all recommended), T8: accept (a), (b), (c) and (e) as dev-only or low risk; (f) was fixed by Story 7.1; (d), the manual screen-reader pass, folds into the axe-core work of Story 10.6 (T4), which now owns the entry.
  re-owned: owner decision 2026-12-23 (pre-Epic-8 triage, all recommended), T8: from owner decision to story 10.6 (the manual screen-reader pass).
  re-owned: Story 10.6 (2026-12-27): the manual screen-reader pass over every screen and the debug panel (d) cannot be done by an agent (OD4). The PR carries the checklist, unticked, for the owner. The automatable parts of (d) are done: the status is a keyed region so a repeat is announced, and the debug locators are scoped.

- source_spec: `_bmad-output/implementation-artifacts/spec-3-2-targets-stall-detection-and-the-compare-command.md`
  summary: Review of PR 34, deferred by owner decision. (a) An exit run can pass with `stall-ratio` unmeasurable (fewer than two comparable stages). (b) No test pins the stage shape a future producer must emit.
  evidence: (a) Epic 4 should fail an exit run when the stall ratio could not be measured. (b) Epic 4 adds a run-level test that each required stage kind yields a numeric measurement. No code now.
  owner: unassigned

## Story 3.1 review fixes (PR 33)

- source_spec: `_bmad-output/implementation-artifacts/spec-3-1-harness-cli-over-the-real-core.md` (review item 14)
  summary: A zero-income early stop ignores pending boundaries.
  evidence: Revisit when producers (customers, rival events) land.
  resolved: Story 4.5 closed it as needing no change, because an event scales income and cannot lift it from zero (agent/fix/epic-4-decisions, 2026-12-21).
- source_spec: same (item 15)
  summary: The closing loop has no backstop if `core.step` stops advancing time.
  evidence: Add a guard when a handler can reschedule at the current time (Epic 4).
  resolved: Story 4.5 closed it; the harness closing loop throws after `MAX_PENDING_PASSES` (100) hops that do not clear pending time (`src/sim/driver.ts:17`) (agent/fix/epic-4-decisions, 2026-12-21).
- source_spec: same (item 16)
  summary: The active-profile wait floor `1/clicksPerSecond` can delay a purchase by up to one click interval.
  evidence: Documented in architecture 13.2; no code change.
  owner: unassigned
- source_spec: same (item 17)
  summary: Smaller gaps. The determinism check is weak until the bot draws from the RNG; the policy rebuilds the next-level cost instead of using `derive`; `meta.node` is the full version string; the `--max-sim-days` unknown-flag message; no `toMarkdown([])` test; `report.test.ts` hard-codes the column count 11.
  evidence: Low risk; pick up in Story 3.2.
  owner: unassigned

## Epic 3 code review

- source_spec: `_bmad-output/implementation-artifacts/spec-debug-grant-e2e-check.md`
  summary: `src/sim/run.ts:160` calls `core.apply(buy)` without the runtime's `finishPending` step (`finishPending` in `src/runtime/step-loop.ts`, called before `core.apply` in `dispatch` in `src/runtime/runtime.ts`), so once `state.pending > 0` the harness models a different clock than the runtime.
  evidence: Only boundaries (customers, events) can leave `state.pending > 0` and none exist until Epic 4. The Epic 4 story that introduces boundaries must add a criterion for it, next to the F8/F9 criteria in `_bmad-output/implementation-artifacts/epic-3-retro-2026-12-17.md` (PR #37).
  resolved: Story 4.5 closed it; the harness finishes carried `pending` time before every action (`src/sim/driver.ts:34`) (agent/fix/epic-4-decisions, 2026-12-21).

- source_spec: `_bmad-output/implementation-artifacts/spec-4-1-rival-income-and-market-share.md`
  summary: Story 7.1's save reader must default `region`, `location` and `arrivedAt` (0, 0, 0 or the loaded time) for saves that lack them.
  evidence: `serializeState` now writes the three fields; no loader or save version exists yet, so an older save would restore them as undefined and `core.rival.income` would throw.
  Also validate on load: range-check `region` and `location` against `config.regions` and check `arrivedAt` is finite (ASVS 2.2.1), or the first `core.rival.share` call throws.
  owner: story 7.1
  resolved: `payload.ts` range-checks `region` and `location` against `config.regions` and requires a finite `arrivedAt` (a negative one is kept, as a settle makes one). It defaults nothing: no save from before Story 7.1 exists, and defaults for a later new field are set by its migration (architecture 9.3), so a save without these fields is refused. (Story 7.1, 2026-12-22)

## Deferred from: code review of spec-4-1-rival-income-and-market-share (2026-12-18)

- source_spec: `_bmad-output/implementation-artifacts/spec-4-1-rival-income-and-market-share.md`
  summary: `locationAt` in `src/core/rival/rival.ts` throws for any region at or beyond `config.regions.length`, while architecture section 6.1 treats generated regions as pure functions of the index and the `base` comment cites 14^1000.
  evidence: Story 4.1 needs only the configured regions. The story that generates regions must extend `locationAt`, or its comment must say it throws by design.
  owner: phase 3
  re-owned: Phase 2 epics (2026-12-31, `bmad-create-epics-and-stories`): from phase 2 to phase 3. Phase 2's regions 2 and 3 are configured regions, which `locationAt` handles; generated regions arrive in Phase 3, whose region-generation story extends `locationAt` or documents the throw.
- source_spec: same
  summary: `tests/fixtures/reports/phase1.json` stores raw `share` doubles that depend on `Math.expm1` and `Math.pow`, so a Node upgrade through the `maintain` skill could break the golden without a behaviour change.
  evidence: The spec accepted this and the golden is pinned to the CI Node build. If an upgrade breaks it, round `share` in the sample or compare it with a tolerance in the golden check (a test change, not a target change).
  owner: unassigned
- source_spec: same
  summary: The spec cites `/tmp/4-1/red.txt` as red-run evidence (lines 5 and 84), and that file will not outlast the session.
  evidence: The PR body lists the failing test names instead; the spec lines can be reworded when the spec is next edited.
  owner: unassigned

## Deferred from: code review of spec-4-2-win-a-location-and-move-on (2026-12-18)

- source_spec: `_bmad-output/implementation-artifacts/spec-4-2-win-a-location-and-move-on.md`
  summary: `beforeMoveOn` is emitted on the state Move on returns, so a consumer draining the outbox sees the post-move state, not the won one an autosave "before Move on" would want to keep.
  evidence: Unverified, medium if real. Epic 7 can save the state it passed to `apply` when it sees the event; settle it in Story 7.x (autosave) or change the event to carry what it needs.
  owner: story 7.2
  resolved: The state Move on leaves is saved from `Runtime.onCheckpoint({ reason: 'beforeAction' })`, which fires on the state settled to now before `apply`, as a forced rotation; the `beforeMoveOn` event then saves the new location. Tests "saves the won state to backup 1 and current before Move on applies" and "does not save for a Move on the core refuses" in `src/app/autosave.test.ts`; architecture 9.2 "As built (Story 7.2)". (Story 7.2, 2026-12-22)
- source_spec: same
  summary: The win check runs with an empty entitlement set in `apply` and `step`, so a future entitlement that changes income could make the recorded win differ from the share the UI derives with the real set.
  evidence: No entitlement changes income today. When one does, pass the real context into `apply` and `step` (as `derive` already takes it) and add a test.
  owner: story 6.5
  note: the entitlements part is owned by Story 6.5, owner decision 2026-12-21.
  resolved: Story 6.5 threaded one context (`core.context()`, built from the `entitlements` supplier of `createCore`) through `apply`, `step`, the win check, Move on, rival events, `settleOffline`, the runtime snapshot and the harness; `context.test.ts` pins each path and that `apply` and `derive` agree on cost, and a scan fails on a new private empty context.
- source_spec: same
  summary: Move on does not clear `boundaries`, because none exist; Stories 4.5, 9.1 and 9.3 must drop their own boundary kinds at Move on, never the mini-game cooldown.
  evidence: Recorded in `src/core/state/moveon.ts` and architecture 6.1; each of those stories needs a Move on test for its kind.
  owner: story 9.3
  resolved: the customer kinds, by Story 9.1 (2026-12-25): Move on sets `customer: null` and drops `customerSpawn` and `customerLeave` (`UNSAVED_BOUNDARY_KINDS` in `src/core/state/moveon.ts`), keeping `minigameReadyAt`, `beforeYouGo` and `welcomeBack`; tested in `src/core/customers/customers.test.ts` ("Move on").
  note: Story 9.3 still adds its own Move on test that no mini-game state it holds is dropped and the cooldown is kept (the cooldown is a time, not a boundary kind).
  resolved: the mini-game kinds, by Story 9.3 (2026-12-25): the core holds no mini-game boundary kind and no session (a session is shell memory and is never saved), so Move on has nothing of 9.3's to drop; `src/core/customers/customers.test.ts` ("holds no mini-game session or boundary kind for Move on to drop", a key-name check) pins that, and "runs Move on with a cooldown set and keeps it" runs Move on with a non-zero `minigameReadyAt`, beside the existing test that Move on never touches it. A mini-game boundary kind added later needs its own Move on test.
- source_spec: same
  summary: `src/core/rival/win.test.ts` asserts that `boundaries` survive Move on, which will fail correctly once Stories 4.5, 9.1 and 9.3 clear their own kinds.
  evidence: Low. Those stories should change that test to use a stand-in kind that is kept, or update it with their own Move on tests; the trap is noted in `src/core/state/moveon.ts`.
  resolved: already done by the Story 4.5 change and verified here: the test keeps a stand-in kind (`later`) and drops the event kinds (agent/fix/epic-4-owner-answers, 2026-12-18)
- source_spec: same
  summary: `miniOf()` in `src/sim/scenario.test.ts` runs on shipped balance, so a later OD1 rival retune can turn `make unit` red without a code fault.
  evidence: Low. Pinning the rival values, as `run.test.ts` does with `gentle`, is an owner decision (the criterion may intend to track shipped values); see the PR comment.
  resolved: the owner confirmed on 2026-12-18 that the rival values are pinned (location target bounds still read from the shipped targets); `miniOf` already pins `RIVAL_REGION_BASE`, `RIVAL_LOCATION_STEP`, `RIVAL_LIMIT_RATIO` and `RIVAL_GROWTH`, verified here (agent/fix/epic-4-owner-answers, 2026-12-18)
- source_spec: same
  summary: If the Move on delay ends exactly at `endTime`, the bot presses Move on in the final iteration and the last sample and end-of-run report read the reset location.
  evidence: Low and unlikely: `activeHeld` delays Move on by `DOMINANCE_TIME_CAP`, but landing exactly on `endTime` is negligible. A guard of `state.time < endTime` on `pressMoveOn(true)` in `src/sim/run.ts` fixes it.
  resolved: `pressMoveOn(true)` in `src/sim/run.ts` now waits for `state.time < endAt()`, with a test that ends a run exactly at the delay (agent/fix/epic-4-owner-answers, 2026-12-18)

- source_spec: `_bmad-output/implementation-artifacts/spec-4-3-dominance.md`
  summary: Add the `activeHeld` profile to the CI harness arguments (`scripts/ci-sim-args.mjs`) and the golden, so the delay of `DOMINANCE_TIME_CAP` run is gated in CI.
  evidence: CI runs `idle,active,baseline`, all with Move on delay 0; the held run is covered by a unit test on the shipped config and a manual harness run only. Which profiles CI runs is the owner's call (the golden and testing.md quote the list).
  resolved: owner confirmed 2026-12-18. `CI_SIM.profiles` is `idle,active,baseline,activeHeld`; the golden, `docs/standards/testing.md`, the architecture CI line and the two tests that pin them changed with it (agent/fix/epic-4-owner-answers, 2026-12-18)

## Deferred from: code review of spec-4-3-dominance (2026-12-18)

- source_spec: `_bmad-output/implementation-artifacts/spec-4-3-dominance.md`
  summary: `conquer` and `moveon.ts` do not guard against a duplicate record for the same region and location, or an out-of-range region and location.
  evidence: Low. Nothing today can produce a duplicate: Move on leaves a location once, and the final location never Moves on. The story that appends the final location's record at the win (D17) should state which path owns that record.
  resolved: owner decision 2026-12-18 (Story 4.3 question 1): `conquered` stays an append-only list of departure facts, not keyed or unique; Story 4.4 appends the final location at the win (`win.ts` already skips a record that exists) and Epic 5 keeps its per-location fields in state of its own. The out-of-range region and location guard is not added (agent/fix/epic-4-owner-answers, 2026-12-18)

## Deferred from: Story 4.4 (2026-12-18)

- source_spec: `_bmad-output/implementation-artifacts/spec-4-4-region-1-progression-and-end-of-slice.md`
  summary: Story 7.1's save reader must default `endOfSlice` to false for a save that lacks it, and check that a save with `endOfSlice` has `win` set and a conquered record for the final location.
  evidence: `serializeState` now writes `endOfSlice`; no loader or save version exists. The win check leaves a state with `endOfSlice` and no `win` alone (no event, no record), so an inconsistent save is not repaired by play.
  owner: story 7.1
  resolved: `endOfSlice` is a required boolean, and a save with it set needs a `win`, the region's last location and a conquered record for the place (`payload.ts`; "run, place and win"). Nothing is defaulted, as for the entry above. (Story 7.1, 2026-12-22)
- source_spec: same
  summary: Build the `move-on-delay` measurement with Epic 5: pair an `active` run with an `activeHeld` run for the region time ratio and emit the `moveOn` stage with its `value`; then switch `--phase-exit` on in `scripts/ci-sim-args.mjs` once `dividend` and `moveOn` exist (CI workflow args are the owner's).
  evidence: The region stage now exists, but until dividends pay, waiting cannot finish a run sooner, so the ratio would pass for no reason. An exit run fails on `dividend` and `moveOn` today.
  owner: owner decision
  resolved: the measurement is closed by Story 5.2 (owner decision OD3). What remains is the second half, switching `--phase-exit` on in `scripts/ci-sim-args.mjs`, which the owner decided on 2026-12-21 (OD4(d)) to keep off until `milestone-1000-reachable` has a producer; owned by the owner decision (CI workflow args are the owner's; Story 10.8's criteria do not mention them).
- source_spec: same
  summary: The final location's conquered record is made at the win and not refreshed while the player keeps playing, so its dominance is the share score alone.
  evidence: Agent decision, owner to confirm (GDD win/loss assumption). If the owner wants the record to grow with time held, Epic 5 or the end-of-slice story must update it, and `activeHeld` could then measure it.
  resolved: owner confirmed for Phase 1 on 2026-12-18; Epic 5 decides whether the record is refreshed when dividends first read it (agent/fix/epic-4-owner-answers, 2026-12-18)
- source_spec: same
  summary: `activeHeld` and `longRun` still do not run in CI (`CI_SIM.profiles` is `idle,active,baseline`).
  evidence: Which profiles CI runs is the owner's call; the region run now costs about 0.3 s a profile and seed, so adding them is cheap.
  resolved: `activeHeld` runs in CI since this change; `longRun` has no targets of its own and stays out (agent/fix/epic-4-owner-answers, 2026-12-18)

## Deferred from: code review of spec-4-4-region-1-progression-and-end-of-slice (2026-12-18)

- source_spec: `_bmad-output/implementation-artifacts/spec-4-4-region-1-progression-and-end-of-slice.md`
  summary: A caller who passes `RunOptions.endTime` over 14 days with no `maxSimSeconds` is truncated by the default 14-day cap (`src/sim/run.ts:81`); the run reports unfinished. Default the cap to `max(14 days, endTime)` or add a test.
  evidence: Low. No caller does this today.
  resolved: the default cap is `max(14 days, endTime)` and an explicit `maxSimSeconds` still wins, with tests (agent/fix/epic-4-owner-answers, 2026-12-18)
- source_spec: same
  summary: `src/core/rival/win.ts:25-27` guards on the global `state.endOfSlice`, so a later region reached by an Ascend or in Phase 2 could never win a location. The Phase 2 story must key the guard on region and location, and decide whether `endOfSlice` clears when a later region is entered.
  evidence: Low. Unreachable in Phase 1 (only region 1 is reachable).
  resolved: owner confirmed on 2026-12-18 that nothing changes now; the Phase 2 or Ascend story keys the guard on region and location and decides whether `endOfSlice` clears (agent/fix/epic-4-owner-answers, 2026-12-18)
- source_spec: same
  summary: `isLast` in `src/core/rival/win.ts:13-16` treats an out-of-range region as "not last", while `buy` and Move on throw `StateError`; a corrupt state would silently never complete its region. Throw the same `StateError`, with a test, or accept it.
  evidence: Low. Only a corrupt state reaches it.
  resolved: `isLast` throws `StateError` for a region the config lacks, with a test that stubs the rival, because the real one throws first (agent/fix/epic-4-owner-answers, 2026-12-18)
- source_spec: same
  summary: `rivalName` (`src/core/config/schema.ts:117`) accepts whitespace-only and duplicate values. Add `v.trim()` before `minLength(1)` and a test.
  evidence: Low. The shipped config is checked by `rival-data.test.ts`.
  resolved: whitespace-only names fail validation (`v.trim()` before `minLength(1)`), with a test. Duplicate names are not checked: no document says a rival name must be unique (agent/fix/epic-4-owner-answers, 2026-12-18)
- source_spec: same
  summary: An exit run on a profile with no `stallRatio` target, such as `longRun`, never checks the stall ratio (`src/sim/targets.ts:204-211`). Once `dividend` and `moveOn` exist it would pass an exit run unmeasured; either require a stall target on every profile in an exit run or record that it is by design (owner to confirm).
  evidence: Low. `--phase-exit` is not enabled yet.
  resolved: owner confirmed 2026-12-18: require a stall ratio only on profiles that have a stall target; as built, no code change (agent/fix/epic-4-owner-answers, 2026-12-18)
- source_spec: same
  summary: Outbox consumers that switch on event type (`src/core/state/types.ts`) may ignore the new `regionComplete` event. Each consumer story (UI, achievements, audio) must handle or ignore it deliberately.
  evidence: Low. No consumer reacts to it yet.
  owner: unassigned

## Deferred from: Story 4.5 (2026-12-18)

- source_spec: `_bmad-output/implementation-artifacts/spec-4-5-rival-events.md`
  summary: Closed by Story 4.5 (owner decisions OD2 and OD3(c), 2026-12-18): the harness finishes carried `pending` time before every action; `core.step` throws when a whole `MAX_BOUNDARIES_PER_STEP` fires with the clock unmoved and the harness closing loop throws after 100 hops that do not advance it; the income-curve check reads income before event effects; `MAX_DEBUG_SKIP_SECONDS` is 1e6.
  evidence: These close the Story 1.5 reschedule entry, Story 3.1 review item 15, the Epic 2 retro note on `MAX_BOUNDARIES_PER_STEP`, the Epic 3 code review `finishPending` entry, the `track()` entries from Story 3.2 and PR 34 review item (a), and the `MAX_DEBUG_SKIP_SECONDS` note from Story 3.3. Story 3.1 item 14 (a zero-income early stop ignores pending boundaries) needs no change: an event scales income and cannot lift it from zero.
  resolved: closed by Story 4.5 (agent/fix/epic-4-decisions, 2026-12-21); the entry records the closure.
- source_spec: same
  summary: The harness closing loop and main waits hop in `HARNESS_MAX_JUMP` (5 s) steps whenever the game is open, so a run that can never end costs about 240,000 hops (3 s locally) for 14 days.
  evidence: Architecture 13.2 asks for the cap while events are possible, and nothing reacts to an event yet. Story 4.6 gives `active` a reason to hop; until then the closing loop could take one long hop, but "bounds the closing loop by decisions too" relies on the capped hop. Revisit if CI time matters.
  resolved: owner accepted the 5 s hop cap on 2026-12-18 (agent/fix/epic-4-owner-answers, 2026-12-18)
- source_spec: same
  summary: `clickValue` ignores the active event (only `incomePerSecond` is scaled), so Rain shower and the peas promotion do not cut click income.
  evidence: Agent reading, owner to confirm. If clicks should be cut too, `derive` builds `clickValue` from the event-scaled income; Story 4.6's counter goal can already read `incomeBeforeEvents`.
  resolved: owner confirmed as built on 2026-12-18; clicks are not cut by an event (agent/fix/epic-4-owner-answers, 2026-12-18)
- source_spec: same
  summary: Story 7.1's loader should expect saves with no event boundaries (`serializeState` filters `eventStart` and `eventEnd`) and rely on the next `step` to schedule a fresh gap once `attention` is on.
  evidence: Nothing loads saves yet.
  owner: story 7.1
  resolved: the reader drops `eventStart` and `eventEnd` boundaries if a text carries them, refuses any other kind no handler owns, and `save.test.ts` checks that the next `step` after a load with `attention` on schedules a fresh gap. (Story 7.1, 2026-12-22)
- source_spec: same
  summary: No outbox event marks the end of an event; `eventStart` carries the config `id`, but a UI or audio consumer learns of the end only by reading `state.activeEvent`.
  evidence: Story 4.6 raises `eventCountered`; add an end event there or with Epic 10's event banner if one is needed. Outbox order is not relied on (F11 stays open).
  owner: story 10.2
  resolved: Story 10.2, 2026-12-27: no new outbox event. The play controller reads `activeEvent` and `eventsCountered` from the state (like the customer controller) and announces the start, the counter and the end, including an end by Move on, which raises no event (`src/app/play-controller.ts`; `play-controller.test.ts` "a rival event").
- source_spec: same
  summary: The event types and the Tea Urn scaling use the empty entitlement set (`derive(state, CONTEXT)` in `core/rival/events.ts`).
  evidence: Matches `step`, `apply` and the runtime today; it moves with the entitlement threading item (F3) when an entitlement changes event duration or impact.
  owner: story 6.5
  resolved: Story 6.5 threaded one context (`core.context()`, built from the `entitlements` supplier of `createCore`) through `apply`, `step`, the win check, Move on, rival events, `settleOffline`, the runtime snapshot and the harness; `context.test.ts` pins each path and that `apply` and `derive` agree on cost, and a scan fails on a new private empty context.

## Deferred from: code review of spec-4-5-rival-events (2026-12-18)

- source_spec: `_bmad-output/implementation-artifacts/spec-4-5-rival-events.md`
  summary: `stats.events` in `src/sim/report.ts` is required but `REPORT_VERSION` stays at 2, so a stale v2 report file would throw a `TypeError` in `toMarkdown` and `compare` would not catch it.
  evidence: Low. Bump the version with the next golden regeneration, or make the read tolerant. No stale report file is stored outside the golden, which was regenerated.
  note: owner decision 2026-12-18 (Story 4.6 question 5): bump `REPORT_VERSION` at the next report-shape change, not now. This change adds no report field, so it stays 2 (agent/fix/epic-4-owner-answers, 2026-12-18)
  resolved: the report gained `stats.events.counterSeconds` and `REPORT_VERSION` is now 3 (agent/post-epic-4, 2026-12-21)

## Deferred from: code review of spec-4-6-counter-events-by-clicking (2026-12-18)

- source_spec: `_bmad-output/implementation-artifacts/spec-4-6-counter-events-by-clicking.md`
  summary: The core keeps no running total of events countered; `eventCountered` is raised in the outbox only, which is drained.
  evidence: Epic 5's counters, Epic 7's save payload (`counters`) and Epic 8's Not Today, Chippy and Fry Day Feeling achievements need a persisted count, so the story that first reads it adds a `GameState` field and its save entry.
  owner: story 7.1
  resolved: `GameState.eventsCountered` is raised when clicks end an event (`apply.ts`, `counterEvent`), saved in the payload, and tested in `src/core/rival/counter.test.ts`. Epic 8 reads it. (Story 7.1, 2026-12-22)
  note: re-owned from epic 5, owner decision 2026-12-21: Story 7.1 adds the persisted events-countered count with the save payload (`counters`).
- source_spec: same
  summary: `stats.events.countered` is required in `src/sim/report.ts` while `REPORT_VERSION` stays at 2, as for `started` (see the Story 4.5 entry above).
  evidence: Low. No stale report file exists outside the golden, which was regenerated; bump the version with the next report-shape change.
  note: owner decision 2026-12-18: bump `REPORT_VERSION` at the next report-shape change, not now (agent/fix/epic-4-owner-answers, 2026-12-18)
  resolved: bumped to 3 by the Epic 4 post-epic fixes, with `stats.events.counterSeconds` (2026-12-18).
- source_spec: same
  summary: The harness cannot say how quickly or how readily a player counters an event: the report holds a count, not clicks or seconds to counter.
  evidence: Every event an `active` run meets is countered on the seeds run, so the placeholder `counterFactor` values may make events toothless for a clicker. Owner to judge with the figures in the PR; a seconds-to-counter column is a harness addition for a later story.
  resolved: Epic 4 post-epic fixes (2026-12-18). The report holds `stats.events.counterSeconds` (version 3) and `counterFactor` is retuned to 170, 220 and 58 so `active` takes at least half of each event's duration to counter it (decision-log D28; owner to confirm).

## From the Epic 3 retrospective, F20 (recorded 2026-12-18)

- source_spec: `_bmad-output/implementation-artifacts/epic-3-retro-2026-12-17.md` (F20, action item 8)
  summary: Smaller Epic 3 points, deferred and not individually re-checked: output write failures exit 2, not 3 (`src/sim/cli.ts`); `compare` validates fewer fields than it reads (`src/sim/compare.ts`); the clock-resolution stop advances in one uncapped jump (`src/sim/run.ts`); `setLevel` up to 1e6 is not checked for finite derived income; a failed panel mount can stack a second strip on reload (`src/app/main.ts`, `src/debug/index.ts`); `compare` diffs few metrics; two `vite build` runs at a 120 s timeout sit in `make unit`.
  evidence: None reproduced; all are dev-only or need malformed inputs. The retro said to re-check them in the Epic 4 story that changes the run loop. Epic 4 changed the run loop (Stories 4.2 to 4.6), but nobody re-checked these points as the retro asked. One of them has moved: `src/sim/compare.ts` gained an `endShare` metric in commit bd1957e (Story 4.1), so "`compare` diffs few metrics" is partly out of date. The rest are unchecked.
  owner: unassigned

## Deferred from: code review of the Epic 4 post-epic fixes (2026-12-21)

- source_spec: `_bmad-output/implementation-artifacts/epic-4-retro-2026-12-18.md` (items 27, 30 and 31, branch `agent/post-epic-4`)
  summary: `eventLimit` in `src/sim/driver.ts` returns `Infinity` when no `eventStart` boundary exists or one is already due, so the "late by at most 0.25 s" bound for seconds to counter rests on `HARNESS_MAX_JUMP` being short; a longer jump could break it silently.
  evidence: Low. Not reproduced; the current jump keeps the bound. Cap the hop at `EVENT_SLICE_SECONDS` whenever an event is active, or assert the bound in a test, when the driver next changes.
  owner: unassigned
- source_spec: same
  summary: After a counter-click win in `advance` (`src/sim/driver.ts`), Move on is pressed between slices, so the rest of that hop runs in the new location with no purchase decision.
  evidence: Low. Small effect on pacing, not pinned by a test; the golden fixes today's behaviour.
  owner: unassigned
- source_spec: same
  summary: The version exemption in `src/sim/targets.test.ts` (~line 82) is per file, so any literal 3 in `report.ts` passes the guard.
  evidence: Low. Narrow it to the `REPORT_VERSION` line or derive it from the constant; it recurs at version 4.
  owner: unassigned
- source_spec: same
  summary: `EVENT_SLICE_SECONDS` (`src/sim/driver.ts:14`) is checked only against itself and the golden.
  evidence: Low. Add `expect(EVENT_SLICE_SECONDS).toBe(0.25)`.
  owner: unassigned
- source_spec: same
  summary: `Object.keys(counterTimes).sort()` in `src/sim/recorder.ts`: the key order is not pinned by a test.
  evidence: Cosmetic.
  owner: unassigned
- source_spec: same
  summary: `parseReports` in `src/sim/report.ts` does not validate `stats.events.counterSeconds`, and `compare` (`src/sim/compare.ts`) does not diff counter figures.
  evidence: Low. A malformed v3 file would throw in `toMarkdown`; a counter-time regression shows only through the golden test.
  owner: unassigned
- source_spec: same
  summary: `docs/standards/testing.md` holds run snapshots ("47 of 72", "14 to 16") that go stale at each retune.
  evidence: Low. Keep the rule in the standard and leave the figures in decision-log D28.
  owner: unassigned

## Deferred from: Epic 4 decisions fix (2026-12-21)

- source_spec: `_bmad-output/implementation-artifacts/epic-4-retro-2026-12-18.md` (action items 2 and 4)
  summary: Fish Friday rush costs the `active` player nothing measurable. Its rival boost only matters when a purchase that would cross `WIN_THRESHOLD` falls inside the 30 s event, so region 1 time is identical to three decimals for a multiplier of 1.5, 2.5, 5, 20 and 100 on seeds 1 to 5, in `active` and in `idle`.
  evidence: Measured in the Epic 4 decisions fix. Not redesigned there (owner, 2026-12-21). It also skews the cost of events by seed: a seed that draws more Fish Friday events costs less. Rethink the event (for example a direct share or income effect) before later balance work.
  owner: phase 3
  decided: owner, 2026-12-23 (pre-Epic-8 triage, all recommended), T9: accept for Phase 1: the owner kept the event unredesigned on 2026-12-21 and the D29 band is met by the two income events (GDD Events). Revisit at Phase 2 balance. Keeps the code.
  re-owned: owner decision 2026-12-23 (pre-Epic-8 triage, all recommended), T9: from owner decision to phase 2, revisited at Phase 2 balance.
  decided: owner, 2026-12-30 (PRD Phase 2 update, PR #126, open question 5; the agent's recommendation, taken at the owner's request): unchanged in Phase 2. D53 keeps the rival constants as shipped, and the events band is met by the two income events. Redesign the event in Phase 3's rival balance pass, with `RIVAL_DIMENSION_STEP` (D41).
  re-owned: owner, 2026-12-30 (PRD Phase 2 update, PR #126, open question 5; the agent's recommendation, taken at the owner's request), from phase 2 to phase 3.
- source_spec: `_bmad-output/implementation-artifacts/epic-4-retro-2026-12-18.md` (action item 2)
  summary: Record of the owner decision of 2026-12-21: events cost the `active` player 0.5 to 1.5% of region 1 time. `EVENT_INTERVAL` 120 with the multipliers unchanged meets the band (cost 0.90, 1.45, 0.82, 0.98, 0.87% for seeds 1 to 5, against 0.20 to 0.68% at 240) and every harness target, but it fails the earlier seconds-to-counter criterion test in `src/sim/run.test.ts`: mean seconds to counter fall to 13.19 (fish, needed 15.5), 17.28 (peas, needed 20.5) and 8.99 (rain, needed 10.5) over seeds 1 to 5. The criterion, the counterFactors, the interval and the band could not all hold, so the owner chose which gives.
  evidence: Raising or lowering `counterFactor` did not recover the criterion (nine settings tried at interval 120, no mean reached half the duration plus 0.5 s; seed 2's cost left the band for several), and intervals 140, 160, 180 and 200 gave seed costs outside the band. The mean is read over countered events only, so it is not monotonic in the factor. The owner retired the criterion and kept the interval 120 change.
  resolved: owner decision 2026-12-21 (decision-log D29): the cost band replaces the seconds-to-counter test, which is retired deliberately and not weakened; `EVENT_INTERVAL` is 120 with the multipliers and counter factors unchanged (agent/fix/epic-4-decisions, 2026-12-21).

## Routed from the Epic 4 retro, item 28 (2026-12-21)

- source_spec: `_bmad-output/implementation-artifacts/epic-4-retro-2026-12-18.md` (item 28, finding F14)
  summary: Story 7.1's loader must run the win check on load: a save written at or past a location's win threshold, or restored with a changed rival, should record the win (or not) as `step` would, not leave `won` stale.
  evidence: No loader exists yet. The win check runs in `apply` and `step` only (`src/core/state/apply.ts`, `step.ts`).
  owner: story 7.1
  resolved: `core.save.decode` ends with `normalizeLoaded` and then the win check (`createCore`, `finish`), so a save at or past a threshold, or restored with a dropped event, records its win as `step` would ("runs the win check" in `save.test.ts`). (Story 7.1, 2026-12-22)
- source_spec: `_bmad-output/implementation-artifacts/epic-4-retro-2026-12-18.md` (item 28)
  summary: Add a property test for `winCheck`: for random income, rival and cash sequences the recorded win never precedes the share reaching `WIN_THRESHOLD` and never un-sets once recorded.
  evidence: Unit tests pin examples only. Epic 5 changes win and departure handling, so the property test belongs with it.
  owner: story 5.4
  resolved: closed by Story 5.4 (OD4(a)): `src/core/rival/win-property.test.ts` plays random sequences of buys, dividend and Franchise buys, click batches, Move on and time with a random rival, Cash and Shares, and checks the three properties after every action; mutants that skip the win check after a Franchise purchase, lower the threshold, or un-set a win each fail it.

## Deferred from: Story 5.1 (2026-12-21)

- source_spec: `_bmad-output/implementation-artifacts/spec-5-1-conquered-locations-pay-dividends.md`
  summary: Pin the `dividendShare` sample formula with a unit test on a stubbed `derive`.
  evidence: Review (verification gap). Range, zero-before-conquest and held-versus-quick checks exist, but swapping the denominator would still pass. The PR adds `src/sim/recorder.test.ts` for the `yours`-event case, so the formula is pinned against the event; the stubbed-derive unit test is the part left.
  owner: story 5.2
  resolved: closed by Story 5.2: `recorder.test.ts` pins the formula on a stubbed `derive` (income before events as the denominator, 0 with no income).
- source_spec: same
  summary: The save loader must validate every `conquered` record's `startDividendPct` (a number from 0 to 1) and its place, and that region/location pairs are unique (two records for one place would pay twice), so a corrupt save fails at load rather than in `derive`.
  evidence: `derive` throws a `StateError` on a bad percentage as a backstop; a throw in the render path is the wrong place to find a corrupt save.
  owner: story 7.1
  resolved: every `conquered` record is range-checked (place in the config, shares 0 to 1, hold time not negative, dominance and `startDividendPct` 0 to 1), a duplicate place is refused, and a bonus above `SHARES_DOMINANCE_MAX` is clamped (`payload.ts`; "conquered records"). (Story 7.1, 2026-12-22)
- source_spec: same
  summary: The end dividend share of income after Story 5.1 is idle 0.057 and active 0.058 (activeHeld 0.133), below the GDD's 10 to 40% mid-game band.
  evidence: The `dividend-band` target is not measured yet, so no 5.1 target fails; Story 5.2 builds the target and the dividend upgrades. Recorded so 5.2 sees the starting point before it measures. Any retune is limited to the OD1 constants and is owner-to-confirm.
  owner: story 5.2
  resolved: closed by Story 5.2 with the OD1 retune of `DIVIDEND_UPGRADE_SECONDS` (120 to 3), `DIVIDEND_UPGRADE_GROWTH` (1.6 to 2) and `DIVIDEND_STEP` (0.01 to 0.02): the band over locations 2 and 3 is 0.103 to 0.108 (idle) and 0.101 to 0.105 (active, baseline) on seeds 1 to 5. The retune is owner-to-confirm (next entry).
- source_spec: `_bmad-output/implementation-artifacts/spec-5-1-conquered-locations-pay-dividends.md`
  summary: Story 5.1 reads `clickValue` and the counter goal from the location income, not the total (dividends excluded), and makes a stored dividend percentage outside 0 to 1 throw in `derive`.
  evidence: Owner-to-confirm assumptions (2) and (6) in the Story 5.1 spec; no deferred entry carried them.
  resolved: owner decision 2026-12-21 (agent/post-epic-5; the owner's answer to the owner-to-confirm questions in the PR #54 comment): both kept as built.

## Deferred from: Story 5.2 (2026-12-21)

- source_spec: `_bmad-output/implementation-artifacts/spec-5-2-dividend-upgrades.md`
  summary: Confirm or replace the OD1 retune: `DIVIDEND_UPGRADE_SECONDS` 120 to 3, `DIVIDEND_UPGRADE_GROWTH` 1.6 to 2, `DIVIDEND_STEP` 0.01 to 0.02 (CAP stays 0.15).
  evidence: At the GDD values the payback bot never bought an upgrade (payback 120 / 0.01 = 12,000 s), so the band was 0.034 to 0.040 on every profile. The retune puts it at 0.101 to 0.108 and moves region 1 from 10,341 s to 9,283 s (idle seed 1) and from 4,168 s to 3,855 s (active); `first-region-complete` stays inside its bounds. A player pays 3 s of income for +2 points, so upgrades are cheap in play; a dearer price needs a steeper growth or a smaller bot appetite. The band is narrow in the price: at 2 s the active region time drops to about 2,970 s, under the 3,240 s effective floor, because a 12th upgrade in the final location speeds it up; at 6 s the share falls to 0.088. An alternative with more margin, owner's call: `DIVIDEND_CAP` 0.10, `DIVIDEND_STEP` 0.03, `DIVIDEND_UPGRADE_GROWTH` 2.5, `DIVIDEND_UPGRADE_SECONDS` 5 gives 0.111 to 0.119 and region 3,842 s (active).
  owner: owner decision
  resolved: owner decision 2026-12-21 (agent/post-epic-5): the retune is confirmed as built (`DIVIDEND_UPGRADE_SECONDS` 3, `DIVIDEND_UPGRADE_GROWTH` 2, `DIVIDEND_STEP` 0.02, `DIVIDEND_CAP` 0.15). The GDD constants, the comments in `balance.ts` and `testing.md` now say so. The wider-margin alternative is not taken.
- source_spec: same
  summary: The save loader must validate `dividendLevels`: every key `region.location` names a place in the config, every value is a non-negative integer, and no level exists for a place with no conquered record.
  evidence: `derive` reads a level as a number for the price and percentage; a corrupt level (NaN, negative, huge) would give a NaN price or a percentage below its start. `derive` now throws for a level that is not a whole number from 0 up (any stored key, including the played place's and a key with no record), so the loader's job is the key set, the unknown places and an upper bound: a huge whole level such as 1e300 passes, overflows the price and gives a silent `insufficient`.
  owner: story 7.1
  resolved: `dividendLevels` keys must be places in the config that have a conquered record and levels whole numbers from 0; a level above `createDividends().topLevel` is clamped, not refused, so a retune that lowers the cap does not make `derive` throw on a level the player paid for ("dividend levels"). Owner-to-confirm: clamp rather than refuse. (Story 7.1, 2026-12-22)
  note: agent/post-epic-5: `derive` now also refuses a level above `ceil(DIVIDEND_CAP / DIVIDEND_STEP)` (0 for a zero step), so the upper bound named here is covered; the loader still owns the key set and the unknown places.
  note: agent/post-epic-5 review: the `derive` bound comes from the current `DIVIDEND_CAP` and `DIVIDEND_STEP`, so a save made under a different cap or step (for example the Story 5.2 retune, step 0.01 to 0.02) can hold a level above it and make `derive` throw. The loader must migrate or clamp such levels before `derive` runs.
- source_spec: same
  summary: A dividend purchase at the final location's record (made at the win, never refreshed, OD2) is refused as `notConquered`, since the record pays nothing to the location the player is in.
  evidence: Reading of OD2 and the epic's "unconquered location" rule; if the owner wants the upgrade bought in advance (it would pay nothing until a later region), the check in `apply.ts` changes.
  owner: owner decision
  resolved: owner decision 2026-12-21 (agent/post-epic-5): refused as `notConquered`, kept as built (OD2).
- source_spec: same
  summary: `activeHeld` is no longer checked by the income-curve target (finite and non-decreasing income) because its group `held` carries only `move-on-delay`, `stall-ratio` and `no-stall` (OD3).
  evidence: A non-finite income still stops any run as a harness fault (`findFault`), so only the non-decreasing check is not applied to held runs; `active`, whose run is the same but for the wait, is still checked. Within OD3 (activeHeld is judged only on move-on-delay and the stall rule).
  owner: owner decision
  resolved: owner decision 2026-12-21 (agent/post-epic-5; owner decision OD3): kept as built. `income-curve` is not re-added to `activeHeld`; it is judged on `move-on-delay` and the stall rule only.
- source_spec: `_bmad-output/implementation-artifacts/spec-3-2-targets-stall-detection-and-the-compare-command.md`
  summary: Epic 2 retro item 14: Bun and Second Griddle compounding (click value x2.68 at level 1000) is for the owner to judge.
  evidence: Split out of the closed Story 3.2 producers entry so it is not stranded in a resolved entry; income-curve passes.
  owner: owner decision
  decided: owner, 2026-12-23 (pre-Epic-8 triage, all recommended), T10: accept as designed (GDD `SIG_GRIDDLE_SHARE` 2; the income-curve target passes). Keeps the code.
- source_spec: `_bmad-output/implementation-artifacts/spec-5-2-dividend-upgrades.md`
  summary: Unpinned details from the Story 5.2 review: `CAP_EPSILON` in `derive`, and the `revision + 1` bump in the payback policy's raised-state fork (a mutant survives).
  evidence: No shipped value reaches the epsilon; the bump only stops a stale memo, and the policy's choices are the same without it on the shipped config.
  owner: unassigned
- source_spec: same
  summary: A dividend purchase emits the generic `buy` event, so audio and achievement consumers cannot tell it from an item buy.
  evidence: Raised by the Story 5.2 review; no consumer exists before Epics 8 and 9.
  owner: owner decision
  re-owned: owner decision 2026-12-23 (pre-Epic-8 triage Q6, all recommended): from epic 8 to owner decision, with the `buy` and `milestone` event entries. The story that consumes the payload adds it; Phase 5 audio has no epic yet.
  decided: owner, 2026-12-23 (pre-Epic-8 triage, all recommended), Q6: event payloads are not added now. Keeps the code.
- source_spec: same
  summary: The payback policy runs a full `derive` for each unmaxed dividend line on every decision.
  evidence: `make unit` takes about 53 s here (1,203 tests) after Story 5.2; the harness is no slower on CI. Re-measure if a run gets slow.
  owner: unassigned
- source_spec: same
  summary: The `HarnessFault` for a profile paired with an unknown profile has no test, and a partner run used only for pairing is not rerun for determinism.
  evidence: The profile table is static, so the guard cannot be reached from the CLI; the second gap is noted in a comment in `cli.ts`.
  owner: unassigned
  resolved: closed by agent/post-epic-5 (Epic 5 retro, owner-approved fix list 2026-12-21): the unknown-profile fault is tested in `cli.test.ts` (it adds a profile to the table for the test). The second gap, the partner run not being rerun for determinism, is the entry below; a partner that stopped before completing region 1 is now a harness fault.
- source_spec: `_bmad-output/implementation-artifacts/spec-5-2-dividend-upgrades.md`
  summary: `scenario.test.ts` filters `dividend-band` out of the mini-config's "passes every available target" reasons and pins the band as `fail` for the three-location run, whose dividend window is one location.
  evidence: Disclosed in the Story 5.2 PR as an owner-to-confirm item (spec triage, line 93); the shipped band is asserted in `stages.test.ts`, `run.test.ts` and the golden.
  resolved: owner decision 2026-12-21 (agent/post-epic-5; the owner's answer to the owner-to-confirm questions in the PR #55 comment): the mini-config band failure is tolerated, not a weakening.
- source_spec: `_bmad-output/implementation-artifacts/spec-epic-5-post-epic-fixes.md`
  summary: A partner run used only for pairing (for example `active` when only `activeHeld` is asked for) is not rerun for determinism.
  evidence: Split from the Story 5.2 entry on the unknown-profile fault; the first run of each listed profile and seed is rerun, and a partner not in the list is not. Noted in a comment in `cli.ts`.
  owner: unassigned
- source_spec: `_bmad-output/implementation-artifacts/spec-epic-5-post-epic-fixes.md`
  summary: `Big` addition is not exactly monotonic: adding a tiny positive amount to a figure near 1e-120 can round it down by one double-precision unit, so `sharesEarned` can fall by about 1e-15 relative in a step. Epic 8's Shares-earned counters and any "never decreases" rule must tolerate that.
  evidence: Found by the new currency invariants in `win-property.test.ts` (seed -620221180: 2.0205319994982105e-120 became 2.02053199949821e-120 after a step of 1e-135 s); the monotonic check allows a relative 1e-12 (the `sharesEarned >= shares` check is exact). Without that allowance the pinned example fails (shrinking to 1.92e-121), as checked in the post-epic review.
  owner: story 8.1
  resolved: closed by Story 8.1 (2026-12-23, `_bmad-output/implementation-artifacts/spec-8-1-achievement-framework-and-income-bonus.md`): the new counters (`cashEarned`, `highestIncome`) and `sharesEarned` are asserted never to decrease to a relative 1e-12 in `win-property.test.ts` and `src/core/achievements/achievements.test.ts`; an unlock is once and permanent, so a one-ulp dip cannot take one back.
- source_spec: `_bmad-output/implementation-artifacts/spec-epic-5-post-epic-fixes.md`
  summary: `win-property.test.ts` uses unseeded fast-check, so a rare counterexample can fail a `make unit` run and pass on rerun (it did once, before the Big rounding cause was found).
  evidence: Property tests' random seeds are not fixed; a comment in the test names it. For TEA test review: fix a seed per run, or print and pin the seed on failure.
  owner: unassigned (for TEA test review)

- source_spec: `_bmad-output/implementation-artifacts/spec-epic-5-post-epic-fixes.md`
  summary: `derive` checks every stored dividend level before every stored Shares record, so a state with two different corrupt records can throw the dividend `StateError` where it used to throw the earlier record's.
  evidence: Both are `StateError`; no test pins the order; the spec discloses it (F5). Interleave the checks per conquered record if the order ever matters.
  owner: unassigned
- source_spec: `_bmad-output/implementation-artifacts/spec-epic-5-post-epic-fixes.md`
  summary: Stored-value validation in `derive` (dividend level bound, Shares fields) depends on the current config, so a retune that lowers the cap or raises the step makes `derive` throw on saved levels. The Shares-rate finiteness check exists only in the harness (`findFault`); the shipped game has no schema equivalent.
  evidence: Latent: there is no persistence before Story 7.1. The loader clamps or migrates saved levels (see the Story 5.2 `dividendLevels` entry). A schema rule that the Shares rate stays finite at every region needs an owner.
  owner: unassigned
  note: re-owned from story 7.1 (Story 7.1, 2026-12-22): the loader half is done (a loaded dividend level above the current top level is clamped, `payload.ts`). What remains is a config schema rule that the Shares rate stays finite at every region, which is config validation, not the save format; the owner decides whether to add it.
- source_spec: `_bmad-output/implementation-artifacts/spec-epic-5-post-epic-fixes.md`
  summary: The Franchise cost-overflow message in `schema.ts` names `costGrowth` even when `baseCost` or `maxLevel` is the cause.
  evidence: Low; the path points at `costGrowth` and the detail says the cost overflows at the level limit.
  owner: unassigned

## Deferred from: Story 5.3 (2026-12-21)

- source_spec: `_bmad-output/implementation-artifacts/spec-5-3-shares-from-conquered-locations.md`
  summary: Confirm the two readings behind the Shares rate: `regionTier` is the 1-based region number (region 1 is tier 1), and the final location's record, made at its win, pays Shares though it pays no dividend (OD2).
  evidence: The epic leaves `regionTier` undefined and the GDD's Level Types table names region 1's tier as Cart; the GDD's End of content says the final record "pays dividends and Shares" while OD2 removes only the dividend. Phase 1 effect is nil (a run ends at the win; the harness is unchanged), so the owner can change `regionTier` only by re-balancing. If the final location should not pay Shares, `derive` skips its line as it does the dividend: held Shares in the golden would not change, but the last sample's `sharesPerSecond` in every golden report would (idle seed 1 from 0.0402 to 0.0302) and so would the Markdown end-rate column, so the golden is regenerated in that PR. The GDD (End of content) says the final record "pays dividends and Shares", which is the reading built.
  owner: owner decision
  resolved: owner decision 2026-12-21 (agent/post-epic-5): both readings kept as built. `regionTier` is the 1-based region number, and the final location's record pays Shares though it pays no dividend.
- source_spec: same
  summary: The save loader must validate `shares` and `sharesEarned` (decodable `Big`, finite, not negative, `sharesEarned` at least `shares`) and every record's `dominanceBonus` (finite, 0 up to `SHARES_DOMINANCE_MAX`).
  evidence: `derive` throws a `StateError` for a bonus that is not a finite number from 0 up as a backstop, but it has no upper bound; a hand-edited huge bonus pays a huge rate. Held Shares are not read by `derive`, so a corrupt figure would first show in the UI.
  owner: story 7.1
  resolved: `shares` and `sharesEarned` decode through `decodeBig` and must be finite and not negative; held Shares above earned Shares are refused, and the bonus is clamped as above (`payload.ts`; "Shares and the Franchise tree"). (Story 7.1, 2026-12-22)
- source_spec: same
  summary: Story 5.4 spends from `shares` only and must leave `sharesEarned` alone. Its Franchise purchase must also update the report Markdown's Shares section, whose "(they feed no income yet)" wording goes stale, and may extend `compare` (`src/sim/compare.ts`), which reads only end income and end share, so a Shares change between two reports is invisible.
  evidence: The two fields exist since Story 5.3 and nothing spends or reads them yet. Whether `compare` tracks Shares is not in 5.3's criteria (review question 2).
  owner: story 5.4
  resolved: closed by Story 5.4: `buyFranchise` spends `shares` only (tests pin `sharesEarned` unchanged); the report's Shares section no longer says they feed no income and shows held, earned, the end rate and the Franchise levels; `compare` shows end Shares held and earned and the levels bought (report version 6).
- source_spec: same
  summary: Epic 8's total-Shares-earned achievement family and the dimension currency (`sharesEarnedThisDimension`) must read `sharesEarned`, never `shares`.
  evidence: `shares` falls when 5.4 spends; `sharesEarned` is the monotonic total.
  owner: story 8.1
  resolved: closed by Story 8.1 (2026-12-23, `_bmad-output/implementation-artifacts/spec-8-1-achievement-framework-and-income-bonus.md`): the counter `sharesEarned` in `core/achievements` reads `state.sharesEarned`, and a test spends Shares and shows an unlock stays. Story 8.4's family and the Phase 2 dimension currency (`sharesEarnedThisDimension`) read the same field.
- source_spec: same
  summary: Epic 6's `settleOffline` is a closed-form path separate from `step`; it must credit Shares (and `sharesEarned`) from `Derived.sharesPerSecond` as it credits Cash, or offline play earns Cash and no Shares.
  evidence: Raised by the Story 5.3 review. Nothing in `core` stops it; the architecture (offline settle, step 2) already says Shares accrue from the conquered locations' yield.
  owner: story 6.1
  resolved: closed by Story 6.1: `settleOffline` credits `shares` and `sharesEarned` by `Derived.sharesPerSecond` x `offlineRate` x credited seconds, as it credits Cash (tests in `src/core/offline/settle.test.ts`).
- source_spec: same
  summary: A stored record's `region` that is not a whole number from 0 up, or a bonus huge enough to overflow the rate, is not refused by `derive`.
  evidence: Raised by the Story 5.3 review. Only the loader sees a corrupt save; covered by the loader entry above (add the region check, a finite-rate check, an upper bound of `SHARES_DOMINANCE_MAX` on the bonus, and a refusal of duplicate (region, location) records, which `derive` would pay twice, there).
  owner: story 7.1
  resolved: the place check (a region that is not a whole number or is out of range is refused), the duplicate refusal and the `SHARES_DOMINANCE_MAX` clamp cover this; the bonus cannot overflow the rate. (Story 7.1, 2026-12-22)

## Deferred from: Story 5.4 (2026-12-21)

- source_spec: `_bmad-output/implementation-artifacts/spec-5-4-franchise-tree.md`
  summary: Confirm the Franchise base-cost retune (OD1): Float in the Till 20 to 40 and Franchise Handbook 50 to 100 Shares, growths and the other two costs unchanged.
  evidence: At the GDD costs the idle bot bought Float before its second Move on and won location 3 on arrival (stall-ratio and dividend-band failed on every seed); at Handbook 50 or 60 the active bot bought it before region 1's last location and finished region 1 in 2,921 s (target min 3,240 with tolerance). Handbook 90 to 120 and Float 30 to 60 give the same, passing result; the active profile's Franchise purchases then land after its region ends, so `active` and `baseline` match their pre-Franchise numbers. Golden effect (seed 1): `idle` region 1 falls from 9,283 s to 6,214 s (-33%) with the last location at 0 s; `activeHeld` from 4,654 s to 4,220 s. Before and after numbers are in the PR.
  owner: owner decision
  resolved: owner decision 2026-12-21 (agent/post-epic-5): Float in the Till 40 and Franchise Handbook 100 Shares are confirmed. The GDD Franchise table, `src/data/franchise.ts` and `testing.md` now say so.
- source_spec: same
  summary: At the GDD's "1 minute of previous income per level", one level of Float in the Till lets a player win the next location on arrival (the idle bot's location 4 took 0 s after its Move on). The effect, the rival's step between locations, or Float's cost may need a design decision.
  evidence: The harness shows it for `idle` and `activeHeld` at Float 40 (location 1.3 and 1.4 share one win time); the golden effect is `idle` seed 1 region 1 from 9,283 s to 6,214 s (-33%) with the last location at 0 s, and `activeHeld` from 4,654 s to 4,220 s. The shipped targets still pass because the last stage is the shortest, but a Float bought earlier fails the stall rule, which is why the cost was raised.
  owner: owner decision
  re-owned: owner decision 2026-12-26 (accessibility correct-course, `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-26-accessibility.md` P3/P4), from story 10.8 to story 10.9: renumbered: the former Story 10.8 is now Story 10.9.
  re-owned: owner decision 2026-12-21 (agent/post-epic-5): the Float in the Till design stays open and is not changed in this PR. The owner will decide before Epic 9 whether to bound the gift or reshape it (Epic 5 retro, F9 and action item 4). Superseded by the `decided:` line below (Q7).
  decided: owner, 2026-12-23 (pre-Epic-8 triage, all recommended), Q7: keep the design as shipped (Float in the Till stays as built). Re-owned from epic 9 to story 10.8: revisit it in the Story 10.8 playthrough. The bot's valuation of Float is the separate `unassigned` entry below.
  re-owned by the Story 10.9 build to `owner decision`, for the owner (not an owner decision): folded into the owner's playthrough as checklist item C12 in `_bmad-output/implementation-artifacts/phase-1-exit-report.md`, with the measured effect at the shipped Float 40 (the `idle` bot ends region 1 with one Float level and one Handbook level and `activeHeld` with one Float level, and no stall-ratio, dividend-band or location-attainable target fails on seeds 1 to 5). The design decision (keep as built, Q7) stands; the revisit is the owner's (OD4). No constant moves in this story (OD2).
- source_spec: same
  summary: The bot never buys Sharper Tongs, so its harness effect (countering time saved) is untested end to end. Value Tongs by the countering time it saves.
  evidence: The policy's payback is cost in Shares over income gained per second, and Tongs adds none. Tongs is tested in core (strength, cost, limit). It concerns countering, so it belongs to the Epic 4 harness work.
  owner: owner decision
  decided: owner, 2026-12-23 (pre-Epic-8 triage, all recommended), T11: accept. Tongs is unit-tested in core and counter timing is judged by the event tests; no Epic 8 to 10 story needs it. Keeps the code.
- source_spec: same
  summary: The bot never buys Open Late, so its harness effect is untested end to end. Value Open Late by customer income when customers land.
  evidence: Open Late is consumed only in Epic 9; it is tested in core (factor, cost, limit).
  owner: unassigned
  note: re-owned from epic 9 (Story 9.2, 2026-12-25, OD12): not simple. Open Late (15 x 2.4^level Shares) is worth a shorter customer gap, so its payback needs an expected-reward model (a critic's boost is worth income x1 for 30 s, a Bulk order 60 s of income, each about every 180 s, and the gap is jittered), and the bot has 76 to 100 Shares by the end of region 1, which the Franchise Handbook already takes by payback. Adding the model would also move the golden report a second time. Core tests cover the interval factor (`src/core/customers/customers.test.ts`, "applies the Condiment Station signature and Open Late to the interval").
- source_spec: same
  summary: The save loader must validate `franchiseLevels` (an object of the four ids with whole levels from 0 to each `maxLevel`) and reject Shares spent beyond `sharesEarned`.
  evidence: `derive` throws a `StateError` for an unknown id or an out-of-range level as a backstop, but only the loader sees a corrupt save.
  owner: story 7.1
  resolved: `franchiseLevels` keys must be the four ids, levels whole numbers from 0 to each `maxLevel`, and held plus spent Shares may not exceed Shares earned (to 1e-9, because Big arithmetic rounds) (`payload.ts`). (Story 7.1, 2026-12-22)
- source_spec: same
  summary: Dimension prestige (Phase 2) wipes `franchiseLevels` with `shares`; Move on keeps them.
  evidence: GDD Prestige and Reset Mechanics; no prestige action exists in Phase 1.
  owner: story 12.2
  re-owned: Phase 2 epics (2026-12-31, `bmad-create-epics-and-stories`): from P2-E2 to Story 12.2, whose reset criterion wipes the Franchise tree with Shares at an Ascend.
- source_spec: same
  summary: Epic 8's Shares-earned counters must read `sharesEarned`, which a Franchise purchase leaves alone.
  evidence: `shares` falls when a purchase spends it; `sharesEarned` is the monotonic total.
  owner: story 8.1
  resolved: closed by Story 8.1 (2026-12-23, `_bmad-output/implementation-artifacts/spec-8-1-achievement-framework-and-income-bonus.md`): same reading as the entry above, pinned by the test `reads sharesEarned, so spending Shares on the Franchise never takes an unlock back`.
- source_spec: same
  summary: The `active` profile's event-cost test (0.5 to 1.5% of region 1 time, D29) is sensitive to when the bot's first Franchise purchase lands: at Handbook 76 or lower, runs with and without events buy at different moments and the cost reads -7%. A cost near that edge must re-run it. A bot that saves for the best-payback upgrade, instead of buying the cheapest affordable, would not have the edge.
  evidence: Sweep of Handbook 55 to 120 in the Story 5.4 build; the shipped 100 sits on a plateau from 90 up.
  owner: owner decision
  decided: owner, 2026-12-23 (pre-Epic-8 triage, all recommended), T12: accept. The shipped Handbook 100 sits on the plateau from 90 up; re-run the test on any retune. Keeps the code.
- source_spec: same
  summary: `run.test.ts` "records one dividend stage per region" now accepts the window closing at the final location's win instant (`<=` where it was `<`), because Float in the Till can win that location on arrival.
  evidence: The idle bot's Move on into location 4 and that location's win share one simulation time, so the dividend stage's end equals the win time. Owner to confirm that this is not a weakening.
  owner: owner decision
  resolved: owner decision 2026-12-21 (agent/post-epic-5): accepted as a tightening, not a weakening (equality only when the last location stage has duration 0).
- source_spec: same
  summary: `win-property.test.ts` (around line 593) asserts, for a win recorded in a time step, only `peakShare >= THRESHOLD`, a figure set by the code under test. The independent share check covers actions only.
  evidence: Raised by the Story 5.4 review.
  owner: unassigned
  note: re-owned from story 7.1 (Story 7.1, 2026-12-22): a gap in the Epic 4 win property test, with no link to the save format. A candidate for TEA test review.
- source_spec: same
  summary: Float in the Till derives with an empty entitlement set at Move on (`src/core/state/moveon.ts` around line 34), so an entitlement that raises income is not in the previous income.
  evidence: Raised by the Story 5.4 review; no entitlement affects income in Phase 1.
  owner: story 6.5
  resolved: Story 6.5 threaded one context (`core.context()`, built from the `entitlements` supplier of `createCore`) through `apply`, `step`, the win check, Move on, rival events, `settleOffline`, the runtime snapshot and the harness; `context.test.ts` pins each path and that `apply` and `derive` agree on cost, and a scan fails on a new private empty context.
- source_spec: same
  summary: The config schema accepts a Franchise `costGrowth` below 1 (a falling price), and `at('costGrowth')` in `schema.ts` (around line 291) is unused. Add a minimum of 1 or remove the path.
  evidence: Raised by the Story 5.4 review; retune validation is the owner's call.
  owner: owner decision
  resolved: closed by agent/post-epic-5 (Epic 5 retro, owner-approved fix list 2026-12-21): `costGrowth` has a minimum of 1 and a cost that overflows at the level limit is reported on the `costGrowth` path (`schema.ts`; tests in `config.test.ts`).
- source_spec: same
  summary: `compare` (`src/sim/compare.ts` around line 101) sums Franchise levels across ids, so swapping a Handbook level for a Float level shows +0. Per-id levels would catch it.
  evidence: Raised by the Story 5.4 review.
  owner: unassigned
  resolved: closed by agent/post-epic-5 (Epic 5 retro, owner-approved fix list 2026-12-21): `compare` adds a `Franchise level of <id>` row per upgrade beside the total (`compare.test.ts`).
- source_spec: same
  summary: Once the owner confirms the retune, update `docs/standards/testing.md` (around line 68, its pending-retune text is story-specific) and the GDD upgrade table (around line 291, still 20 and 50).
  evidence: Raised by the Story 5.4 review.
  owner: owner decision
  resolved: owner decision 2026-12-21 (agent/post-epic-5): the GDD upgrade table and `testing.md` now carry the confirmed 40 and 100 and the dividend constants.
- source_spec: same
  summary: The win-check test in `franchise.test.ts` (around line 308) sweeps the rival's size with `base *= 1.002` over up to about 2,300 `createCore` calls. Build the rival size directly.
  evidence: Raised by the Story 5.4 review; slow, not wrong.
  owner: unassigned
  resolved: closed by agent/post-epic-5 (Epic 5 retro, owner-approved fix list 2026-12-21): the test places the rival from one probe core, since its income is linear in `RIVAL_REGION_BASE`.

## Deferred from: Story 6.5 (2026-12-22)

- source_spec: `_bmad-output/implementation-artifacts/spec-6-5-night-shift-purchase.md`
  summary: `DIMENSION_SCOPE_KEYS` lists only `nightShift`. `franchiseLevels`, `shares` and the other state a dimension reset wipes stay top-level fields; the Phase 2 reset story must either move them under `dimensionScope` or wipe them beside it, and add the wipe test the epic leaves to Phase 2.
  evidence: Story 6.5 AC 3 asks only that Night Shift levels live in the registry; the existing Franchise entry above already names the wipe.
  owner: story 12.2
  re-owned: Phase 2 epics (2026-12-31, `bmad-create-epics-and-stories`): from P2-E2 to Story 12.2, which moves the state an Ascend wipes under `DIMENSION_SCOPE_KEYS` or wipes it beside it, with the wipe test and the registry test (AR25).
- source_spec: `_bmad-output/implementation-artifacts/spec-6-5-night-shift-purchase.md`
  summary: At the GDD price (2 hours of income at level 0) a Night Shift level repays in about 85,000 s (a figure measured at build, not pinned by a test) of the `baseline` pattern (one hour of play, 12 hours away), so the payback bot never buys one in region 1; it first picks one with every item near level 400. The pattern lengths are placeholders. Story 6.6's `mixed` and `longAbsence` carry real session and absence lengths; revisit the pattern and whether a Night Shift level should be bought in a Phase 1 run at all.
  evidence: Story 6.5 harness probe; a purchase in region 1 needed `NIGHT_SHIFT_BASE_HOURS` near 0.02 (a 100x cut), which OD4 does not call for because no target failed.
  owner: story 6.6
  resolved: partly, by Story 6.6 (the 85,000 s figure is now measured and pinned, but whether the pattern is right is not answered; it moves to the owner-decision entry below): `mixed` buys no level in region 1 either, at 150,000 s payback of its cycle against 98,526 s for the `baseline` pattern; both are pinned by test (`night-shift-policy.test.ts`) and independent of income. The session and away lengths of both patterns stay placeholders; see the owner-decision entry below.
- source_spec: `_bmad-output/implementation-artifacts/spec-6-5-night-shift-purchase.md`
  summary: `createCore` takes the shell's entitlement set through its `entitlements` supplier, but `src/app/main.ts` passes none (the web build owns no entitlements). When the first SKU exists the shell must pass a supplier that returns the same Set until an entitlement changes, because derive memoises on its identity.
  evidence: Story 6.5 threads the context; Phase 4 owns the adapters (architecture 5.2, 8).
  owner: owner decision (Phase 4 planning: no epic holds the entitlement adapters yet)
  decided: owner, 2026-12-23 (pre-Epic-8 triage, all recommended), T13: leave owner-owned until Phase 4 planning (architecture 5.2 and 8; no epic holds the adapters). Keeps the code.
- source_spec: `_bmad-output/implementation-artifacts/spec-6-5-night-shift-purchase.md`
  summary: No UI buys a Night Shift level and the debug panel has no control for it; the purchase is reachable through `apply({ type: 'buyNightShift' })` only. `derive(...).nightShift` carries the level, limit and Cash price for the screen.
  evidence: Epic 10 (UI shell) lists Night Shift on the location screen.
  owner: story 10.3
  resolved: Story 10.3, 2026-12-27: the Upgrades tab shows Night Shift (level, cost in Cash and in hours of income, as GDD D19 prices it; effect per level) with a Buy button that dispatches `buyNightShift` (`src/ui/UpgradesTab.tsx`, `src/app/play-controller.ts` `onBuyNightShift`). Tests: `src/ui/tab-panels.test.ts` "the Upgrades tab: Night Shift", `src/app/play-controller.test.ts` "buying a dividend upgrade, Night Shift and Franchise upgrades", `tests/e2e/tabs.spec.ts` "an upgrade spends Cash and says what it did, and a Night Shift level too".
  note: the Night Shift purchase is in Story 10.3's Upgrades tab criterion ("its upgrades with the cost in seconds of income, Night Shift, and a Before you go panel"), not in 10.2's, so the owner line is story 10.3. The "seconds of income" belongs to the dividend upgrades; Night Shift is priced in hours (FR27, GDD D19).
- source_spec: `_bmad-output/implementation-artifacts/spec-6-5-night-shift-purchase.md`
  summary: The Night Shift price follows income before events (the reading itself, level `k` as levels already bought, is kept: owner, 2026-12-22, all recommended), so a level is cheapest when income is low (just after a Move on or early in a location), and a player can buy the dearer levels cheaply then. The GDD says "hours of current income"; a price floor, or pricing from peak income, would change it.
  evidence: Raised by the Story 6.5 blind review; the harness cannot see it because its bot values a level by the same income.
  owner: owner decision
  decided: owner, 2026-12-23 (pre-Epic-8 triage, all recommended), T14: no floor. The GDD prices a level as "hours of current income" and the reading was kept on 2026-12-22. Keeps the code.
  reopened: owner, 2026-12-31 (OD7, "go with your recommended decisions"), by fix night-shift-best-income (PR #165, issue #143): Night Shift is priced on `max(income before events, highest income)`, the income dividends use (D58, D59). The line above is the history of T14 and is not rewritten; the price it describes no longer holds.
- source_spec: `_bmad-output/implementation-artifacts/spec-6-5-night-shift-purchase.md`
  summary: `runOne` and the recorder take `core.context()` once per run; the policy reads it per call. When an entitlement can change during a harness run the two must read the live context.
  evidence: Raised by the Story 6.5 reviews; no harness profile has an entitlement.
  owner: story 6.6
  resolved: closed by Story 6.6: the recorder and `runOne` read `core.context()` at each use; `src/sim/live-context.test.ts` flips the set mid-run and runs with a non-empty supplier.
- source_spec: `_bmad-output/implementation-artifacts/spec-6-5-night-shift-purchase.md`
  summary: A settle that called the context source once per derive instead of once per settle is not caught: the test supplier always returns the same Set. Give a test supplier that flips Sets between calls and assert one settle sees one Set. The harness also needs a behavioural test with a non-empty supplier.
  evidence: Raised by the Story 6.5 review (Verification Gap, mutation run).
  owner: story 6.6
  resolved: closed by Story 6.6: `settle.test.ts` flips the supplier per call and asserts one read and one Set across the settle's derive and share calls (a per-call mutant fails it).

## Deferred from: Story 6.6 (2026-12-22)

- source_spec: `_bmad-output/implementation-artifacts/spec-6-6-offline-harness-profiles.md`
  summary: Keeping the session and away lengths of `mixed` (20 min, 8 h, repeated), `longAbsence` (3 days away) and `baseline`'s Night Shift pattern (1 h, 12 h) as they are is answered (owner, 2026-12-22, all recommended); what remains is the balance question below, and the `longAbsence` departure time, which is answered (owner, 2026-12-22): it leaves at the first win (`atFirstWin`), so its placeholder session length no longer exists. At the shipped price none buys a Night Shift level in region 1 (payback 98,526 to 150,000 s of a cycle against under 40,000 s for an item); whether a level should be reachable in Phase 1 is a balance decision for the owner.
  evidence: Story 6.6 nightly run; the report-only profiles have no pass range (D22).
  note (not a closure; this entry stays open for the balance question): the `longAbsence` departure part is answered and built, the `fix/long-absence-departure` PR makes it leave at the first win, where share is about 0.95 and the absence costs about 0.03 (`src/sim/offline-profiles.test.ts`); the Night Shift balance question stays open.
  owner: story 11.2
  re-owned: Phase 2 epics (2026-12-31, `bmad-create-epics-and-stories`): from phase 2 to Story 11.2, which adds the report-only reading of when `baseline` and `mixed` first buy a Night Shift level, with no pass or fail.
  decided: owner, 2026-12-23 (pre-Epic-8 triage, all recommended), T15: no. A Night Shift level need not be reachable in region 1: the GDD calls it "expensive" and sets no region-1 reachability target. Revisit at Phase 2 balance. Keeps the code.
  re-owned: owner decision 2026-12-23 (pre-Epic-8 triage, all recommended), T15: from owner decision to phase 2, revisited at Phase 2 balance.
  decided: owner, 2026-12-30 (PRD Phase 2 update, PR #126, open question 5; the agent's recommendation, taken at the owner's request): no Night Shift reachability target in Phase 2 either. Phase 2 test design adds a report-only reading of when `baseline` and `mixed` first buy a level. Stays `phase 2`.
  resolved: Story 11.2 AC4 in `_bmad-output/implementation-artifacts/spec-11-2-phase-2-harness-run-and-the-regions-2-and-3-targets.md` specifies the first Night Shift purchase for Phase 2 `baseline` and `mixed` as a report-only reading.
- source_spec: `_bmad-output/implementation-artifacts/spec-6-6-offline-harness-profiles.md`
  summary: `mixed` finishes region 1 in about 2,100 s of play (against about 3,860 s for `active`) because one 8 hour absence credits far more than the play before it (the first, after 20 minutes of play, pays about 84 million Cash and the x2 about 54 million). No target judges it (D22); if the owner reads this as too generous (`longAbsence` shows it too: on return location 1.2 is won at the return instant with zero duration from the credited Cash and x2 alone, which is this generosity, not the departure rule), OFFLINE_RATE, OFFLINE_CAP_HOURS, BEFORE_YOU_GO_* and MINIGAME_REWARD_CAP are the levers.
  evidence: `npm run sim:nightly` seeds 1 to 5.
  owner: owner decision
  re-owned: owner decision 2026-12-26 (accessibility correct-course, `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-26-accessibility.md` P3/P4), from story 10.8 to story 10.9: renumbered: the former Story 10.8 is now Story 10.9.
  decided: owner, 2026-12-23 (pre-Epic-8 triage, all recommended), T16: accept for Phase 1 (report-only, D22). The owner judges it in the Story 10.8 playthrough; the levers are `OFFLINE_RATE`, `OFFLINE_CAP_HOURS`, `BEFORE_YOU_GO_*` and `MINIGAME_REWARD_CAP`. Keeps the code.
  re-owned: owner decision 2026-12-23 (pre-Epic-8 triage, all recommended), T16: from owner decision to story 10.8, judged in the playthrough.
  re-owned by the Story 10.9 build to `owner decision`, for the owner (not an owner decision): folded into the owner's playthrough as checklist item C17 in `_bmad-output/implementation-artifacts/phase-1-exit-report.md` (the agent cannot judge pacing, OD4), with the measured figures: `mixed` finishes region 1 in 2,400 s of game time on every seed against `active` 3,697 to 3,802 s (about 35 to 37% sooner), and `sim:nightly` passes its band. The judgement and the levers (`OFFLINE_RATE`, `OFFLINE_CAP_HOURS`, `BEFORE_YOU_GO_*`, `MINIGAME_REWARD_CAP`) stay the owner's; no constant moves in this story (OD2).
  decided: owner, 2026-12-30 (PRD Phase 2 update, PR #126), C17: "I think it is fine for now". Not too generous; no offline lever moves. Revisit if PRD M5 or the friends' playtest (P2-E6) says otherwise; the PRD's counter-metric C2 watches the offline share on `mixed`.
- source_spec: `_bmad-output/implementation-artifacts/spec-6-6-offline-harness-profiles.md`
  summary: `sim compare` knows nothing of the `offline` section, so it shows no change in share lost or time to region complete between two nightly reports.
  evidence: Story 6.6 scope: the report and the Markdown only.
  owner: unassigned
  resolved: agent/fix/harness-test-gaps, 2026-12-23 (sprint item 52b): `compare` (`src/sim/compare.ts`, `offlineFigures`) adds eight `offline ...` rows (absences, away seconds, share lost, Cash earned away, boost Cash, welcome bonus x2, region complete on the wall and the game clock) when either side has the section, and none otherwise; a missing or hollow section reads as n/a. Tests in `compare.test.ts`, mutation-checked.
- source_spec: `_bmad-output/implementation-artifacts/spec-6-6-offline-harness-profiles.md`
  summary: There is no scheduled workflow for `npm run sim:nightly`; the owner adds the nightly job proposed in the Story 6.6 PR (the other nightly items of test-design-qa.md, fast-check at 10x and the performance proxy, have no job either).
  evidence: Owner decision OD2; agents cannot edit `.github/workflows/`.
  owner: owner decision
  resolved: `.github/workflows/nightly.yaml` now runs `npm run sim:nightly` on a schedule (Epic 7 retro, Previous-retro follow-through; the workflow half of `epic-6-retro-item-52`). The fast-check at 10x and the performance proxy still have no job. (post-epic 7, 2026-12-22)
- source_spec: `_bmad-output/implementation-artifacts/spec-6-6-offline-harness-profiles.md`
  summary: `offline-benchmark.test.ts` counts Big operations, so a settle that looped per second over plain numbers would pass it; add a time bound on the month case. `nightShiftPattern` (`src/sim/profiles.ts`) prefers a profile's own `nightShift` to its repeating absence, and no test pins that precedence.
  evidence: Story 6.6 review, finding 18 (mutant M24 survived).
  owner: unassigned
  resolved: agent/fix/harness-test-gaps, 2026-12-23 (sprint item 46): `offline-benchmark.test.ts` bounds the 30 day settle at 2 ms best of nine runs (the closed form takes about 0.25 ms; a loop of at least `Math.sqrt` weight over the seconds adds about 5 ms and failed it five times in five; cheaper arithmetic passes it), and `night-shift-policy.test.ts` pins that an explicit `nightShift` wins over a repeating absence (the swapped-operand mutant survived 85 tests before it). A loop over the credited seconds, which the cap holds to 8 hours, stays invisible to any time bound; the call-count test (every `bigOps` function plus `derive`) is the deterministic guard for it and for cheaper loops.

## Deferred from: Epic 6 post-epic fixes (2026-12-22)

- source_spec: `_bmad-output/implementation-artifacts/spec-post-epic-6-fixes.md`
  summary: A waiting boost is spent by any wake-path absence longer than `BACKGROUND_MAX_GAP_SECONDS` (120 s, so 121 s for whole seconds), so the "a brief tab-hide keeps the boost" rule of `WELCOME_BACK_MIN_SECONDS` 60 bites only on the load path. Moving the threshold is a design decision, not applied here.
  evidence: Epic 6 retro F8 and retro action item 4 (sprint-status id 44), behaviour part; the F4 test part is done.
  owner: owner decision
  decided: owner, 2026-12-23 (pre-Epic-8 triage T17, "all recommended"): keep as built; it matches GDD line 317 (a brief absence below the welcome-back minimum does not use it) and the 60 s rule applies on load; the GDD, Before-you-go row, now names the 120 s wake threshold (agent/docs/pre-epic-8 PR).
- source_spec: `_bmad-output/implementation-artifacts/spec-post-epic-6-fixes.md`
  summary: The schema has no relation between `WELCOME_BACK_MIN_SECONDS` and `OFFLINE_CAP_HOURS`, so a config can cap every absence below the minimum and never offer a welcome-back (the new test builds such a config). Add a rule, or say it is allowed.
  evidence: Epic 6 retro F14 and retro action item 4 (sprint-status id 44), schema part; not part of the post-epic fix list.
  owner: unassigned
  resolved: agent/fix/offline-config-rules (2026-12-23, `spec-fix-offline-config-rules.md`): the schema now refuses a `WELCOME_BACK_MIN_SECONDS` that is not below `OFFLINE_CAP_HOURS * 3600` (owner decision Q8, 2026-12-23), so a config can no longer cap every absence below the minimum; `src/core/config/config.test.ts` pins equal refused and one second below accepted. Of the tests that built such a config, five now expect a `ConfigError` and three were moved to valid configs.
- source_spec: `_bmad-output/implementation-artifacts/spec-post-epic-6-fixes.md`
  summary: PR #60 answers recommended and not yet built (owner "all recommended", 2026-12-22): subtract monotonic seconds stepped since `highWater` last moved from the wall gap (finding 1); settle the monotonic gap as away when the wall gap is 0 and it exceeds `BACKGROUND_MAX_GAP_SECONDS`, after measuring `performance.now` through sleep on the target browsers (finding 2, Q1); adopt a far-future reading without credit in production (build item 2). The three clock-guard entries of Story 6.2 above (the load path's `highWater`, the permanent far-future bound, the set-back double count) stay open until a story builds them.
  evidence: Fix list "Not applied" item 8 (gds-game-architecture 8.3, before Story 7.2).
  decided: owner, 2026-12-22 (Epic 6 retro action item 8; architecture 8.3 "Decided", ADR-9): re-anchor both ways with no credit (wider than build item 2: a reading far behind re-anchors too), subtract the live-stepped seconds, measure before settling the sleep case, accept forward edits. Tracked by the Story 6.2 entries above.
  resolved: agent/fix/clock-guard (2026-12-22, `spec-fix-clock-guard.md`): build item 2 and finding 1. Finding 2 (the sleep case) stays open in its Story 6.2 entry, owned by the phase 1 exit check.
- source_spec: `_bmad-output/implementation-artifacts/spec-post-epic-6-fixes.md`
  summary: An absence that earns no Cash but earns Shares, or loses share, shows no welcome-back summary, because `settle` records one only when `cashEarned` is above 0. PR #61 Q3 recommended skipping the record when nothing was earned; a shares-only gain goes slightly beyond that. The Epic 10 welcome-back screen should decide whether such an absence is worth a summary.
  evidence: Post-epic 6 review finding 3 and question 2; `settle.ts` zero-cash rule.
  owner: epic 10
  earlier resolution, superseded by the next line for the Shares part: Story 10.5, 2026-12-27: kept as it is, as PR #61 Q3 recommended. A zero-Cash absence makes no record, so a shares-only absence shows no dialog; a claim would pay 0 and burn the cooldown (OD10). Owner to confirm. No code changed then.
  resolved (Shares part): agent/fix/shares-only-return (PR #164, 2027-01-01, `spec-fix-shares-only-return.md`, issue 152, owner decision OD6, D60): a qualifying absence that earns Shares and no Cash shows an informational notice; the no-record rule stands. The "loses share" part is recorded as its own open entry at the end of this file.
- source_spec: `_bmad-output/implementation-artifacts/spec-post-epic-6-fixes.md`
  summary: `derive` checks the boost fraction only when its memo misses, and a pre-6.4 save whose `beforeYouGo` is undefined (not null) reaches it as a `TypeError`, not a `StateError`. The loader must treat a missing `beforeYouGo` as no boost; add it to the Story 7.2 `normalizeLoaded` entry above.
  evidence: Post-epic 6 review finding 12; `derive.ts` fraction check.
  owner: story 7.2
  resolved: The Story 7.1 payload schema requires `beforeYouGo` to be `null` or a strict object and refuses a save that lacks it, so `undefined` never reaches `derive` from a load; `src/core/save/save.test.ts` (missing fields are refused). (Story 7.2, 2026-12-22)

## Deferred from: fix/long-absence-departure (2026-12-22)

- source_spec: `_bmad-output/implementation-artifacts/spec-fix-long-absence-departure.md`
  summary: If `endTime` or the 14 day cap is reached before the first win, a `longAbsence` run passes with no absence and no fault (`src/sim/run.ts`, near the cap check). Only nightly seeds 1 to 5 are guarded, by test; a changed economy or other seeds are not.
  evidence: Review of the fix PR, finding 10.
  owner: unassigned
- source_spec: `_bmad-output/implementation-artifacts/spec-fix-long-absence-departure.md`
  summary: Mutants of the `longAbsence` run (never departs, the records guard dropped, departure one second late, the hold kept after the absence) end in a vitest timeout in the shared full-run `beforeAll`, not an assertion failure. A bounded-run test now fails cleanly for "never departs"; the others stay as timeouts.
  evidence: Review of the fix PR, question 3.
  owner: unassigned

## Deferred from: fix/clock-guard (2026-12-22)

- source_spec: `_bmad-output/implementation-artifacts/spec-fix-clock-guard.md`
  summary: The runtime's live count since `highWater` last moved (`steppedSinceAnchorMs`) is not saved, so a clock set back, played on, saved and closed, then corrected before a reload is still credited twice: the load settles the whole wall gap, including the interval played live. Save the count beside `highWater` (and validate it as finite, 0 or more), or record the limitation as accepted.
  evidence: Clock-guard fix review (blind hunter); `createRuntime` starts the count at 0 and only `highWater` is handed to the save.
  owner: story 7.2
  resolved: The count is folded into the `highWater` a save stores (`Runtime.getSaveInput`), so a load settles only the gap that was not played live, with no new envelope field. Tests "adds the seconds played live while the wall clock read behind" and "a load from that save credits only the gap that was not played live" in `src/app/checkpoint.test.ts`. (Story 7.2, 2026-12-22)

## Deferred from: fix damaged-current-backup (2026-12-23)

- source_spec: `_bmad-output/implementation-artifacts/spec-fix-damaged-current-backup.md`
  summary: How long the kept text lasts, and what it may replace. It sits in backup 1 as a failed slot, which Story 7.2 reads as "no backup 1". In the session that kept it the interval counts from when it was kept, so it lasts at least `BACKUP_MIN_INTERVAL_MS`; after a reload the next save replaces it, and so does the first forced save (Move on, import) after the one that kept it. It also replaces a failed text already in backup 1 (a newer build's save, say) with no ranking of which is worth more. A dedicated key, or an export in diagnostics, would keep it for good.
  evidence: `issue` and `due` in `src/runtime/save-store.ts`; tests "is replaced by the next ordinary rotation a full interval later", "after a reload backup 1 reads as damaged" and "replaces another failed text in backup 1" in `src/app/damaged-current.test.ts` pin the limits.
  owner: owner decision
  decided: owner, 2026-12-23 (pre-Epic-8 triage, all recommended), T18: accept as built: a last-resort copy that lasts at least one interval, pinned by `src/app/damaged-current.test.ts`; no dedicated key for Phase 1. Keeps the code.
- source_spec: `_bmad-output/implementation-artifacts/spec-fix-damaged-current-backup.md`
  summary: The failed text and the new `current` are issued together, without waiting (a `pagehide` handler cannot wait). If only the backup 1 write is rejected (a quota error on one key) while `current` stores, the store keeps the text pending and the next save of any kind writes it again (`spec-fix-damaged-current-followup.md`); it is gone only if the page closes before that save. Awaiting the copy on non-urgent saves would close it and would hold a `pagehide` save back, so it is the owner's call.
  evidence: `send` in `src/runtime/save-store.ts` clears the pending text when a settled write stored `current`; `src/app/damaged-current.test.ts` covers a crash and rejected writes that include `current`, and "writes the text again on the next ordinary save when its backup 1 write was rejected and current was stored" covers one rejected write among accepted ones, urgent or not.
  owner: owner decision
  decided: owner, 2026-12-23 (pre-Epic-8 triage, all recommended), T19: keep as built. The pending text is rewritten on the next save, and awaiting the copy would hold a `pagehide` save back (`spec-fix-damaged-current-followup.md`). Keeps the code.
- source_spec: `_bmad-output/implementation-artifacts/spec-fix-damaged-current-backup.md`
  summary: A `current` that could not be read at all (a `storage` failure) has no text to copy, so a new game from the all-keys-failed screen still overwrites it. A backup 1 that cannot be read is not written over, so the failed text is not kept at all in that case (the rest of the rotation still runs). A backup 2 or 3 that cannot be read follows Story 7.2: it counts as empty and may be written over.
  evidence: `readAll` in `src/runtime/save-store.ts` returns no `raw` for a rejected read; `remember` therefore arms nothing, and `issue` skips backup 1 when `unreadable[1]`.
  owner: owner decision
  re-owned: Story 10.1 (2026-12-27): a `current` that cannot be read is a storage-layer fault (`readAll` in `src/runtime/save-store.ts` returns no text), not a shell concern. The failure screen now has Copy diagnostics, but the unreadable key has no text to keep. Recommended: keep as is (the stored key is still not deleted by a failed read); a fix means a save-store change and a decision on what 'new game' may overwrite.

## Deferred from: fix damaged-current-followup (2026-12-23)

- source_spec: `_bmad-output/implementation-artifacts/spec-fix-damaged-current-followup.md`
  summary: The message after a failed import write in `src/app/transfer.ts` says "Your own game was copied to backup 1 just before". When `current` had failed and a backup was restored (no autosave yet), backup 1 holds the failed text and the game's source is in backup 2.
  evidence: `commitToGame` failure message in `src/app/transfer.ts`; the same wording gap as `ImportSave.tsx` (fixed here), found while rewording it. No test pins the sentence.
  owner: unassigned

- source_spec: `_bmad-output/implementation-artifacts/spec-fix-damaged-current-followup.md`
  summary: A retry can write over a good backup 1 that was never shifted. Backups 1 to 3 all rejected, `current` stored, then an urgent save: the store's picture says backup 1 is empty and the text pending, so the text goes to backup 1 and the old good backup 1 is nowhere on disk. Same class as Story 7.2's urgent-save limit (an urgent save skips the re-read), and storage is already failing on every key. A fix would be to not retry the copy in an urgent save after a rejected backup 2 or 3 write.
  evidence: `send` and `issue` in `src/runtime/save-store.ts`; found by the review of PR #81 (finding 8, mutation probe). Documented in architecture 9.2.
  owner: unassigned

## Deferred from: runtime split (2026-12-23)

- source_spec: `_bmad-output/implementation-artifacts/spec-runtime-split.md`
  summary: `createRenderGuard` (`src/app/render-guard.ts`) and `createShowFailure` (`src/app/show-failure.ts`) have no unit tests; the guard's re-entrancy block, the `broken` latch and the plain-message fallback are covered only by e2e. Both are factories now, so a test can build them with fakes.
  evidence: Blind Hunter, build review of the runtime split; no file under `src/` or `tests/` imports either module.
  owner: story 10.1
  resolved: agent/fix/runtime-split (PR #82), 2026-12-23: `src/app/render-guard.test.ts` and `src/app/show-failure.test.ts` cover the re-entrancy block, the `broken` latch, the plain alert, `setRedraw`, the confirm step, the deferred `leave` and the `reportError` hand-off; each was mutation-checked.

## Deferred from: offline config rules fix (2026-12-23)

- source_spec: `_bmad-output/implementation-artifacts/spec-fix-offline-config-rules.md`
  summary: `src/app/runtime-split.test.ts` "arms one frame, not two, when the page is hidden then shown during a frame wake" fails intermittently (`platform.timers.pending()` is 1, expected 0, at line 229 `expect(platform.timers.pending()).toBe(0)`); the subscriber's hide-then-show leaves a timer armed on some runs. Root cause not found: the runtime and memory platform read no real clock or random source.
  evidence: Reproduced on `origin/main` itself (5a5e4e9, before this fix): 2 failures in 40 runs of the file with 8 parallel loops, and 5 in 40 on this branch; it also failed once in the local full `make unit` run and once in this PR's CI `test` job (run 51327448647) and passed in seven other full or isolated runs. It predates this PR (the test arrived with the runtime split, PR #82) and no file this PR touches is imported by it. For TEA test review; not a core bug until a cause is shown.
  owner: unassigned
  resolved: agent/fix/harness-test-gaps, 2026-12-23: a test bug, not a runtime fault. The test's subscriber hid and showed the page on every publish, and each hide and show dispatches `setAttention`, which publishes again, so the subscriber recursed (about 800 calls) until the stack overflowed, and the `RangeError` was swallowed by the store's listener catch. Whether the overflow landed between the hide (timer armed) or after the show (frame armed) depended on the stack depth reached, which varies with JIT state and load. The page cannot be both hidden and shown, so a timer left armed after a hide that was never followed by its show is correct runtime behaviour. Both toggling tests now toggle once and assert `reportError` was not called; 104 runs under 8-way load passed (2 in 40 failed before), and removing the `frameHandle === undefined` and `timerHandle === undefined` guards in `wake-up.ts` still fails them.
- source_spec: `_bmad-output/implementation-artifacts/spec-fix-offline-config-rules.md`
  summary: `settleOffline` (`src/core/offline/settle.ts`, the `spent` line) judges the boost against `lifted.offlineCapSeconds`, which under any valid config is now indistinguishable from the plain cap, because the base cap is above the minimum. The two deleted `before-you-go.test.ts` tests were the only ones that told the lifted cap from the plain one. Decide whether to simplify the line or keep a test that separates them (an equivalent-mutant note).
  evidence: Independent review of PR #83 (Edge Case Hunter / mutation pass), finding 10.
  owner: unassigned
- source_spec: `_bmad-output/implementation-artifacts/spec-fix-harness-test-gaps.md`
  summary: The 2 ms best-of-nine bound in `src/sim/offline-benchmark.test.ts` ("settles a 30 day absence in under 2 ms") may flake on a Windows or loaded runner. Measured 0.11-0.13 ms best of nine under ten busy processes (15 of 15 and 6 of 6 passes); Windows is unmeasured. The first Windows CI run is the check. The fallback is decided: drop the time bound and keep the call-count test alone, which counts every `bigOps` function plus `derive`. Never raise the bound above about 4 ms.
  evidence: Independent review of PR #84, finding 4; guidance in the test comment.
  owner: unassigned
- source_spec: `_bmad-output/implementation-artifacts/spec-fix-harness-test-gaps.md`
  summary: The store's listener catch (`src/runtime`, the subscriber loop) hands a subscriber's `RangeError` to `reportError` only, so a runaway subscriber that overflows the stack is silent in production unless `reportError` surfaces it. The flake in `runtime-split.test.ts` hid for months behind it.
  evidence: Independent review of PR #84, finding 12.
  owner: unassigned
- source_spec: `_bmad-output/implementation-artifacts/spec-fix-harness-test-gaps.md`
  summary: `sim compare` has no test on a real report: no test feeds `runOne`/`buildReport` output of `longAbsence` through `compareReports`, and no CLI test runs `sim compare` on two nightly files (exit 0, offline rows printed). The offline tests use hand-built `OfflineStats`.
  evidence: Independent review of PR #84, finding 14.
  owner: unassigned
- source_spec: `_bmad-output/implementation-artifacts/spec-fix-harness-test-gaps.md`
  summary: Item 46 replays one captured `longAbsence` absence through `createRuntime` and compares it with the driver's direct settle; a whole profile run through `createRuntime` (every absence, then the end state) is not done. `mixed` is not driven through the wake-up route either (owner accepted the narrower reading).
  evidence: Independent review of PR #84, question 3 and finding 16.
  owner: unassigned
- source_spec: `_bmad-output/implementation-artifacts/spec-fix-harness-test-gaps.md`
  summary: `sim compare` ignores the other stage times, the `moveOn` and dividend stage values, `counterSeconds` and `stats.formulas` in the report; only the totals and region-complete times of the `offline` section gain rows.
  evidence: Build report follow-ups and independent review of PR #84, finding 16.
  owner: unassigned

## Deferred from: spec-fix-save-e2e-tests (2026-12-23)

- source_spec: `_bmad-output/implementation-artifacts/spec-fix-save-e2e-tests.md`
  summary: The import e2e tests (`transfer.spec.ts` an import shows a preview, `saves.spec.ts` new-page and backup tests) still read `(await probe(page))!.time` with a plain evaluate straight after a poll that a pre-reload page can already satisfy, so a reload between the two can throw. The race test no longer does.
  evidence: Same race the poll hardening addresses, on a plain read; not seen failing in four e2e runs. Turning the read into a tolerant poll would close it.
  owner: unassigned



## Deferred from: pre-Epic-8 owner decisions (2026-12-23)

- source_spec: `_bmad-output/implementation-artifacts/spec-docs-pre-epic-8.md`
  summary: The payback bot values Float in the Till by `LOCATION_MAX_SECONDS` (`src/sim/policy.ts`); value it by a policy-local horizon instead, in an agent or fix PR.
  evidence: Owner decision Q7, 2026-12-23 (pre-Epic-8 triage, all recommended): the Float in the Till design is kept as shipped; only the bot's valuation changes, in a later PR, and the design is revisited in the Story 10.8 playthrough. Not part of the pre-Epic-8 docs PR.
  owner: unassigned

- source_spec: `_bmad-output/implementation-artifacts/spec-docs-pre-epic-8.md`
  summary: Add the soft test-time budget (`docs/standards/testing.md`, "Test-time budget") to the PR template and AGENTS.md checks, so a PR reports it.
  evidence: The budget is reported and not gated (owner decision 2026-12-23, Q11), but nothing asks a PR to report it. Review finding 9 of the pre-Epic-8 docs PR; the template wiring is the owner's to approve.
  owner: unassigned

## Owner decisions, pre-Epic-8 (2026-12-23)

- Done: Epic 6 retro item 47 (T20 and T21, owner, 2026-12-23, pre-Epic-8 triage, all recommended). (a) The x2 claim across Move on stays as built: the claim pays into the new location (GDD, Move on and in-flight state, D16). (b) The "never out-earn playing" ceiling means passive absence only (0.95 shipped, the x2 claim is a separate active reward); the schema message says so since PR #83 (`agent/fix/offline-config-rules`, owner decision Q8). (c) `mixed` pacing is the `mixed` entry above (T16), (d) the `longAbsence` Night Shift question is the entry above (T15), and (e) the Sausage Catch band scores were answered on 2026-12-22 and built.

## Deferred from: Story 8.1 (2026-12-23)

- source_spec: `_bmad-output/implementation-artifacts/spec-8-1-achievement-framework-and-income-bonus.md`
  summary: `customersServed` is a saved counter that nothing raises yet. Story 9.1 (or the story that serves a customer) must add one per customer served, in the same transaction as the serve, and test that an achievement on it unlocks.
  evidence: Epic 9 builds customers; Story 8.1's tests set the counter directly (the epics' Regular Custom criterion allows that).
  owner: story 9.2
  note: re-owned from story 9.1 (Story 9.1, 2026-12-25, OD12): 9.1 serves no customer (its customers pay nothing and are dismissed or expire), so no serve exists to count; Story 9.2's free reward is the first serve.
  resolved: Story 9.2, 2026-12-25: `serveCustomer` raises `customersServed` by one in the same state change as the reward and the customer's removal (`serve` in `src/core/customers/customers.ts`), and `src/sim/free-customers.test.ts` ("Regular Custom through real serves") starts at 22 served, serves three through the action on the shipped config and sees Regular Custom unlock on the 25th, in the same action. `src/core/customers/rewards.test.ts` pins one increment per serve.
- source_spec: `_bmad-output/implementation-artifacts/spec-8-1-achievement-framework-and-income-bonus.md`
  summary: `sim compare` (`src/sim/compare.ts`) shows no achievement row, so a change in unlocks between two reports is visible only in the Markdown and the JSON. Add an "achievements unlocked" row (tolerating a report without `stats.achievements`) when Story 8.2 makes the count non-zero.
  evidence: Story 8.1 added `stats.achievements` (report version 8) while the shipped list is empty, so a row would read 0 on both sides.
  owner: story 8.2
  resolved: Story 8.2, 2026-12-23: `sim compare` shows an "achievements unlocked" row (n/a for a report without `stats.achievements`). Test "shows the achievements unlocked and their change" in `src/sim/compare.test.ts`; the golden self-compare row count in `tests/make/ci-files.test.ts` is nine fixed metrics.
- source_spec: `_bmad-output/implementation-artifacts/spec-8-1-achievement-framework-and-income-bonus.md`
  summary: A v1 save has no history of Cash earned, so `migrations[1]` starts `cashEarned` at 0 and the Cash-total family counts from the upgrade. If the owner wants earlier play credited, the step could estimate it from the saved state (it cannot be exact).
  evidence: Owner-to-confirm reading in the Story 8.1 spec (Design Notes); no v1 save has been released to players.
  owner: owner decision
- source_spec: `_bmad-output/implementation-artifacts/spec-8-1-achievement-framework-and-income-bonus.md`
  summary: Locations conquered is read as `conquered.length`. A Phase 2 dimension reset that clears `conquered` would lower the counter, so the dimension-prestige story must keep a monotonic count (a payload field with its own schema bump) before it clears the list.
  evidence: Story 8.1 build review (Blind Hunter); no reset of `conquered` exists in Phase 1, and Move on only appends.
  owner: story 12.2
  re-owned: Phase 2 epics (2026-12-31, `bmad-create-epics-and-stories`): from P2-E2 to Story 12.2, which keeps a monotonic locations-conquered count (its own payload field and `SCHEMA_VERSION` decision) before the Ascend clears `conquered`.
- source_spec: `_bmad-output/implementation-artifacts/spec-8-1-achievement-framework-and-income-bonus.md`
  summary: `evaluate` filters the whole achievement list and event conditions scan the outbox on every action, boundary and step end. Generated families (Story 8.4) must keep one cursor per family (the next threshold), not one list entry per threshold, or the cost grows without bound.
  evidence: Story 8.1 build review (Blind Hunter); the shipped list is empty, so nothing measures it yet.
  owner: story 8.4
  resolved: Story 8.4, 2026-12-23: each family keeps one stored count (`familyCounts`) and `evaluate` compares the counter with that family's next threshold (cached per count), so the cost while nothing is crossed is one compare per family, and for a crossing the logarithm plus at most 64 events (`MAX_EVENTS_PER_FAMILY`). Tests: AC5 in `src/core/achievements/families.test.ts` (a counter of 1e3000000001 would need a billion steps from 0).

- source_spec: `_bmad-output/implementation-artifacts/spec-8-1-achievement-framework-and-income-bonus.md`
  summary: Event conditions are not retroactive: `met` reads only the unsaved outbox, so a saved win does not raise `regionComplete` for an achievement added later, and a config that gains an event-conditioned achievement never unlocks it for history that predates it. Story 8.2 prefers state-derived conditions where state exists (for example region complete from `endOfSlice` or the win state) so they hold on load, and records any event condition that cannot be.
  evidence: Story 8.1 independent review finding 6 and question 4; the GDD is silent on retroactive unlocks. Recorded in the spec Design Notes and architecture 6.7.
  owner: story 8.2
  resolved: Story 8.2, 2026-12-23: the hand-made list reads saved state (`itemLevel`, `grillMasterLevel`, `endOfSlice`, `locationsConquered`), so it unlocks on a load (tests in `src/core/achievements/conditions.test.ts` and `src/sim/hand-made-achievements.test.ts`). `absence` (Back in Business) reads the settle's `awaySeconds` and is not retroactive, because no absence is stored; recorded in architecture 6.7. No shipped achievement waits on an event.
- source_spec: `_bmad-output/implementation-artifacts/spec-8-1-achievement-framework-and-income-bonus.md`
  summary: `ConditionSchema` (`src/core/config/schema.ts`) accepts a threshold of 0 or a fraction on the integer counters (clicks, eventsCountered, customersServed, locationsConquered) and has no reachability check for `locationsConquered`. Make the threshold positive, an integer on those four counters, and add refusal rows to the AC1 table, when Story 8.2 fills the list.
  evidence: Story 8.1 independent review finding 8; no shipped achievement can trip it while the list is empty.
  owner: story 8.2
  resolved: Story 8.2, 2026-12-23: `ConditionSchema` refuses a threshold that is not positive, a fraction on a whole-number counter (now five, with `grillMasterLevel`), `locationsConquered` above the config's locations, an unknown item and an absence that is not positive; refusal rows in `src/core/achievements/conditions.test.ts`.
- source_spec: `_bmad-output/implementation-artifacts/spec-8-1-achievement-framework-and-income-bonus.md`
  summary: No committed save fixture holds a non-empty `achievements` list through the real decode (`v2.json` has none because the shipped list is empty). Add a synthetic fixture under `tests/fixtures/saves/synthetic/` or Story 8.2's own version fixture; never regenerate a released version.
  evidence: Story 8.1 independent review finding 15.
  owner: story 8.2
  resolved: Story 8.2, 2026-12-23: `tests/fixtures/saves/v2.json` now holds unlocked achievements (the recipe's run unlocks them with the shipped list), and `src/sim/save-fixtures.test.ts` decodes it, plays a minute and refuses an unlisted id through the real reader. v2 had not shipped, so it was regenerated rather than adding a synthetic file (owner-to-confirm in the PR).
- source_spec: `_bmad-output/implementation-artifacts/spec-8-1-achievement-framework-and-income-bonus.md`
  summary: `settleAchievements(withWin)` in `src/core/index.ts` uses one boolean for both the win check and `trackIncome`. Split the parameters or comment the coupling before a caller needs one without the other.
  evidence: Story 8.1 independent review finding 16.
  owner: unassigned
- source_spec: `_bmad-output/implementation-artifacts/spec-8-1-achievement-framework-and-income-bonus.md`
  summary: The click path in `src/core/state/apply.ts` computes `mul(clickValue, times.length)` twice (hoist a const), and no property asserts that the change in Cash equals the change in `cashEarned` on every non-spend action.
  evidence: Story 8.1 independent review finding 17.
  owner: unassigned
  note: re-owned from story 9.1 (Story 9.1, 2026-12-25, OD12): 9.1 added `dismissCustomer` to `apply.ts` but did not touch the click path or any Cash-paying action; Story 9.2 adds the first customer payout there, so it takes the Cash-versus-`cashEarned` property (and the hoist if it touches the click path).
  note: the property half is done by Story 9.2 (2026-12-25; the entry stays open for the hoist and the other actions): `src/core/customers/rewards.test.ts` ("moves Cash and Cash earned by the same amount") asserts the change in Cash equals the change in `cashEarned` for the serve and the click that follows it, over seeds and holdings. It covers those two actions, not every non-spend action.
  note: the hoist half is re-owned (Story 9.2, 2026-12-25): the story did edit `apply.ts` (the `serveCustomer` case) but left the click path untouched, so the double `mul(clickValue, times.length)` stays for the next story that edits it.
- source_spec: `_bmad-output/implementation-artifacts/spec-8-1-achievement-framework-and-income-bonus.md`
  summary: Generated achievement ids are validated on load by construction: the saved `achievements` list holds hand-made ids only, because Story 8.4 stores only the counters and the count of unlocked thresholds per family and recomputes generated names and thresholds on load (its AC). The reader's refusal of an id the config does not list (`payload.ts`) therefore stands. Story 8.4 must not write generated ids into `achievements`.
  evidence: Story 8.1 independent review question 3, settled from the Story 8.4 acceptance criteria. A note, no code now.
  owner: story 8.4
  resolved: Story 8.4, 2026-12-23: the save holds `familyCounts` and never a generated id in `achievements`; a test saves a state with counts, checks `achievements` is empty and that an `achievements` entry of the form `family:...` is refused (`src/core/save/families-save.test.ts`). The config also refuses a hand-made id in that form.

- source_spec: `_bmad-output/implementation-artifacts/spec-8-2-core-hand-made-achievements.md`
  summary: Story 8.2 retuned `ITEM_COST_GROWTH` from 1.07 to 1.0735 under owner decision OD3b. The GDD, the seed and architecture row 83 now carry 1.0735 with a retune note; the owner confirms or rejects the value on PR #89. Rejecting it needs a different retune, because `active` and `baseline` fall below the region-1 bound at 1.07.
  evidence: Story 8.2 retune; independent review question 4 and the orchestrator guidance.
  owner: owner decision
- source_spec: `_bmad-output/implementation-artifacts/spec-8-2-core-hand-made-achievements.md`
  summary: At 1.0735 an item at level 1000 costs about 26 times more than at 1.07, and no check covers level-1000 reachability (`milestone-1000-reachable` is not yet available), so Thousand Island and the Huge tier are unchecked. Active first-region-complete is 3,689 to 3,698 s against a nominal minimum of 3,600 s (2.4%), and Stories 8.3 and 8.4 add bonuses. Re-check first-region-complete and level-1000 reachability when 8.3 adds its achievements.
  evidence: Story 8.2 independent review finding 4.
  owner: owner decision
  re-owned: Story 8.3, 2026-12-23, from story 8.3 to owner decision. The first-region-complete margin was re-checked: `active` and `baseline` finish region 1 at 3,672 to 3,685 s on seeds 1 to 5 (3,688.6 to 3,697.9 s before), 2.0% to 2.4% over the 3,600 s nominal minimum (2.5% to 2.7% before), and every target passes; Story 8.4 adds bonuses and will move it again. Level-1000 reachability stays open: the harness cannot check it (`milestone-1000-reachable` is not yet available). Measured on `active` seed 1: after 86,400 s the Bun Tray is at level 250, Condiment Station 240, Second Griddle 230 and Tea Urn 220, so level 1000 (and Thousand Island, the Huge tier) is out of reach at 1.0735 and was at 1.07 (about 2.3e29 times the base cost). Whether level 1000 should be reachable in Phase 1 is a design call.
  decided: owner, 2026-12-30 (PRD Phase 2 update, PR #126, open question 6; the agent's recommendation, taken at the owner's request): level 1000 is not a Phase 2 target. `epics.md` Open Item 8's retune (`ITEM_COST_GROWTH` or the milestone values) comes before the first public release. Stays `owner decision` for when that is.
- source_spec: `_bmad-output/implementation-artifacts/spec-8-2-core-hand-made-achievements.md`
  summary: `src/sim/night-shift-policy.test.ts` (lateGame) and `src/sim/offline-profiles.test.ts` ("stops the run as a fault when a settle wins a location") hard-code the achievement ids their setups hold, so they break silently when a story adds achievements. Hold `config.achievements.map((a) => a.id)` instead.
  evidence: Story 8.2 independent review finding 11.
  owner: story 8.3
  resolved: Story 8.3, 2026-12-23: both setups hold `config.achievements.map((a) => a.id)`, so a story that adds achievements cannot break them silently (`src/sim/night-shift-policy.test.ts`, `src/sim/offline-profiles.test.ts`).
- source_spec: `_bmad-output/implementation-artifacts/spec-8-2-core-hand-made-achievements.md`
  summary: A load unlocks achievements the saved state already satisfies (a v1 fixture load raises four `achievementUnlocked` events at once). A toast UI must treat events from a load as retroactive and not burst one toast each; nothing says so yet. Story 8.5 builds no toast.
  evidence: Story 8.2 independent review finding 15; the decode test in `src/core/achievements/conditions.test.ts` now pins the events and the revision.
  owner: story 10.6
  re-owned: owner decision 2026-12-26 (accessibility correct-course, `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-26-accessibility.md` P3/P4), from epic 10 to story 10.6: accessibility item routed to its story.
  resolved: Story 10.6 (2026-12-27): the play controller announces only what unlocks after it was built, and several in one publish as one message (`src/app/play-controller.test.ts` "does not announce what the loaded game already holds", "says several unlocks from one publish as one message").
- source_spec: `_bmad-output/implementation-artifacts/spec-8-2-core-hand-made-achievements.md`
  summary: `unlockedCount` in `src/sim/compare.ts` compares counts only, so a swap of which achievements unlock goes unseen. Show added and removed ids, or accept the limit in a comment.
  evidence: Story 8.2 independent review finding 16.
  owner: unassigned
- source_spec: `_bmad-output/implementation-artifacts/spec-8-2-core-hand-made-achievements.md`
  summary: `docs/standards/testing.md` says the nightly `mixed` and `longAbsence` profiles unlock Back in Business, but no test pins it. Soften the wording or add a nightly assertion.
  evidence: Story 8.2 independent review finding 20.
  owner: epic 9
  resolved: Story 9.6 (2026-12-25): the wording was right (the 8 hour absence of `mixed` and the 72 hour one of `longAbsence` are both over the 4 hour threshold); pinned by "unlocks Back in Business" in `src/sim/offline-profiles.test.ts` for both profiles.
- source_spec: `_bmad-output/implementation-artifacts/spec-8-2-core-hand-made-achievements.md`
  summary: Idle first-location-win is 1,840 to 1,908 s on seeds 1 to 5, above the 1,800 s nominal maximum and inside the shipped TOLERANCE (72 s, 3.7% to the 1,980 s limit on seed 5). The mean was inside nominal at 1.07. Owner to accept; revisit in the Story 10.8 playthrough.
  evidence: Story 8.2 independent review finding 3 and question 3.
  owner: owner decision
- source_spec: `_bmad-output/implementation-artifacts/spec-8-2-core-hand-made-achievements.md`
  summary: Thousand Island covers the four items of region 1 only; the items of regions 2 and 3 (Onion Fryer to Pier Pavilion Hatch) have no level-1000 achievement. Decide whether later regions add them when they ship.
  evidence: The GDD says "each item's first level-1000 milestone" without a scope; epics.md 8.2 says four items; Phase 1 plays region 1.
  owner: story 11.6
  re-owned: Phase 2 epics (2026-12-31, `bmad-create-epics-and-stories`): from epic P2-E1 to Story 11.6, which adds Thousand Island for items 5 to 8 as decided.
  decided: owner, 2026-12-30 (PRD Phase 2 update, PR #126, open question 6; the agent's recommendation, taken at the owner's request): Thousand Island counts every item, items 5 to 8 included, as the GDD's "each item's first level-1000 milestone" reads. It costs nothing while level 1000 is out of reach.
  re-owned: owner, 2026-12-30 (PRD Phase 2 update, PR #126, open question 6; the agent's recommendation, taken at the owner's request), from owner decision to epic P2-E1, which adds items 5 to 8.
- source_spec: `_bmad-output/implementation-artifacts/spec-8-2-core-hand-made-achievements.md`
  summary: The per-PR harness reaches only three or four of the eleven achievements; Regular Custom, Not Today, Chippy, Back in Business (per-PR profiles have no absence) and Thousand Island are met by unit tests only. Epic 9 (customers) and a longer run profile would exercise more of them.
  evidence: Story 8.2 harness run: `idle` unlocks three, `active`, `baseline` and `activeHeld` four.
  owner: unassigned
  note: Story 9.5, 2026-12-25 (re-owned with a reason): the build had Regular Custom reached by `activeHeld` on all five seeds (26 to 29 customers served), but once `activeHeld` took the bigger rewards like `active` (OD15) it finishes region 1 sooner and serves 18 to 24, under the 25 Regular Custom needs, so no per-PR profile reaches it again (as before Story 9.5, seed 4 apart). Not Today, Chippy and Thousand Island stay with the unit tests, and Back in Business is reached by the nightly `mixed` and `longAbsence` profiles; every per-PR profile unlocks five achievements, family unlocks included. A longer run profile would reach Regular Custom; no story owns one.
- source_spec: `_bmad-output/implementation-artifacts/spec-8-3-hidden-joke-achievements.md`
  summary: With Mushy Pea Soup (and the 1% it adds) the `activeHeld` profile completes region 1 936 to 1,083 s sooner on every seed (4,600 to 4,648 s before, 3,565 to 3,694 s now), because the last location's win sits on a knife-edge. `move-on-delay` (held region time over the active time, minimum 0.9) moved from 1.24 to 1.26 down to 0.969 to 1.003 and still passes, but Story 8.4's families add bonuses and may push it under 0.9. Watch `move-on-delay` in 8.4 and retune within OD3b if it fails, preferring a change that moves the last location off the edge.
  evidence: Story 8.3 harness before and after (golden report diff).
  owner: story 8.4
  resolved: Story 8.4, 2026-12-23: with the families `move-on-delay` is 1.044 to 1.049 on seeds 1 to 5 (0.969 to 1.003 before, minimum 0.9) and the held region time is 3,535 to 3,552 s. The knife-edge is not gone: `activeHeld` seed 1 still moves into the last location with the win already met (peak share 0.9512 over the 0.95 threshold at t=3534.88), which now earns Cod Almighty (see the Story 8.4 entry on it). No retune.
- source_spec: `_bmad-output/implementation-artifacts/spec-8-3-hidden-joke-achievements.md`
  summary: Mushy Pea Soup unlocks when the promotion ends by itself, including in a tab hidden while it runs (a running event is not paused, D26) and for an `idle` player who never clicks, so a player who ignores events earns it. Recorded as the reading of "let a promotion run its full length". Owner to confirm.
  evidence: Story 8.3 reading; GDD hidden jokes.
  owner: owner decision
- source_spec: `_bmad-output/implementation-artifacts/spec-8-3-hidden-joke-achievements.md`
  summary: Readings the documents leave open, all taken as the simplest: Cod Almighty counts clicks per location run ("without ever clicking" in the GDD, "in that location" in the epic) so it can be earned in any location, and an `idle` player who never clicks earns it by playing; Wrong Sauce is per location run (Move on resets both levels), so it is offered again in each location until earned; an offline settle drops a running promotion without `eventExpired`, so a settle voids Mushy Pea Soup as a reload does. Owner to confirm each.
  evidence: Story 8.3 readings; independent of the harness numbers.
  owner: owner decision
- source_spec: `_bmad-output/implementation-artifacts/spec-8-3-hidden-joke-achievements.md`
  summary: `core.achievements.list(state)` returns the name of a hidden, locked achievement; the screen must show a blank, and name a locked hidden entry for assistive technology as the accessibility standard asks. Decide whether the list withholds the name itself.
  evidence: Story 8.3 build review (Blind Hunter).
  owner: story 10.3
  resolved: Story 10.3, 2026-12-27: the core list withholds the name (`HIDDEN_NAME`, `src/core/achievements/achievements.ts` `list`), so a locked hidden entry reads "Hidden achievement" and the real name comes with the unlock. The id is still returned (it is a key, and no screen prints it; owner to confirm). Tests: `src/core/achievements/hidden.test.ts` "withholds the name of a locked hidden achievement", `src/sim/hidden-achievements.test.ts`, `src/ui/tab-panels.test.ts` "the Achievements tab", `tests/e2e/tabs.spec.ts` "a locked hidden achievement is ...".
  re-owned: owner decision 2026-12-26 (accessibility correct-course, `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-26-accessibility.md` P3/P4), from epic 10 to story 10.3: accessibility item routed to its story.
- source_spec: `_bmad-output/implementation-artifacts/spec-8-3-hidden-joke-achievements.md`
  summary: The harness recorder counts `eventStart` and `eventCountered` but not `eventExpired`, so the report cannot say how many promotions ran out, which is what Mushy Pea Soup's reach depends on.
  evidence: Story 8.3 build review (Blind Hunter).
  owner: unassigned
- source_spec: `_bmad-output/implementation-artifacts/spec-8-3-hidden-joke-achievements.md`
  summary: The three-location mini-config in `src/sim/scenario.test.ts` carries no achievements (`achievements: []`), so it no longer tests the bonus path. With Mushy Pea Soup its `active` run fell from 3,257 s to 3,215 s, under the 3,240 s bound; with none it is 3,271 s, so the margin is about 0.9% even then. A setup change, not a target, tolerance or assertion change; the shipped bonus path is covered by `hidden-achievements.test.ts`, `hand-made-achievements.test.ts` and the golden report. Owner to confirm the isolation.
  evidence: Story 8.3 independent review finding 1; build owner-to-confirm 3.
  owner: owner decision
- source_spec: `_bmad-output/implementation-artifacts/spec-8-3-hidden-joke-achievements.md`
  summary: Pacing risk. `move-on-delay` is 0.969 to 1.003 against a minimum of 0.9, and on seeds 2, 4 and 5 the last location is won about 16 s after arrival (about 960 s before). The ratio's lower bound cannot see the waiting time lost, so a pass does not show the held player is still rewarded. Story 8.4 re-checks it (the entry above); the owner decides whether the pacing is acceptable.
  evidence: Story 8.3 independent review finding 13; golden report diff.
  owner: owner decision
- source_spec: `_bmad-output/implementation-artifacts/spec-8-3-hidden-joke-achievements.md`
  summary: No harness profile reaches Wrong Sauce (Grill Master level 100 with no Condiment Station in the location run), so the shipped table covers it by unit tests only. Decide whether a profile or a sim option should reach it.
  evidence: Story 8.3 independent review finding 14.
  owner: owner decision
- source_spec: `_bmad-output/implementation-artifacts/spec-8-3-hidden-joke-achievements.md`
  summary: Known limit: in `src/sim/driver.ts` the order is step, then `clickBatch`, so a win that falls inside a slice is evaluated before that slice's earlier clicks apply, and a batch-clicking player could earn Cod Almighty. UI clicks (one action each) are unaffected.
  evidence: Story 8.3 independent review finding 15 (`winWithoutClicks` in `src/core/achievements/achievements.ts`).
  owner: unassigned
- source_spec: `_bmad-output/implementation-artifacts/spec-8-3-hidden-joke-achievements.md`
  summary: The commit "docs: record Story 8.3 in the architecture, testing standard and deferred work" has a subject of 78 characters, over the 72 limit. Pushed history cannot be rewritten (force pushes are blocked), so it stays; a squash merge by the owner can set a shorter subject.
  evidence: Story 8.3 independent review finding 16.
  owner: owner decision
- source_spec: `_bmad-output/implementation-artifacts/spec-8-4-generated-achievement-families.md`
  summary: With the families `active` and `baseline` complete region 1 in 3,383 to 3,385 s (3,672 to 3,685 s before), below the nominal 3,600 s minimum of `first-region-complete` and above its tolerance bound of 3,240 s (margin 143 to 145 s, 4.4%). No target fails, so no retune was made (owner decisions OD3 and OD3b allow one only on a failure). Raising the bases of highest income per second and total clicks from 1e3 and 1000 to 1e5 puts `active` back at 3,645 to 3,663 s, `idle` at 6,748 to 6,852 s, and `move-on-delay` at 0.972 to 0.976 (all pass). Once v4 has shipped, any change to a family's base or step needs a migration that clamps `familyCounts` (architecture 9.3), so the owner should decide before release.
  evidence: Story 8.4 harness before and after, and the alternative run with `--set families.1.base=100000 --set families.2.base=100000` over seeds 1 to 5.
  owner: owner decision
  resolved: 2026-12-25, post-Epic-8 fix (branch `agent/post-epic-8`): the owner chose 1e5 (P0 #91 Q1) and, after both bases at 1e5 failed the owner's 0.5 to 1.5% band on the cost of events to `active` (seed 4, 0.399%), narrowed it on 2026-12-25 to "clicks only": `FAMILY_CONSTANTS` holds 1e5 for total clicks and 1e3 for highest income per second. `active` and `baseline` complete region 1 in 3,632 to 3,646 s, `idle` is unchanged (6,657 to 6,758 s), `move-on-delay` is 0.971 to 0.976, events cost `active` 0.74 to 1.14%, and every target passes. v4 was unreleased, so `SCHEMA_VERSION` stays 4 with no clamping migration.
- source_spec: `_bmad-output/implementation-artifacts/spec-8-4-generated-achievement-families.md`
  summary: The six non-Cash family constants are OD2 placeholders, the name pools (five placeholder names per family, lap number after the first lap) and the cap of 64 notices per family per evaluation are readings of the documents, not requirements. A load or a settle that crosses more than 64 thresholds of one family raises 64 `achievementUnlocked` events (at most 7 x 64 = 448 in one evaluation, with no total cap or summary event); honest play cannot reach the cap (Cash earned about 1e195 and total clicks about 1e67 would be needed), so only a crafted save does; the count and the bonus are exact. Architecture 6.7 and 9.1 state the cap. Epic 10's toast handling owns any retroactive notice.
  evidence: Story 8.4 build; the GDD names the Cash family only, and the architecture says names live in `data/`.
  owner: owner decision
- source_spec: `_bmad-output/implementation-artifacts/spec-8-4-generated-achievement-families.md`
  summary: The per-PR harness reaches only two of the seven families since the post-Epic-8 fix (Cash earned and highest income per second on every profile; total clicks, base 1e5, is not reached by the bot's 29,000 clicks); customers served (Epic 9), events countered (100 needed, `active` meets 9 to 14), locations conquered (5 needed, region 1 has 4) and Shares earned (1e3 needed, about 78 earned) are covered by unit tests only.
  evidence: Story 8.4 harness report, Achievements section.
  owner: unassigned
  note: Story 9.5, 2026-12-25 (re-owned with a reason): customers served is now real, but the family's first threshold is 50 (`FAMILY_CONSTANTS`) and the per-PR bots serve 17 to 24 customers a run, so it is still not reached; the other families need a longer run profile, not a customer change, so no later story owns them.
- source_spec: `_bmad-output/implementation-artifacts/spec-8-4-generated-achievement-families.md`
  summary: `familyCounts` is whole-game state like `conquered`: the Phase 2 dimension reset must keep it, or give it a monotonic copy with its own schema bump, before clearing the counters it reads.
  evidence: Story 8.4 design; same reading as the `conquered` entry from Story 8.1.
  owner: story 12.2
  re-owned: Phase 2 epics (2026-12-31, `bmad-create-epics-and-stories`): from P2-E2 to Story 12.2, which keeps `familyCounts` (or a monotonic copy with its own schema decision) across an Ascend.
- source_spec: `_bmad-output/implementation-artifacts/spec-8-4-generated-achievement-families.md`
  summary: `activeHeld` seed 1 moves into the last location of region 1 at t=3534.88 with the peak share 0.9512 already over `WIN_THRESHOLD` 0.95, so the win is stamped at arrival (`heldSince` equals `arrivedAt`) with 0 location clicks, and Cod Almighty unlocks (activeHeld now earns 6 hand-made unlocks, was 5). The Story 8.3 reading (zero counted clicks in the location run) is met literally; whether a win met on arrival is the GDD's "win a location without ever clicking" is for the owner. Recommended: keep. It is the same knife-edge as the Story 8.3 `move-on-delay` entry.
  update: 2026-12-25, post-Epic-8 fix: the post-fix golden still has `activeHeld` at 6 hand-made unlocks with Cod Almighty on every seed (the highest income base stays 1e3), so the case is unchanged; the reading stays for the owner.
  evidence: Story 8.4 independent review finding 4 and question 2; harness golden report (activeHeld seed 1).
  owner: owner decision
- source_spec: `_bmad-output/implementation-artifacts/spec-8-4-generated-achievement-families.md`
  summary: `thresholdOf` uses Big `pow`, which is inexact for some base and step pairs (base 5, step 2, n=37 gives 687194767359.9999, and a value exactly on the threshold at n=50 counts one short). The shipped constants are exact over the reachable range; a family with other constants could unlock a threshold a hair late or early. Fix: compute `base * step^n` by repeated exact multiplication or compare in log space with a correction, then drop the 'exactly on a threshold' carve-out in the plain-number sweep test in `families.test.ts`.
  evidence: Story 8.4 independent review finding 11 (the test side is patched).
  owner: unassigned
- source_spec: `_bmad-output/implementation-artifacts/spec-8-4-generated-achievement-families.md`
  summary: `crossedBy` at exponents of about 1e13 and above with a step near 1.01 can have an estimate off by more than a few thresholds, and the count read near n=9e15 may not be monotonic in the counter. Only a crafted save reaches it; the loops terminate and the load completes. Architecture 6.7 is reworded; the rest is a hardening choice (cap the correction loops, or refuse such counters in the reader).
  evidence: Story 8.4 independent review finding 13.
  owner: unassigned
- source_spec: `_bmad-output/implementation-artifacts/spec-8-4-generated-achievement-families.md`
  summary: `settleAchievements` in `src/core/index.ts` has no round cap, and the config schema does not cross-check a family `step` against `ACHIEVEMENT_BONUS`: a highest-income family with a step near 1.01 could cascade (each unlock lifts income past the next threshold) for many rounds. The shipped step of 1000 is safe. Fix: a round guard, or a schema check that the bonus of one unlock cannot reach the next threshold.
  evidence: Story 8.4 independent review finding 14.
  owner: unassigned
  resolved: 2026-12-24, post-Epic-8 fix (branch `agent/post-epic-8`): `settleAchievements` stops after `MAX_SETTLE_ROUNDS` (64) rounds, pinned by a 104-family cascade test in `families.test.ts`. The schema cross-check of `step` against `ACHIEVEMENT_BONUS` is not built: the cap bounds the cost and the next evaluation resumes the cascade.
- source_spec: `_bmad-output/implementation-artifacts/spec-8-4-generated-achievement-families.md`
  summary: `generatedName` numbers laps after the first (`X`, then `X 2`), so a pool holding both `X` and `X 2` can name two thresholds the same. Names are display only. Fix: a schema refinement on the pool, or a different lap numbering.
  evidence: Story 8.4 independent review finding 18.
  owner: unassigned

## Deferred from: Story 8.5 (2026-12-23)

- source_spec: `_bmad-output/implementation-artifacts/spec-8-5-bulk-buy-and-auto-counter-unlocks.md`
  summary: The shell has no buy button before Epic 10, so "the shell's buy path uses the stored buy amount once unlocked" is met by `buyAction` and `effectiveBuyAmount` (`src/app/buy-amount.ts`) and their tests, not by a screen. Epic 10's buy buttons must dispatch `buyAction(item, settings.get(), bulkBuyUnlocked(core, state))` and show the amount that will be bought.
  evidence: Story 8.5 build; the acceptance criterion about the shell's buy path is met by the helper only.
  owner: epic 10
  resolved: Story 10.2, 2026-12-27: the Buy buttons dispatch `buyAction(item, settings, bulkBuyUnlocked)` (`src/app/main.ts`, `createPlayController`) and show the amount and its core price (`src/ui/ItemList.tsx`, `Core.bulk`); tests in `src/ui/play.test.ts` ("buying") and `src/app/play-controller.test.ts`.
- source_spec: `_bmad-output/implementation-artifacts/spec-8-5-bulk-buy-and-auto-counter-unlocks.md`
  summary: The Buy amount control appears in Settings when bulk-buy unlocks, with no announcement and no focus change, so a screen-reader user is not told it is there (WCAG 4.1.3). The unlock itself should reach them through Epic 10's achievement pop-up (`achievementUnlocked`), which must say what was unlocked. Cover the Settings control with the screen-reader pass listed above (only the tree shape and Playwright role, keyboard and 320 px checks exist).
  evidence: Story 8.5 build, accessibility checklist.
  owner: story 10.6
  re-owned: owner decision 2026-12-26 (accessibility correct-course, `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-26-accessibility.md` P3/P4), from epic 10 to story 10.6: accessibility item routed to its story.
  resolved: Story 10.6 (2026-12-27): the achievement announcement says "Bulk-buy is unlocked: choose a Buy amount in the Settings tab." (`src/app/play-controller.test.ts` "says what bulk-buy is").
- source_spec: `_bmad-output/implementation-artifacts/spec-8-5-bulk-buy-and-auto-counter-unlocks.md`
  summary: `AUTO_COUNTER_RATE` is the placeholder 2 (equivalent clicks per second) and no target failed with the auto-counter on, so it was not retuned (owner decision OD3). At 2 against a clicking bot's 8 it counters 0 to 4 more events per `active` run and none for `idle`, so the unlock is weak against the shipped `counterFactor` values (58 to 220 times income). Whether it should be stronger, and whether a player who never clicks should be able to counter events, is an owner decision for playtest.
  evidence: Story 8.5 harness runs with `--auto-counter` (testing.md, "Story 8.5").
  owner: owner decision
  note: owner, 2026-12-30 (PRD Phase 2 update, PR #126, open question 8; the agent's recommendation, taken at the owner's request): stays as shipped for the Phase 2 friends' playtest (P2-E6), whose feedback informs this decision. Stays `owner decision`.
- source_spec: `_bmad-output/implementation-artifacts/spec-8-5-bulk-buy-and-auto-counter-unlocks.md`
  summary: With the sim option on, `active` and `baseline` complete region 1 in 3,253 to 3,266 s, 13 s above the 3,240 s lower bound, because the unlock also carries its achievement's 1% bonus (seeds 1 to 5). No target fails, but a later retune of anything that speeds region 1 can push a run with the option on below the bound; the nightly and per-PR runs do not use the option, so only `src/sim/auto-counter.test.ts` would notice.
  evidence: Story 8.5 harness runs with `--auto-counter`.
  owner: unassigned
- source_spec: `_bmad-output/implementation-artifacts/spec-8-5-bulk-buy-and-auto-counter-unlocks.md`
  summary: The redraw that shows the Buy amount control the moment bulk-buy unlocks (`runtime.subscribe` in `mount`, `src/app/main.ts`) has no test: deleting it leaves every test green, because the unit and e2e tests start from a game that already holds the unlock. Test it with the Epic 10 screens, or extract the watcher and test it with a fake runtime.
  evidence: Story 8.5 build review, Verification Gap and Blind Hunter (finding 11 of the triage log).
  owner: story 10.6
  re-owned: owner decision 2026-12-26 (accessibility correct-course, `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-26-accessibility.md` P3/P4), from epic 10 to story 10.6: accessibility item routed to its story.
  resolved: Story 10.6 (2026-12-27): extracted as `watchBulkBuy` (`src/app/bulk-buy-watcher.ts`) and tested with a fake store (`src/app/bulk-buy-watcher.test.ts`).
- source_spec: `_bmad-output/implementation-artifacts/spec-8-5-bulk-buy-and-auto-counter-unlocks.md`
  summary: `createBulk` (`src/core/state/bulk.ts`) computes `fromNumber(g - 1)`, which cancels for an `ITEM_COST_GROWTH` near 1, and the schema (`schema.ts`) only requires it to be positive, so a growth like 1.0000001 could make `max` under-buy. Exact at the shipped 1.0735. Recommended: a schema constraint (for example `ITEM_COST_GROWTH >= 1.01`) when the retune rules are next revisited; no code now.
  evidence: Story 8.5 independent review finding 17 (question 3).
  owner: owner decision
- source_spec: `_bmad-output/implementation-artifacts/spec-8-5-bulk-buy-and-auto-counter-unlocks.md`
  summary: A location with nothing owned has a goal of 0, so the auto-counter (and a click) counters a running event at once, ahead of the zero-rate guard in `dueAt`. Pinned by a test as built; recommended to accept (the auto-counter is a click-equivalent counter). Changing it means moving the rate check ahead of the goal check in `src/core/state/auto-counter.ts`.
  evidence: Story 8.5 independent review finding 18 (question 2).
  owner: owner decision
- source_spec: `_bmad-output/implementation-artifacts/spec-8-5-bulk-buy-and-auto-counter-unlocks.md`
  summary: Text spacing (WCAG 1.4.12) for the Buy amount control has no automated test; the PR checklist records it as manual-pending. Cover it with the Epic 10 accessibility pass.
  evidence: Story 8.5 independent review finding 21.
  owner: story 10.6
  re-owned: owner decision 2026-12-26 (accessibility correct-course, `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-26-accessibility.md` P3/P4), from epic 10 to story 10.6: accessibility item routed to its story.
  resolved: Story 10.6 (2026-12-27): the Settings tab is measured with the Buy amount control shown, at 320 px, with the 1.4.12 overrides and at 200% text (`tests/e2e/reflow.spec.ts`).
- source_spec: `_bmad-output/implementation-artifacts/spec-8-5-bulk-buy-and-auto-counter-unlocks.md`
  summary: `src/sim/recorder.ts` (`milestones++`) counts milestone events, which a purchase bounds at `MAX_MILESTONE_EVENTS` (1000), so a bulk-buying bot would undercount the levels' milestones. No bot buys in bulk today. Count from the level arithmetic if one is added.
  evidence: Story 8.5 independent review finding 23.
  owner: unassigned

## Deferred from: post-Epic-8 fix (2026-12-25)

- source_spec: `_bmad-output/implementation-artifacts/spec-8-4-generated-achievement-families.md`
  summary: With `--auto-counter` (the unlock's 1% bonus from the start) `active` and `baseline` complete region 1 in 3,385 to 3,400 s against 3,632 to 3,646 s without it: a 1% bonus moves the region by about 250 s, so the last location sits near the win line (the Story 8.3 `move-on-delay` knife-edge). The margin to the 3,240 s tolerance bound is 145 s (4.5%; it was 13 s before the post-Epic-8 fix, 3,253 s, and 143 to 145 s for the runs without the option as built), and every target passes with the option (`src/sim/auto-counter.test.ts`). Whether a 1% bonus should be able to move the region this much is for the owner; the harness cannot tell a real player's response.
  evidence: Post-Epic-8 fix: `npm run sim -- --phase 1 --profile active,baseline --seeds 1-5 --auto-counter`, and the same with `--set balance.AUTO_COUNTER_RATE=0` (3,387 to 3,390 s).
  owner: owner decision
- source_spec: `_bmad-output/implementation-artifacts/spec-post-epic-8-fixes.md`
  summary: Rival events cost the `active` bot 0.74 to 1.14% of region 1 time across seeds 1 to 5 (`src/sim/run.test.ts`, the owner's 0.5 to 1.5% band of 2026-12-21). The margin to the 0.5% floor is 0.24 points, so a change to a family base, an item cost or a rival placeholder can break the band (with both family bases at 1e5, seed 4 gave 0.399%). Accepting it keeps the code; a wider margin would need a retune of the family bases or the rival placeholders.
  evidence: Post-Epic-8 fix harness run, seeds 1 to 5; independent review finding 14.
  owner: owner decision
- source_spec: `_bmad-output/implementation-artifacts/spec-post-epic-8-fixes.md`
  summary: `settleAchievements` in `src/core/index.ts` stops after `MAX_SETTLE_ROUNDS` (64) rounds. If the last round unlocks and the win check then stamps a win, the loop ends without a further evaluate, so an achievement waiting on that win (Cod Almighty's win without clicks) is evaluated at the next boundary or action, and a click landing first could miss it. Unreachable with the shipped config (honest play needs a handful of rounds). Fix if wanted: one more evaluate after the loop, which changes behaviour and needs its own test.
  evidence: Post-Epic-8 independent review finding 4.
  owner: unassigned
- source_spec: `_bmad-output/implementation-artifacts/spec-post-epic-8-fixes.md`
  summary: `tests/fixtures/saves/v4.json` holds no nonzero total-clicks count that crosses nothing (56,000 clicks, below the 1e5 base), so no fixture-based test shows a total-clicks family count read from a save. Add a hand-built v4 case with a count of 100,000 or more, which needs no new fixture version.
  evidence: Post-Epic-8 independent review finding 10.
  owner: unassigned

## Deferred from: Story 9.1 (2026-12-25)

- source_spec: `_bmad-output/implementation-artifacts/spec-9-1-customers-visit-and-are-announced.md`
  summary: When a customer expires on its own while its button holds keyboard focus, focus falls to the page (WCAG 2.4.3); only a dismissal puts focus on the customer region. The shell's focus management (Epic 10) should decide where focus goes when a control it holds disappears.
  evidence: Story 9.1 build review (Blind Hunter and Edge Case Hunter); `src/app/customer-controller.ts` moves focus only in `onDismiss`.
  owner: story 10.6
  re-owned: owner decision 2026-12-26 (accessibility correct-course, `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-26-accessibility.md` P3/P4), from epic 10 to story 10.6: accessibility item routed to its story.
  resolved: Story 10.6 (2026-12-27): the controller puts focus on the customer region when the customer leaves while a control in it held focus (`src/app/customer-controller.test.ts` "puts focus back on the customer region when the customer leaves on its own"; e2e customerLeft).
- source_spec: `_bmad-output/implementation-artifacts/spec-9-1-customers-visit-and-are-announced.md`
  summary: Two customers of the same type arriving in one publish (the next spawn lands on the leaving, possible with Relaxed timing and the strongest interval modifiers) leave the live region's text unchanged, so a screen reader may not announce the second arrival. Epic 10's play screen should key or alternate the region.
  evidence: Story 9.1 build review (Edge Case Hunter, Verification Gap); `createCustomerController` rebuilds the same sentence.
  owner: story 10.6
  re-owned: owner decision 2026-12-26 (accessibility correct-course, `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-26-accessibility.md` P3/P4), from epic 10 to story 10.6: accessibility item routed to its story.
  resolved: Story 10.6 (2026-12-27): a message carries a sequence number, so the same words twice are two nodes (`src/app/customer-controller.test.ts` "counts an identical arrival as a new message", `src/ui/live-region.test.ts`).
- source_spec: `_bmad-output/implementation-artifacts/spec-9-1-customers-visit-and-are-announced.md`
  summary: The customer button opens a placeholder line ("Their offer is not ready yet"). Story 9.2 replaces it with the free reward and Story 9.5 with the claim choice.
  evidence: Story 9.1 spec, Implementation Notes (the epic's criterion names a button and announcement, not an offer).
  owner: story 9.2
  resolved: Story 9.2, 2026-12-25: the offer line states the free reward from the config ("Income x2 for 30 seconds." or "Cash worth 60 seconds of your income.") beside a native "Take the free reward" button (`src/ui/Customer.tsx`, `src/app/customer-controller.ts`; `src/ui/customer.test.ts`, `src/app/customer-controller.test.ts`, `tests/e2e/customers.spec.ts`). Story 9.5 still replaces it with the claim choice.
- source_spec: `_bmad-output/implementation-artifacts/spec-9-1-customers-visit-and-are-announced.md`
  summary: The debug skip-bound reasoning (the comment in `src/runtime/debug-hooks.ts` and the `src/app/debug.test.ts` test "only lengthens") assumes `RELAXED_TIME_SCALE` is at least 1, but the config schema only requires it to be positive. Either require `>= 1` in `src/core/config/schema.ts`, or soften the comments and use `min(1, RELAXED_TIME_SCALE)` in the test.
  evidence: Story 9.1 independent review, finding 8 (Edge Case Hunter).
  owner: story 9.3
  resolved: Story 9.3 (2026-12-25): `RELAXED_TIME_SCALE` must be at least 1 in `src/core/config/schema.ts` (architecture 11: `timeScale >= 1` implements Relaxed timing, and the host refuses a lower one), so the skip-bound comment holds; `src/core/config/config.test.ts` ("requires Relaxed timing to lengthen").
- source_spec: `_bmad-output/implementation-artifacts/spec-9-1-customers-visit-and-are-announced.md`
  summary: A `settleOffline` of exactly 0 s keeps a present customer (early return at `awaySeconds === 0`), while the frozen spec's Offline matrix row says "of any length". Kept, as for a running event: no time was missed. Owner to confirm (PR #97 comment).
  evidence: Story 9.1 independent review, finding 11 and question 2.
  owner: owner decision
- source_spec: `_bmad-output/implementation-artifacts/spec-9-1-customers-visit-and-are-announced.md`
  summary: `mount()` in `src/app/main.ts` never unsubscribes the previous `createCustomerController` after a second mount. Keep `store.subscribe`'s unsubscribe and call it before replacing the controller.
  evidence: Story 9.1 independent review, finding 12 (Edge Case Hunter).
  owner: epic 10
  resolved: partly, Story 10.1 (2026-12-27): both controllers return `dispose` (their `store.subscribe` unsubscribe), tested in `src/app/customer-controller.test.ts` and `src/app/offline-offers-controller.test.ts` ("dispose"). The call sites in `mount` (`customer?.dispose()`, `offlineOffers?.dispose()`, the hot-reload hook) are not tested, because `main.ts` cannot be imported under vitest; the wiring test is the Story 10.7 entry "No end-to-end test covers a module-level boot failure" below.
- source_spec: `_bmad-output/implementation-artifacts/spec-9-1-customers-visit-and-are-announced.md`
  summary: `dismissCustomer` does not bump `revision`, which is right while a dismissal pays nothing. When Story 9.2 attaches a reward whose effect changes derived income (a timed multiplier), the action that applies it must bump `revision` so derive's memo is not stale.
  evidence: Story 9.1 independent review, finding 15 (Verification Gap).
  owner: story 9.2
  resolved: Story 9.2, 2026-12-25: `serveCustomer` bumps the revision for a Food critic (the boost changes derived income) and the `customerBoostEnd` boundary bumps it at the end (step bumps after every boundary); `src/core/customers/rewards.test.ts` ("bumps the revision") warms the memo first. A dismissal still pays nothing and still does not bump. A Bulk order pays Cash only, so it does not bump either.
- source_spec: `_bmad-output/implementation-artifacts/spec-9-1-customers-visit-and-are-announced.md`
  summary: The step guard in `src/core/state/step.ts` decides "made by a handler during the call" by boundary object identity (`queued.includes(next)`). A handler that re-adds its own object would read as queued, and boundaries `prepare` adds in the auto-counter branch are not in `queued`. Add a note to the `queued` comment and, optionally, a step test.
  evidence: Story 9.1 independent review, finding 17 (Blind Hunter).
  owner: unassigned
- source_spec: `_bmad-output/implementation-artifacts/spec-9-1-customers-visit-and-are-announced.md`
  summary: WCAG 2.2.1 Timing Adjustable asks that a time limit can be adjusted, turned off or extended (extend means at least 10 times). Phase 1 offers Relaxed timing (x2) and Dismiss, and a missed customer loses no data or progress (adopted 2.2.6). Input for the Epic 10 accessibility correct-course session: decide whether x2 plus Dismiss suffices once Story 9.2 attaches a reward to the stay, or an extend control is needed.
  evidence: Story 9.1 independent review, question 4; owner to confirm in PR #97.
  owner: story 10.6
  decided: owner, 2026-12-26 (accessibility correct-course, D36): no extend control; the Timing setting gains a Customers wait level (a customer stays until served or dismissed), which turns the limit off; mini-games keep x2 under the 2.2.1 essential exception.
  re-owned: owner decision 2026-12-26 (accessibility correct-course, `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-26-accessibility.md` P3/P4), from epic 10 to story 10.6: accessibility item routed to its story.
  resolved: Story 10.6 (2026-12-27): the Timing setting's Customers wait level (`src/core/customers/customers-wait.test.ts`, `src/app/settings-timing.test.ts`, `src/ui/settings-timing.test.ts`, `tests/e2e/accessibility.spec.ts` "under Customers wait ...").

## Deferred from: Story 9.2 (2026-12-25)

- source_spec: `_bmad-output/implementation-artifacts/spec-9-2-free-customer-rewards.md`
  summary: A running Food critic boost has no indicator and no remaining time, and its end is not announced; the serve announcement says "income x2 for 30 seconds" once. The Bulk order announcement states the seconds of income, not the Cash paid. Epic 10's play screen should show the boost with its time left (WCAG 4.1.3) and the amount paid.
  evidence: Story 9.2 build review (Blind Hunter); the e2e probe exposes `boost`, the UI does not.
  owner: story 10.2
  resolved: Story 10.2, 2026-12-27: the play screen shows the boost's multiplier and time left as text and announces its end politely (`src/ui/BoostPanel.tsx`), and a Bulk order's serve announcement states the Cash paid (`src/app/customer-controller.ts`, `cashFor`); tests in `src/ui/play.test.ts` ("a Food critic boost"), `src/app/customer-controller.test.ts` and `tests/e2e/play.spec.ts`.
  re-owned: owner decision 2026-12-26 (accessibility correct-course, `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-26-accessibility.md` P3/P4), from epic 10 to story 10.2: accessibility item routed to its story.
- source_spec: `_bmad-output/implementation-artifacts/spec-9-2-free-customer-rewards.md`
  summary: The `customerBoostEnd` handler's `endsAt > state.time` guard (a stray earlier end must not clear a refreshed boost) was untested: a refresh removes the old boundary, so no action reaches it.
  evidence: Story 9.2 build review (Verification Gap, mutant survived); independent review finding 4.
  owner: unassigned
  resolved: Story 9.2, 2026-12-25: `rewards.test.ts` ("ignores an end that comes before a running boost ends, and a real end changes only the boost") builds the state directly; mutants that drop the guard or clear the active event on a boost end now fail.
- source_spec: `_bmad-output/implementation-artifacts/spec-9-2-free-customer-rewards.md`
  summary: A Bulk order served while `incomePerSecond` is 0 (arrival at a new location with nothing owned) is consumed and counted as served with 0 Cash paid, and announced as Cash added. Decide whether the offer should say so, or the customer wait.
  evidence: Story 9.2 build review (Edge Case Hunter); the acceptance criterion says Cash rises by the seconds of current income, which is 0.
  owner: owner decision
- source_spec: `_bmad-output/implementation-artifacts/spec-9-2-free-customer-rewards.md`
  summary: `RIVAL_LOCATION_STEP` 2.11 puts all five seeds of the events-cost band (0.5 to 1.5%) inside it, but the band is sensitive to the second decimal (2.10 gives seed 5 0.40%, 2.12 gives seed 1 1.72%), so a later balance-affecting story (9.5, 9.6) will need to re-check it and may need to move the step again. If the owner wants a sturdier setting, widen what moves the cost (for example `EVENT_INTERVAL`) rather than keep nudging the step.
  evidence: Story 9.2 retune (decision-log D30); `src/sim/run.test.ts` pins the band.
  owner: story 9.5
  note: the owner accepted 2.11 for 9.2 (OD14, 2026-12-25) and asked Story 9.5 to re-check the events-cost margin when the bigger rewards land and to prefer a wider-margin retune there, within the OD2 limits.
  resolved: Story 9.5, 2026-12-25: re-checked with the bigger rewards in. At 2.11 `active` fell to 2,948 to 3,397 s (four seeds under the 3,240 s bound) and the cost left the band, so the step went to 2.45 and `EVENT_INTERVAL` from 120 to 105 (cost 0.61, 0.97, 1.07, 0.95, 1.41%). No wider margin exists to be had: the cost is the difference of two runs whose last win lands on a purchase or a customer's Cash, so it jumps with the second decimal of any knob, and about 1,500 settings of the step (2.15 to 2.9), the interval (90 to 220) and `ITEM_COST_GROWTH` were tried; the one all-five-seeds hit has a margin of 0.09 points of the band (the 9.2 setting had 0.07), and its neighbours (2.44, 2.46, intervals 104 and 106) fail. Owner to confirm, or choose an Epic 10 or later change that makes the cost less jumpy (the real fix is a less snapping bot, for example buying on a timer rather than on every Cash lump).
  note: owner decision OD16, 2026-12-25: accepted for Epic 9; the owner runs `bmad-correct-course` on the region-1 targets and the events-cost band after Epic 9 (the entry below).
- source_spec: `_bmad-output/implementation-artifacts/spec-9-2-free-customer-rewards.md`
  summary: `tests/e2e/customers.spec.ts` "taking the free reward" runs whichever customer type arrives (50/50), so a run covers one reward branch in the browser; the core and controller tests cover both. Force the type with a seeded game or run it once per type when the e2e fixtures allow it. Likewise `takesFreeCustomers` on `mixed` and `longAbsence` is checked only as a flag; the nightly run exercises it.
  evidence: Story 9.2 build review (Blind Hunter); independent review finding 17.
  owner: unassigned
- source_spec: `_bmad-output/implementation-artifacts/spec-9-2-free-customer-rewards.md`
  summary: `src/app/customer-controller.ts` `onTake`/`taken`: after a long catch-up a different customer may be served than the one the player saw, and the announcement uses the old type's wording. The wording should come from the type the action served (for example in the action result or the outbox).
  evidence: Story 9.2 independent review, finding 11.
  owner: unassigned
- source_spec: `_bmad-output/implementation-artifacts/spec-9-2-free-customer-rewards.md`
  summary: `src/sim/recorder.ts` `sample` records income including a running Food critic boost (as it does a running event), so the end-of-run income sample may read doubled. Read `incomeBeforeBoost`-style income there, or note it in the report.
  evidence: Story 9.2 independent review, finding 13.
  owner: unassigned
- source_spec: `_bmad-output/implementation-artifacts/spec-9-2-free-customer-rewards.md`
  summary: `src/core/offline/settle.ts` credits `incomeBeforeEvents` (correct, the boost is not in it), but no test pins that offline Cash is equal with and without a running boost. Add one.
  evidence: Story 9.2 independent review, finding 14.
  owner: unassigned
- source_spec: `_bmad-output/implementation-artifacts/spec-9-2-free-customer-rewards.md`
  summary: `src/sim/driver.ts` serves only at the end of a step part, so if `HARNESS_MAX_JUMP` ever reaches `CUSTOMER_STAY_SECONDS` customers expire unserved without a sign. Assert it at driver creation.
  evidence: Story 9.2 independent review, finding 15.
  owner: unassigned
- source_spec: `_bmad-output/implementation-artifacts/spec-9-2-free-customer-rewards.md`
  summary: `src/ui/Customer.tsx` shows Take only after the offer is opened (Tab, Enter, Tab, Enter within the 15 s stay), which is tight under WCAG 2.2.1 now that a reward is at stake. Input for the Epic 10 accessibility session (alongside the extend-control entry): show Take with the offer line, or keep the offer open.
  evidence: Story 9.2 independent review, finding 18; owner question 5 in PR #98.
  owner: story 10.6
  re-owned: owner decision 2026-12-26 (accessibility correct-course, `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-26-accessibility.md` P3/P4), from epic 10 to story 10.6: accessibility item routed to its story.
  resolved: Story 10.6 (2026-12-27): Take sits right after the customer button, with the offer closed (`src/ui/customer.test.ts` "puts Take immediately after the customer button"; e2e "Take is one Tab from the customer button").
- source_spec: `_bmad-output/implementation-artifacts/spec-9-3-mini-game-interface-host-and-registry.md`
  summary: A session's seed is a literal supplied by the caller. Architecture 11 says the host draws it from the `minigame` RNG stream, but that stream lives in saved state (`state.rng`), so drawing it is a core action that advances a saved value. Story 9.5 (the first real session) decides the action, and whether an Arcade or a session closed unfinished advances the stream.
  evidence: Story 9.3 builds the host with no core action (it never pays and has nothing to dispatch); the debug build's test game uses seed 1.
  owner: story 9.5
  resolved: Story 9.5, 2026-12-25: `startCustomerGame` draws the session seed from the `minigame` stream inside the core (`drawSeed` in `src/core/state/apply.ts`); `apply` and `applyResult` take the caller's live generator as an optional third argument, so the runtime's and the harness's generator stay equal to `state.rng` (`src/app/customer-game-runtime.test.ts` fails without it). Opening a session advances the stream by one draw and nothing else does: closing it, finished or not, draws nothing, and an Arcade session (`rewards: 'none'`, Phase 2) has no core action and takes a literal, so it does not advance the stream. Architecture 6.8 and 11 say so.
- source_spec: `_bmad-output/implementation-artifacts/spec-9-3-mini-game-interface-host-and-registry.md`
  summary: OD6 needs the customer's stay to stop while a session is open, and a Move on (or a dismiss) while a session is open must close it or be refused. Story 9.3 exposes `controller.isOpen()` and `onOpenChange(listener)` (`src/app/minigame-controller.ts`) and builds nothing of the customer side; the open session is shell memory and the core cannot see it.
  evidence: Story 9.3 spec, Approach and Implementation Notes; OD6.
  owner: story 9.5
  resolved: Story 9.5, 2026-12-25: `startCustomerGame` drops the customer's `customerLeave` and keeps `remaining`; `endCustomerGame` schedules it again; Take, Dismiss and a second start are `inSession` while open (`src/core/customers/big-rewards.test.ts`). Move on or a settle with a session open clears the customer in the core, and the customer controller closes the host unpaid on seeing it go (a claim for it is `noCustomer`), announcing "The Food critic has left. Sausage Catch closed and nothing was paid." (`src/app/customer-controller.test.ts`).
- source_spec: `_bmad-output/implementation-artifacts/spec-9-3-mini-game-interface-host-and-registry.md`
  summary: Once Story 9.4 registers Sausage Catch in `GAMES` (`src/minigames/registry.ts`), assert that every game in the config `minigames` list is registered (a data entry with no game fails startup), and add its view to `MiniGameHost` (the props carry `gameId` and `gameState` for it). Also re-check on registration: the keyboard-only run in `src/ui/input/keyboard-run.test.ts` and the `GAMES` loops in `src/minigames/registry.test.ts` are vacuous until a game is registered (the registry-wide assertions of AC1, AC2 and AC7 start to bite then), and the DOM, clock and `Math.random` bans (`eslint.config.js` block for `src/minigames/**`, the recursive scan in `src/minigames/host.test.ts`) cover Sausage Catch's folder.
  evidence: The registry asserts what is registered against the config, not the reverse, because the release registry is empty until 9.4 and the config already lists Sausage Catch.
  owner: story 9.4
  resolved: Story 9.4, 2026-12-25: `GAMES` became `createGames(balance)` (a game takes its parameters from the config and `minigames/` may not import `data/`) and registers Sausage Catch; `createRegistry` now throws for a config game with no implementation (`registry.test.ts`, "fails a config game that has no implementation"); `MiniGameHost` draws `SausageCatchView` for it; the loops in `registry.test.ts` and `keyboard-run.test.ts` now run over the real game (and `host.test.ts` scans `src/minigames/sausage-catch/` recursively, which found nothing); the eslint block for `src/minigames/**` covers the folder (lint passes).
- source_spec: `_bmad-output/implementation-artifacts/spec-9-3-mini-game-interface-host-and-registry.md`
  summary: The on-screen button set is Left, Right and Action. A game that uses `up`, `down`, `confirm`, `cancel` or `select` (Order Memory, Phase 3) has keyboard routes but no touch buttons, because `MiniGame` (architecture 11) carries no declaration of which controls it uses.
  evidence: Story 9.3 spec, Boundaries (input layer); no Phase 1 game needs more.
  owner: phase 3
- source_spec: `_bmad-output/implementation-artifacts/spec-9-3-mini-game-interface-host-and-registry.md`
  summary: The Paused overlay and the result are in the shell's plain layout (OD8); the play area has no styling beyond a border and the browser's focus ring, and a frame redraws the whole app (the render guard rebuilds every prop each frame while a session is playing).
  evidence: Story 9.3 spec, Implementation Notes. A per-frame redraw of the whole page is cheap for one session but Epic 10's shell should scope it.
  owner: story 10.8
  re-owned: Story 10.1 (2026-12-27): the shell's own components now read the store through `useGame` and re-render per slice, but the mini-game's frame redraw still goes through the render guard and rebuilds the whole `App` tree each frame. Whether that matters is a measurement, which Story 10.8's throttled performance run takes; scoping it before that would be a guess.
  resolved: Story 10.8 (2026-12-27): measured, not scoped. `npm run perf` splits out the frames drawn while Sausage Catch was open (two sessions in the 10 minute run, under 4x CPU and Slow 4G): 3,551 frames, 99.9% at 20 ms or less, p50 16.7, p95 16.8, p99 16.8 ms; two intervals over 50 ms, the longest 683 ms at the first open of the game (the same instant as a 676 ms long task, not attributed: see the owner-decision entry on stalls below). The whole-tree redraw per frame is therefore inside the budget on the proxy, and `src/app/render-guard.ts` is left as it is. Test: `splitByWindows` and `worstFrames` in `tests/perf/frame-stats.test.ts`, and the 'Frames while Sausage Catch was open' line of `reports/perf.md` (`tests/perf/perf.spec.ts`). Reopen if the owner's iPhone SE check shows jank in Sausage Catch.
- source_spec: `_bmad-output/implementation-artifacts/spec-9-3-mini-game-interface-host-and-registry.md`
  summary: A held key sends a `primary` or direction input at key-repeat rate (the keydown handler does not check `event.repeat`) and there is no key-up input, so a tap-counting game can be scored by holding Space. The queue (64) and the host (64 waiting for a slice) bound the cost only. Story 9.4 decides, from Sausage Catch's controls, whether repeats are ignored or are how a held direction works.
  evidence: Story 9.3 build review (triage row 17), Blind Hunter and Edge Case Hunter.
  owner: story 9.4
  resolved: Story 9.4, 2026-12-25: Sausage Catch moves one lane per `left` or `right`, so a repeat is a press and a held arrow is how the catcher slides (`game.test.ts`, "treats repeated presses as moves"); no score counts presses (Space only centres the catcher), so holding a key gains nothing. `event.repeat` is not filtered; a future tap-counting game must score from game state it cannot get by holding a key, or the input layer must drop repeats for it.
- source_spec: `_bmad-output/implementation-artifacts/spec-9-3-mini-game-interface-host-and-registry.md`
  summary: There is no on-demand pause (Escape is the game's `cancel`), only page hidden and window blur, and "Close mini-game" on a finished, unclaimed session forfeits the reward with no confirmation. WCAG 2.2.1 is met by Relaxed timing and the blur pause; whether to add a Pause button and a close confirmation is a design choice for Story 9.5 (where a reward is at stake) and Epic 10.
  evidence: Story 9.3 build review, Blind Hunter.
  owner: story 9.5
  resolved: Story 9.5, 2026-12-25: no Pause button is added: WCAG 2.2.1 is met by Relaxed timing, the blur and hidden pause, and the customer's stay stopping while the game is open, so a player never loses a reward to time they could not control (a pause button for the game's own 30 s clock is Epic 10's design call; re-owned in a new entry). "Close mini-game" on a finished unclaimed session now reads "Close without claiming", closes with no confirmation, pays nothing and starts no cooldown, and the shell announces "Sausage Catch closed. Nothing was paid, and the Food critic is still waiting."; the customer then has the rest of its stay (see the new entry on replays, owner decision).
- source_spec: `_bmad-output/implementation-artifacts/spec-9-3-mini-game-interface-host-and-registry.md`
  summary: The first announcement ("<name> started." or "Paused...") arrives in the polite live region as it is inserted with its text, which some screen readers do not speak; the region is mounted with the session, not before it. Epic 10's shell should keep an always-mounted region.
  evidence: Story 9.3 build review, Edge Case Hunter (low confidence).
  owner: story 10.6
  re-owned: owner decision 2026-12-26 (accessibility correct-course, `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-26-accessibility.md` P3/P4), from epic 10 to story 10.6: accessibility item routed to its story.
  resolved: Story 10.6 (2026-12-27): the host's message goes through a region the App keeps in the page before and after a session (`src/ui/minigame-host.test.ts` "is announced through a role=\"status\" region the App keeps mounted").
- source_spec: `_bmad-output/implementation-artifacts/spec-9-3-mini-game-interface-host-and-registry.md`
  summary: `RELAXED_TIME_SCALE` and a game's scaled limit have no upper bound (schema: at least 1), and one very long `advance` steps a game about limit / 50 times synchronously. Not reachable with the shipped value 2.
  evidence: Story 9.3 build review, Blind Hunter.
  owner: unassigned
- source_spec: `_bmad-output/implementation-artifacts/spec-9-3-mini-game-interface-host-and-registry.md`
  summary: The on-screen Left, Right and Action buttons keep focus after a click, so arrows, Space and digits stop reaching the game (the key handler is on the play area). Refocus the play area after a button press, or let Sausage Catch's view decide.
  evidence: Story 9.3 independent review, finding 19 (Edge Case Hunter).
  owner: story 9.4
  resolved: Story 9.4, 2026-12-25: a pointer click (`detail > 0`) on an on-screen button returns focus to the play area; a keyboard activation keeps it (`src/ui/MiniGameHost.tsx` `refocusPlayArea`; `minigame-host.test.ts`; e2e "a press or a drag in the play area moves the catcher, and the buttons keep the keys working").
- source_spec: `_bmad-output/implementation-artifacts/spec-9-3-mini-game-interface-host-and-registry.md`
  summary: The digit keys (`select`) are gated by the "Keyboard shortcuts" setting and `select` is reachable by no other key, so a game that needs `select` is not keyboard-completable with the setting off (WCAG 2.1.1). Order Memory (Phase 3) must either use `action` alone, or the shortcut gating must be reconsidered (WCAG 2.1.4 exempts a shortcut that works only while its component has focus, as these do). The `GameInput` comment now says so.
  evidence: Story 9.3 independent review, finding 20; owner-to-confirm 4 (build) and question 2 (review) in PR #99.
  owner: phase 3
- source_spec: `_bmad-output/implementation-artifacts/spec-9-3-mini-game-interface-host-and-registry.md`
  summary: The play area's `onKeyDown` calls `preventDefault` but not `stopPropagation`, so a window-level shortcut handler would also see a game key. Story 10.4's shortcuts must ignore `defaultPrevented` events (or the host stops propagation).
  evidence: Story 9.3 independent review, finding 21 (Blind Hunter).
  owner: story 10.4
  re-owned: owner decision 2026-12-26 (accessibility correct-course, `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-26-accessibility.md` P3/P4), from epic 10 to story 10.4: accessibility item routed to its story.
  resolved: Story 10.4 (2026-12-27): the shortcut handler (`handlePlayKey`, `src/ui/input/play-keys.ts`) returns on a `defaultPrevented` event, and it sits on the play area, which the mini-game host is not inside, so a game key reaches neither the handler's element nor, by the check, its commands. The `defaultPrevented` guard is pinned by unit tests only, in `src/ui/keyboard-play.test.ts` ("ignores a key that was already handled (defaultPrevented): a game key never also buys" and "a game key from a host inside the play area never reaches onBuyNth or onCycleBuyAmount (defaultPrevented)", which nests a real `MiniGameHost` in the play area). `tests/e2e/keyboard.spec.ts` ("a customer opens, plays Sausage Catch ...") pins the layout (the host is outside `.play-area`) and the outcome only, and passes without the guard.
- source_spec: `_bmad-output/implementation-artifacts/spec-9-3-mini-game-interface-host-and-registry.md`
  summary: `OpenOptions.returnFocus` is optional, so a caller that omits it leaves focus on the body when a session closes (WCAG 2.4.3). Story 9.5's customer caller must pass one (or `open` defaults to `document.activeElement` at the call).
  evidence: Story 9.3 independent review, finding 22 (Edge Case Hunter).
  owner: story 9.5
  resolved: Story 9.5, 2026-12-25: the customer's caller passes `returnFocus: focusRegion` (the customer region, which has `tabIndex` -1), because the customer's buttons are not drawn while the game is open (`src/app/customer-controller.test.ts`, `tests/e2e/customers.spec.ts`).
- source_spec: `_bmad-output/implementation-artifacts/spec-9-4-sausage-catch.md`
  summary: Sausage Catch is a picture: its field is hidden from assistive technology (it changes every frame) and the only non-visual information is the catcher's lane and the counts as plain text. A player who cannot see the screen cannot play it, though the keyboard reaches every control (WCAG 2.1.1). The mini-game is never required (the free reward is always offered), but Epic 10's accessibility story should decide whether to add a non-visual mode (spoken cues for a catch and a miss, or a lane readout of the next sausage) or to state the exception.
  evidence: Story 9.4 build, WCAG 1.4.1, 2.1.1 and 2.2.1 are met; no criterion in epics.md asks for a screen-reader route.
  owner: story 10.6
  decided: owner, 2026-12-26 (accessibility correct-course, D37): no non-visual mode in Phase 1; Story 10.6 announces a catch, a burnt catch and a miss and records a 1.1.1 exception (the game is optional and the free reward is always offered); the keyboard-only top band is judged in the Story 10.9 playtest, controls unchanged.
  re-owned: owner decision 2026-12-26 (accessibility correct-course, `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-26-accessibility.md` P3/P4), from epic 10 to story 10.6: accessibility item routed to its story.
  resolved: Story 10.6 (2026-12-27) (D37): catches, burnt catches and misses are announced, coalesced to at most one a second (`src/minigames/sausage-catch/cues.test.ts`, `src/app/minigame-cues.test.ts`, e2e "a game of Sausage Catch says catches and misses"); the 1.1.1 exception for non-visual play is recorded in the Story 10.6 spec and the PR (the game is optional, the free reward is always offered); the keyboard-only top band is a Story 10.9 playtest item.
- source_spec: `_bmad-output/implementation-artifacts/spec-9-4-sausage-catch.md`
  summary: Sausage Catch's fall time (2 s) and lane count (5) are constants in `src/minigames/sausage-catch/game.ts`, not config keys, and Action centres the catcher; the GDD fixes only the spawn gap, burnt share, points and penalty. Playtest may want the fall time and lanes as keys and a different Action, and should check that a keyboard-only player (one lane per press, key repeat) can reach the higher bands: the tests prove it only for a player who reads the deal and points straight at a lane.
  evidence: Story 9.4 build; epics.md names five parameters as config keys and no more.
  owner: owner decision
  note: Story 9.4 independent review, question 1 (dynamic programming over seeds 1-300 with perfect foresight): one lane per 800 ms reaches the top band (22) on 20% of seeds, 2 lanes 90%, 3 lanes 98%, 4 lanes 99.7%, so a keyboard-only player needs about 2.5-4 presses a second with no misses, or a held arrow slide; a mouse or touch player reaches it easily. Recommended: keep the GDD bands and controls and take it to the Phase 1 playtest.
  note: Story 10.9 (2026-12-27): folded into the owner's playthrough as checklist item C15 in `_bmad-output/implementation-artifacts/phase-1-exit-report.md` (a keyboard-only run, arrow keys only, with a note on whether the top band is reachable; D37). The judgement is the owner's (OD4); the controls stay unchanged. Stays `owner decision`.
  note: owner, 2026-12-30 (PRD Phase 2 update, PR #126, open question 8; the agent's recommendation, taken at the owner's request): stays as shipped for the Phase 2 friends' playtest (P2-E6), whose feedback informs this decision. Stays `owner decision`.
- source_spec: `_bmad-output/implementation-artifacts/spec-9-4-sausage-catch.md`
  summary: The "Burnt" word and the cross sit in a 32 px high, one-fifth-wide box with `overflow: hidden`; at 200% text size or with text-spacing overrides (WCAG 1.4.4, 1.4.12) the word or the cross can clip. No test uses a narrow viewport or enlarged text.
  evidence: Story 9.4 build review, Blind Hunter. Normal and 320 px widths fit.
  owner: story 10.6
  re-owned: owner decision 2026-12-26 (accessibility correct-course, `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-26-accessibility.md` P3/P4), from epic 10 to story 10.6: accessibility item routed to its story.
  note: Story 9.4 independent review (finding 22) adds that the view hard-codes hex colors (no `forced-colors` handling) and a 0.75rem font in the one-fifth-wide box; Epic 10 checks both with this entry.
  resolved: Story 10.6 (2026-12-27): the item box is 4rem high and wraps, so it grows with the text (`tests/e2e/reflow.spec.ts` "the mini-game host and Sausage Catch fit, with the Burnt label", at 320 px, with the 1.4.12 overrides and at 200% text). Forced-colors mode replaces the hex colours, and the shape (rounded against square and dashed) and the words carry the difference; the owner checks it in the manual pass.
- source_spec: `_bmad-output/implementation-artifacts/spec-9-4-sausage-catch.md`
  summary: `SC_SPAWN_INTERVAL` is only required to be positive, so a tiny typo value makes `createSausageCatch.init` deal an enormous list of sausages and the view scan it every frame. The shipped 0.8 is safe; a floor in the schema or a cap on the deal would close it.
  evidence: Story 9.4 build review, Blind Hunter and Edge Case Hunter.
  owner: unassigned
  resolved: Story 9.4 fix, 2026-12-25: `createSausageCatch` throws a `RangeError` for a spawn gap under 50 ms (one host slice, `MIN_SPAWN_MS`), which also bounds the deal (`game.test.ts`, "refuses a gap under one host slice"). The schema still only requires a positive value, so a typo shows at startup, not at config load.
- source_spec: `_bmad-output/implementation-artifacts/spec-9-4-sausage-catch.md`
  summary: The e2e test "a burnt sausage is marked by shape and word" waits up to 20 s of real time for a burnt sausage on seed 1 and does not pin the seed's deal. Use `page.clock` (as the whole-game tests do) or rely on the unit test with `SC_BURNT_SHARE` 1.
  evidence: Story 9.4 independent review, finding 17 (Verification Gap).
  owner: unassigned
- source_spec: `_bmad-output/implementation-artifacts/spec-9-4-sausage-catch.md`
  summary: `refocusPlayArea` in `src/ui/MiniGameHost.tsx` returns focus only for a pointer click (`detail > 0`); a synthetic or assistive-technology click (`detail` 0) leaves focus on the button, so the keys stop reaching the play area until focus returns. Also `MiniGameHost` hard-codes `gameId === SAUSAGE_CATCH_ID` and casts `gameState as CatchState`; a second game wants a view map keyed by game id.
  evidence: Story 9.4 independent review, findings 18 and 23 (Blind Hunter, Edge Case Hunter).
  owner: story 10.6
  re-owned: owner decision 2026-12-26 (accessibility correct-course, `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-26-accessibility.md` P3/P4), from epic 10 to story 10.6: the refocusPlayArea half goes to Story 10.6; the MiniGameHost view-map half is split into its own entry below (owner: unassigned).
  resolved: Story 10.6 (2026-12-27): a click with `detail` 0 returns focus to the play area as a pointer click does (`src/ui/minigame-host.test.ts` "returns focus to the play area after a click with no pointer too"; e2e "a click with no pointer on an on-screen mini-game button"). The view-map half stays its own entry (owner: unassigned).
- source_spec: `_bmad-output/implementation-artifacts/spec-9-4-sausage-catch.md`
  summary: `MiniGameHost` hard-codes `gameId === SAUSAGE_CATCH_ID` and casts `gameState as CatchState`; a second game wants a view map keyed by game id. Split from the `refocusPlayArea` entry above, which is accessibility work for Story 10.6.
  evidence: Story 9.4 review; split by the 2026-12-26 accessibility correct-course.
  owner: unassigned
- source_spec: `_bmad-output/implementation-artifacts/spec-9-5-bigger-customer-rewards-through-the-mini-game.md`
  summary: A finished Sausage Catch session closed without claiming (and one closed unfinished) gives the customer back the rest of its stay, with no cooldown, so a player can replay for a better band as often as the stay allows (the stay stops while a game is open, so there is no limit). The core cannot tell a retry from a first play. Options: leave it (skilled play is the point, and each replay costs 30 s of the player's time), or make a finished session spend the customer's bigger offer (the customer then offers only the free reward).
  evidence: Story 9.5 build; OD6 settles only the unfinished close.
  owner: owner decision
- source_spec: `_bmad-output/implementation-artifacts/spec-9-5-bigger-customer-rewards-through-the-mini-game.md`
  summary: `claimCustomerGame` takes the score from the shell: the core checks its shape (a finite number of at least 0), that the game is the session's and that a session it opened is waiting, but it cannot replay the inputs, so a modified client can claim the top band. No server exists in Phase 1 (security.md V2), so this is the same trust the save file has. Revisit if a leaderboard or a paid reward ever depends on the score.
  evidence: Story 9.5 build, architecture 6.8.
  owner: owner decision
- source_spec: `_bmad-output/implementation-artifacts/spec-9-5-bigger-customer-rewards-through-the-mini-game.md`
  summary: A pause button for the mini-game's own clock (WCAG 2.2.1 is met by Relaxed timing, the blur pause and the stopped customer stay) and a confirmation before forfeiting a finished score are design choices for the UI shell.
  evidence: Story 9.5 closes the 9.3 entry on on-demand pause and forfeit; the label now says what Close does.
  owner: story 10.4
  resolved: Story 10.4 (2026-12-27), keeping the code as it is (OD7, recommended): WCAG 2.2.1 is met by Relaxed timing, the blur and hidden pause and the customer's stay stopping while the game is open, and the keyboard reaches Resume and "Close without claiming" (`tests/e2e/minigames.spec.ts`, `tests/e2e/customers.spec.ts`). No Pause button and no forfeit confirmation is added. Owner to confirm in the Story 10.4 PR.
- source_spec: `_bmad-output/implementation-artifacts/spec-9-5-bigger-customer-rewards-through-the-mini-game.md`
  summary: The e2e claim test plays a real 30 s Sausage Catch (the host's clock cannot be skipped by the debug panel), so `npm run test:e2e` grows by about 35 s. A test hook that finishes a session early would need a debug-only path. The test also asserts only a multiplier of at least 2.28, its Bulk branch only that the boost is null, and the close test never asserts the remaining stay is restored: add a Bulk Cash delta and the stay-restored assertion (Story 9.5 review finding 17).
  evidence: Story 9.5 e2e (`tests/e2e/customers.spec.ts`); testing.md budget 90 s.
  owner: unassigned
- source_spec: `_bmad-output/implementation-artifacts/spec-9-5-bigger-customer-rewards-through-the-mini-game.md`
  summary: `baseline` (the non-paying, ad-free profile, NFR9) had no `miniGameBand`, so it took only free rewards and completed region 1 in 4,147 to 4,209 s against `active`'s 3,286 to 3,522 s. A free player does play the mini-game, so it could take a band too.
  evidence: Story 9.5 harness; `src/sim/big-customers.test.ts` pins the setting.
  owner: owner decision
  resolved: owner decision OD15, 2026-12-25: `baseline` and `activeHeld` take `active`'s band (`good`), so the move-on-delay pair differs only by the delay and `baseline` (which plays the mini-game; it is not an ad or a payment) matches `active`. Applied in Story 9.5 (`src/sim/profiles.ts`, `src/sim/big-customers.test.ts`).
- source_spec: `_bmad-output/implementation-artifacts/spec-9-5-bigger-customer-rewards-through-the-mini-game.md`
  summary: The profiles with an absence (`mixed`, `longAbsence`) take only free customer rewards, because the cooldown is shared with their before-you-go and welcome-back claims (OD5) and a customer's bigger reward would often leave the cooldown running when they leave, so the offline claims the nightly profiles exist to measure would be refused (`src/sim/offline-profiles.test.ts`). Story 9.6 decides how the customer route and the offline claims share the cooldown in the harness (for example a bot that holds a customer's bigger reward back when an absence is due).
  evidence: Story 9.5 harness: with `mixed` taking bigger rewards, four tests that claim a boost before each absence failed.
  owner: story 9.6
  resolved: Story 9.6 (2026-12-25): `mixed` takes a customer's bigger reward when `now + MINIGAME_COOLDOWN` is no later than its next absence, and the free one otherwise, so its before-you-go claim is never refused by a customer's cooldown; `longAbsence` leaves at its first win, which the bot cannot foresee, so it takes free rewards until it has left and bigger ones after (`bigRewardAllowed` in `src/sim/driver.ts`; `src/sim/big-customers.test.ts`, "the profiles with an absence"). The nightly expectations pass unchanged. Owner to confirm (pending owner decision, see the Story 9.6 owner-decision entry below): the alternative for `longAbsence`, waiting out the cooldown before leaving, would move the first-win timing the profile measures.
  note: owner decision OD18, 2026-12-26 (Epic 9 correct-course, `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-26.md` P6): confirmed as built.
- source_spec: `_bmad-output/implementation-artifacts/spec-9-5-bigger-customer-rewards-through-the-mini-game.md`
  summary: A welcome-back x2 or before-you-go claim made while a customer's game is open starts the shared cooldown, so the finished game's own claim is then refused (`cooldown`, nothing paid) and the controller says so. Today only the debug panel can make that claim; once Story 9.6 puts them on the shipped paths, decide whether the customer route refuses them while a session is open, or the other way round.
  evidence: Story 9.5 independent build review (Edge Case Hunter); no test covers the order.
  owner: story 9.6
  resolved: Story 9.6 (2026-12-25): neither route is refused for the other's sake: one session is open at a time over all three routes, a start is `inSession` while another is open, and a claim needs its own session, so no claim can start the cooldown under an open game (`offline-games.test.ts`, "one session at a time across the three routes").
- source_spec: `_bmad-output/implementation-artifacts/spec-9-5-bigger-customer-rewards-through-the-mini-game.md`
  summary: Nothing pins that the offer line the shell builds from the shipped config (`src/app/main.ts`: x4.2 for 60 seconds, 720 seconds of income) equals the best a claim pays; the wording and the payment are each tested, the glue is not. The e2e test checks only the "Play Sausage Catch for up to" prefix, and no e2e test shows a Bulk order's Cash lump or a good band through the UI.
  evidence: Story 9.5 independent build review (Verification Gap).
  owner: unassigned
- source_spec: `_bmad-output/implementation-artifacts/spec-9-5-bigger-customer-rewards-through-the-mini-game.md`
  summary: After Epic 9 the owner runs `bmad-correct-course` on the region-1 targets and the events-cost band. Today `active` completes region 1 in 3,286 to 3,522 s, under the nominal 3,600 s minimum on every seed and passing only on the 10% tolerance (seed 3 is 46 s above the 3,240 s effective bound); the events cost is 0.61 to 1.41% against a 0.5 to 1.5% band, 0.09 points from its edge; `RIVAL_LOCATION_STEP` 2.45 and `EVENT_INTERVAL` 105 are the only one of about 1,500 settings tried that passes, and each neighbour (2.44, 2.46, 104, 106) fails a seed; `idle` region 1 is about 40% longer than before the retune (9,459 to 9,612 s) and its first location win (1,824 to 1,892 s) is near its 1,980 s bound.
  evidence: Story 9.5 harness before and after; owner decision OD16 (2026-12-25).
  owner: owner decision
  note: Story 9.6 (2026-12-25) adds two inputs for the same correct-course. (1) The nightly `mixed` and `longAbsence` profiles have no bound beyond `no-stall`, and Story 9.6 moved them (new (old): `mixed` end income 1.06 to 2.14 million per second (0.68 to 1.9 million), `longAbsence` 450,000 to 640,000 (74,000 to 290,000); `mixed` completes region 1 on seeds 3 to 5 at 2,280 to 2,352 s (none did before); `longAbsence` completes at 2,714 to 2,975 s (3,395 to 3,487 s)). Decide whether the nightly profiles get bounds (for example on region-1 completion and end income) so a later change that moves them is caught. (2) The shipped `active` makes no end-of-run before-you-go claim over a full run (0 on all five seeds): a bot that held its bigger rewards back before the end of the window moved `active` region 1 by up to 156 s (seed 5, 3,470 to 3,626 s) and the events cost to 3.4%, which OD16 forbids. Decide whether the end of the window should count as a departure once the targets and the band are re-set; today the per-PR harness no longer exercises the boost claim over a full run (the unit and nightly tests do).
  resolved: Epic 9 correct-course, 2026-12-26 (`_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-26.md`): the events-cost band is judged over seeds 1 to 20 (D33), new income pays from its own constants (D34), a tolerance-only pass needs an owner decision (D35), the nightly profiles get regression bands, and the end of the window stays not a departure (OD18). The retune is the post-Epic-9 balance fix (the entry below).
- source_spec: `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-26.md`
  summary: Post-Epic-9 region-1 balance fix (P4, P5). Start from `CUSTOMER_BULK_BIG_SECONDS` 900 to 300 and, as authorised, move `RIVAL_REGION_BASE` near 45 with the customer reward constants, until `active`, `baseline` and `idle` pass every timing target on its nominal bounds on seeds 1 to 20 (today `active` region 1 and `idle` first win both pass only on the tolerance), D33 holds and `activeHeld` still passes `move-on-delay`. Build the `pass (tolerance)` report label (D35), move the events-cost test in `src/sim/run.test.ts` to D33, set the `mixed` and `longAbsence` regression bands (post-retune range on seeds 1 to 5, widened 25% each side) and fail `sim:nightly` outside them, regenerate the golden report, re-report `beforeYouGoClaims`. No `SCHEMA_VERSION` bump expected (no saved field, cap or `maxLevel` changes).
  evidence: 20-seed probes in the proposal, section 1 (`npm run sim` with `--set`): Bulk 300 puts `active` at 3,690 to 3,851 s with cost mean 1.07%, worst 3.42%; adding `RIVAL_REGION_BASE` 45 puts `idle` first win at 1,711 to 1,787 s but three `active` seeds up to 22 s under 3,600 s.
  owner: post-epic-9 balance fix
  resolved: post-Epic-9 balance fix, 2026-12-26 (`spec-post-epic-9-balance.md`, branch `agent/fix/region-1-balance`; the final constants are owner to confirm in its PR): `CUSTOMER_BULK_BIG_SECONDS` 900 to 300, `CUSTOMER_CRITIC_BIG_MULTIPLIER` 5 to 3.5 and `RIVAL_REGION_BASE` 50 to 45 (no other knob moved). On seeds 1 to 20 `active` and `baseline` complete region 1 in 3,652 to 3,851 s, `idle`'s first win comes at 1,711 to 1,787 s, every timing target is inside its nominal bound, the events cost is 0.98% on average and 3.37% at worst (D33), and `activeHeld` passes `move-on-delay` (0.99 to 1.31). The `pass (tolerance)` label, the 20-seed events-cost test and the nightly regression bands are built; the golden report is regenerated; `SCHEMA_VERSION` stays 4.
- source_spec: `_bmad-output/implementation-artifacts/spec-9-5-bigger-customer-rewards-through-the-mini-game.md`
  summary: The Play button is always enabled, so a player learns of the cooldown only by pressing it (the refusal is announced politely). Show the wait in the big offer text or reference it with `aria-describedby`.
  evidence: Story 9.5 independent review, finding 18.
  owner: story 10.6
  re-owned: owner decision 2026-12-26 (accessibility correct-course, `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-26-accessibility.md` P3/P4), from epic 10 to story 10.6: accessibility item routed to its story.
  resolved: Story 10.6 (2026-12-27): the wait is text, ticking once a second, and the Play button is described by it (`src/app/customer-controller.test.ts` "shows the cooldown as text", `src/ui/customer.test.ts` "describes Play by the wait"; e2e "the customer's Play button is described by the wait").
- source_spec: `_bmad-output/implementation-artifacts/spec-9-5-bigger-customer-rewards-through-the-mini-game.md`
  summary: The shipped `active` profile no longer makes its end-of-run before-you-go claim: the cooldown a customer's bigger reward started is still running when the run ends (`beforeYouGoClaims` 1 to 0 on all five seeds). `src/sim/before-you-go-claim.test.ts` pins the current outcome over a full run and uses a bandless profile for the claim itself. Story 9.6 decides how the customer route and the offline claims share the cooldown, and restores or retires the claim.
  evidence: Story 9.5 independent review, finding 3.
  owner: story 9.6
  resolved: Story 9.6 (2026-12-25): retired in effect, decided by the harness. Holding a customer's bigger reward back before the end of the window so the claim fits moved `active` region 1 by up to 156 s and the events cost out of its band (OD16 forbids), so the end of the window is not a departure and the claim is left to the cooldown. It is still made whenever the cooldown allows (short runs, every absence of `mixed` and `longAbsence`); `src/sim/before-you-go-claim.test.ts` pins both. Owner to confirm (pending owner decision, see the Story 9.6 owner-decision entry below).
  note: owner decision OD18, 2026-12-26 (Epic 9 correct-course, `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-26.md` P6): confirmed as built.
  note: re-reported by the post-Epic-9 balance fix (P6): with its constants the end-of-run claim is made on seeds 1, 3, 4 and 5 of 1 to 5 (10 of 20: the cooldown is over there) and not on seed 2, where the cooldown a bigger reward started is still running. `src/sim/before-you-go-claim.test.ts` now holds each outcome to the cooldown instead of pinning a count of 0. The claim comes after the last step, so it moves no stage time.

## Deferred from: Story 9.6 (2026-12-25)

- source_spec: `_bmad-output/implementation-artifacts/spec-9-6-offline-claims-through-sausage-catch.md`
  summary: `longAbsence` takes free customer rewards until it has left, and the shipped `active` makes no end-of-run before-you-go claim over a full run. Both are harness readings, not player rules: a player who sees the cooldown could wait it out before leaving. If the owner wants the profiles to model that, a bot that waits out the cooldown before leaving would move the first-win timing `longAbsence` measures.
  evidence: Story 9.6 build: holding rewards back before the end of the window moved `active` region 1 by up to 156 s (seed 5, 3,470 to 3,626 s) and the events cost to 3.4% (OD16).
  owner: owner decision
  resolved: owner decision OD18, 2026-12-26 (Epic 9 correct-course, `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-26.md` P6): both readings accepted; `baseline` matching `active` (OD15) is expected while Phase 1 has no ads or payments and is re-checked when Phase 4 adds them.
- source_spec: `_bmad-output/implementation-artifacts/spec-9-6-offline-claims-through-sausage-catch.md`
  summary: The e2e suite is now about 170 s (budget 90 s): the customer claim test and the two offline claim tests each play a real 30 s game, in two projects. A test-only game length (a build-time time scale) would keep the real claim path and cut the time.
  evidence: Story 9.6 `npm run test:e2e`: 2 m 49 s.
  owner: unassigned
- source_spec: `_bmad-output/implementation-artifacts/spec-9-6-offline-claims-through-sausage-catch.md`
  summary: The before-you-go offer is drawn from the first second of every game, because a boost can be claimed at any time the cooldown allows; Epic 10 decides where it sits on the play screen and whether a new player sees it at once (Story 10.3 placed the panel in the Upgrades tab, so a player who never opens that tab never sees the offer; Story 10.5's welcome-back dialog also lets the player claim the before-you-go boost, so it may duplicate the Upgrades panel or point at it, and the tab bar has no cue yet). The Play buttons are always enabled, so the cooldown is learned by pressing (it is announced politely), as for the customer's button.
  evidence: Story 9.6 independent build review (Blind Hunter); the offers component has no first-run state.
  owner: owner decision
  re-owned: owner decision 2026-12-26 (accessibility correct-course, `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-26-accessibility.md` P3/P4), from epic 10 to story 10.5: accessibility item routed to its story.
  re-owned: Story 10.5, 2026-12-27: the offer sits in the Upgrades tab (10.3) and in the welcome-back dialog on every return (10.5). A player who never opens Upgrades and never leaves still sees no cue that something waits there, and the cue is a change to the tab bar's names, which many tests assert and Story 10.6's accessible-name pass is to settle. Recommended: a visible text cue in 10.6.
  re-owned: Story 10.6 (2026-12-27): the cooldown half is resolved (`src/app/offline-offers-controller.test.ts` "shows the wait as text on every offer"). The tab-bar cue is not an acceptance criterion and changes the tab names that the e2e suite and Story 10.7's axe pass assert. Recommended: keep as built (the offer is in the Upgrades tab and in the welcome-back dialog on every return); add a cue only if the playtest shows players miss it.
  note: owner, 2026-12-30 (PRD Phase 2 update, PR #126, open question 8; the agent's recommendation, taken at the owner's request): stays as shipped for the Phase 2 friends' playtest (P2-E6), whose feedback informs this decision. Stays `owner decision`.
- source_spec: `_bmad-output/implementation-artifacts/spec-9-6-offline-claims-through-sausage-catch.md`
  summary: The score the host hands the core is the client's and the core cannot replay inputs (as for the customer route, an existing owner-decision entry), so a release-build console call can start an offline session and claim the top band with any score. "No action takes a band" removes the band parameter; it does not make the score trustworthy.
  evidence: Story 9.6 independent build review (Blind Hunter); `offline-games.test.ts` pays the top band for 1e9.
  owner: owner decision
- source_spec: `_bmad-output/implementation-artifacts/spec-9-6-offline-claims-through-sausage-catch.md`
  summary: `src/core/state/claim-by-band.testing.ts` says nothing under `src` imports it outside a test, but that is a convention only. Add an ESLint `no-restricted-imports` rule for `**/*.testing.ts` from non-test files, or a marker with a `MARKERS` entry, so a band-naming helper cannot reach the release build.
  evidence: Story 9.6 independent review, finding 14.
  owner: story 10.7
  re-owned: owner decision OD7 (Epic 10 orchestration, 2026-12-26), from epic 10 to story 10.7.
  resolved: Story 10.7 (2026-12-27), re-owned to story 10.7 by OD7: `eslint.config.js` bans a static import of `**/*.testing(.ts)` from any `src` file that is not a `*.test.ts(x)` or `*.testing.ts` file (`no-restricted-imports`), and a dynamic `import()` of one (`no-restricted-syntax`, because ESLint does not read `import()` as an import). `src/app/main.ts` carries one reasoned `eslint-disable-next-line` for the debug build's test game. Tests: `tests/lint/rules.test.ts` "ESLint testing-file import ban".
- source_spec: `_bmad-output/implementation-artifacts/spec-9-6-offline-claims-through-sausage-catch.md`
  summary: After a refused start in `play` (`src/app/offline-offers-controller.ts`) the pressed button can be removed from the DOM and focus falls to the body (WCAG 2.4.3), and an identical consecutive refusal is not re-announced by the polite region. Call `focusRegion()` after such a refusal and clear the announcement before the redraw.
  evidence: Story 9.6 independent review, finding 15; `src/ui/OfflineOffers.tsx`.
  owner: story 10.6
  re-owned: owner decision 2026-12-26 (accessibility correct-course, `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-26-accessibility.md` P3/P4), from epic 10 to story 10.6: accessibility item routed to its story.
  resolved: Story 10.6 (2026-12-27): a refusal that removes the offer's button returns focus (`src/app/offline-offers-controller.test.ts` "sends the offer played from the dialog back to the dialog, and a refusal that removes the button too") and an identical refusal is a new message ("counts an identical refusal as a new message").
- source_spec: `_bmad-output/implementation-artifacts/spec-9-6-offline-claims-through-sausage-catch.md`
  summary: In `play`'s catch branch, if `miniGame.open` throws because another host session is open (a debug test game), the `endOfflineGame` dispatch looks like "the offer was taken away", closes the unrelated game and announces the offer changed. Track an `opened` flag so only a host this controller opened is closed. Debug builds only.
  evidence: Story 9.6 independent review, finding 16.
  owner: epic 10
  resolved: Story 10.5, 2026-12-27: `play` clears `held` before it ends the core session when the host will not open, so the store listener no longer takes it for "the offer was taken away" and does not close or announce over an unrelated game. Test "does not close a game it did not open when its own host will not open".
- source_spec: `_bmad-output/implementation-artifacts/spec-9-6-offline-claims-through-sausage-catch.md`
  summary: A before-you-go session left open across a settle that credited time is claimed later, and the boost then applies to the next absence; the offer text does not say so (`src/core/offline/settle.ts`, the boost session is kept through any settle). GDD says the boost is for the next absence only, so the behaviour is consistent; either say it in the offer wording or close boost sessions on a settle that credited time.
  evidence: Story 9.6 independent review, finding 17 and question 4.
  owner: epic 10
  resolved: Story 10.5, 2026-12-27: the before-you-go offer now says "It counts for your next absence only." (`boost` in the controller; tests in the "before-you-go offer" and dialog blocks). The claim's announcement already said "your next absence". The core is unchanged: the session is still kept through a settle.
- source_spec: `_bmad-output/implementation-artifacts/epic-9-retro-2026-12-25.md`
  summary: `src/app/customer-controller.ts` and `src/app/offline-offers-controller.ts` are one claim state machine written twice: both carry `refusal`, an `announcement`, the reset that stops an old refusal being read out at the next close, and the focus-back-to-region step; the offer controller adds a `claiming` re-entrancy flag. Stories 9.5 and 9.6 fixed the same bug classes separately (a settle before the claim overwriting the announcement, and a repeated identical announcement not re-read, WCAG 4.1.3): 9.5 findings 6 and 7 and 9.6 finding 11 were fixed; 9.6 finding 15 is still open (owner epic 10). Story 10.5's welcome-back screen is a third reader. Share one claim-flow helper (refusal, `claiming`, announcement reset, focus-back) when the shell is rebuilt, and delete the two copies.
  evidence: Epic 9 retrospective A2 and action 8 (`epic-9-retro-item-84`); both controllers carry the same `refusal = null` reset under the comment "an old refusal must not be read out at the next close".
  owner: owner decision
  re-owned: Story 10.5, 2026-12-27: the welcome-back dialog is built on the offers controller, so there is no third copy to delete; sharing the claim flow is a refactor of two controllers whose behaviour 10.5 keeps, and Story 10.6 builds the one shared focus helper the flow's last step needs. Not folded into this story's scope.
  re-owned: Story 10.6 (2026-12-27): not an acceptance criterion, and a refactor of two controllers whose behaviour this story changes (channels, cooldown text, focus). The shared piece this story needed, the focus helper, is built (`src/ui/focus.ts`). Recommended: keep two controllers until a third caller (Phase 2 mini-games) appears, then extract.
- source_spec: `_bmad-output/implementation-artifacts/epic-9-retro-2026-12-25.md`
  summary: The third clause of `epic-3-retro-item-22` ("add an inline script and style check before the proposed `_headers` goes live") has no evidence: there is no `public/` directory, `_headers` exists only under `docs/proposed-ci/`, and `scripts/check-release-bundle.mjs` has no inline-script or inline-style check. The item was moved to `done` on the release-bundle half alone (`scripts/integration.mjs` and `deploy.yaml` run `check-release-bundle.mjs dist`). Add the inline check before `_headers` goes live, or drop the clause.
  evidence: Post-epic 9 independent review, finding 1 (PR #103); `_bmad-output/implementation-artifacts/spec-post-epic-9-fixes.md` Implementation Notes F3.
  owner: unassigned
  resolved: fix cloudflare-pages-deploy (2026-12-30): the check exists. `scripts/check-release-bundle.mjs` fails any HTML file with a `<style>` block or a `<script>` without `src` (added in 45460c3, Story 10.8 review; tested in `tests/make/release-bundle.test.ts`), and `deploy.yaml` runs it on `dist` before `deploy.sh`. At runtime, `tests/e2e/csp.spec.ts` fails on a violation under the production CSP in the flows it drives, including inline styles a page sets after load, and ESLint bans `<style>` elements and style attributes written as text in `src/` for the rest.
- source_spec: `_bmad-output/implementation-artifacts/spec-9-1-customers-visit-and-are-announced.md`
  summary: The Story 9.1 As built note in `epics.md` omits two decisions the spec records: the customer-gap jitter (uniform 0.5 to 1.5 times `CUSTOMER_INTERVAL`, owner to confirm) and the WCAG 2.2.1 decision (Relaxed timing adjusts the stay and Dismiss turns it off). Optional enrichment of the note.
  evidence: Post-epic 9 independent review, finding 20 (PR #103).
  owner: story 10.5
  resolved: Story 10.5, 2026-12-27: the jitter was already in the note; the WCAG 2.2.1 decision (Relaxed timing adjusts the stay, Dismiss turns it off) is added to the Story 9.1 "As built" note in `epics.md`.

## Deferred from: Story 10.1 (2026-12-27)

- source_spec: `_bmad-output/implementation-artifacts/spec-10-1-shell-layout-and-store-hook.md`
  summary: A selector or component that throws during a store-driven re-render happens inside Preact's own render, outside the render guard, so `onBroken` does not run: the page keeps a half-updated tree and the runtime and autosave keep running. An error boundary around the shell that calls the guard's stop would close it.
  evidence: Blind Hunter, Story 10.1 build review; the shell's selectors (`ShareBar`, `ItemList`) are total today, so no failing case is shown yet.
  owner: story 10.2
  resolved: Story 10.2, 2026-12-27: `ShellBoundary` (`src/ui/ShellBoundary.tsx`) catches the throw, `routeShellError` (`src/app/game-failure.ts`) stops the game and shows the stopped alert, and `useGame` now redraws a component whose selector throws in the store listener, so the throw happens inside Preact's render instead of being reported as a listener error and leaving a stale screen (`src/ui/boundary.test.ts`, `game-failure.test.ts` "routeShellError").
- source_spec: `_bmad-output/implementation-artifacts/spec-10-1-shell-layout-and-store-hook.md`
  summary: No end-to-end test covers a module-level boot failure (an invalid config, `createWebPlatform` throwing), the Reload and Copy diagnostics buttons on the boot failure screen, or a runtime failure showing "The game has stopped" in a real browser. The `main.ts` wiring (`customer?.dispose()`, `offlineOffers?.dispose()`, the error listeners and `bootStarted`) is covered only through its extracted parts.
  evidence: Blind Hunter and Verification Gap, Story 10.1 build review; `main.ts` cannot be imported under vitest.
  owner: story 10.7
  resolved: Story 10.7 (2026-12-27), in part: `tests/e2e/failures.spec.ts` covers a failed boot (Reload and Copy diagnostics, the cause in the diagnostics, and no key naming a save in the copied text while a valid save sits in storage), a game stopped by a runtime failure (a clock that stops giving numbers; settings and export stay on the page, import is gone, Reload restarts) and a re-render that throws (the shell boundary). Not covered: a fault at module evaluation (an invalid config, `createWebPlatform` throwing), which a test cannot put into the compiled-in module without a hook in shipped code; a browser that refuses `localStorage` does not reach it either (the game shows the load-failed screen). Also not covered: the `main.ts` calls `customer?.dispose()` and `offlineOffers?.dispose()` and the window error listeners' wiring (the independent review's finding 7). Recorded as an owner decision (the entry below), recommended: accept (the same `showBootFailure` runs in the boot-chain case).
- source_spec: `_bmad-output/implementation-artifacts/spec-10-1-shell-layout-and-store-hook.md`
  summary: The share bar fill is a background colour only, so it disappears in Windows forced-colors mode; the numeric label still gives the value. Add a `forced-colors` rule.
  evidence: Blind Hunter, Story 10.1 build review.
  owner: story 10.6
  resolved: Story 10.6 (2026-12-27): a `forced-colors` rule gives the fill `Highlight` (`src/ui/a11y-css.test.ts`).


## Deferred from: post-Epic-9 region-1 balance fix (2026-12-27)

- source_spec: `_bmad-output/implementation-artifacts/spec-post-epic-9-balance.md`
  summary: `make lint unit` went from 123 s on `main` to about 150 s (soft budget 120 s). The new 20-seed checks (`src/sim/region-1-idle.test.ts`, `region-1-active.test.ts`, `region-1-baseline.test.ts`, `region-1-events-cost.test.ts`, about 15 to 40 s each in parallel workers) and `nightly-bands.test.ts` (13 s) are the done criteria of the fix, so they were not shrunk. Options: accept an exception, move the 20-seed checks to `make integration` (which has its own 120 s budget), or share runs between files.
  evidence: `docs/standards/testing.md` "Test-time budget"; ten slowest files are in the PR.
  owner: owner decision
- source_spec: `_bmad-output/implementation-artifacts/spec-post-epic-9-balance.md`
  summary: Nightly regression band design (P5, owner placeholders). (1) The region-time band is on the game clock, since the wall clock is the absences; the proposal says "region-1 completion time" without naming the clock. (2) `mixed` completes region 1 at the second return, 2,400 s game time on all five seeds, so its band (1,800 to 3,000 s) moves by whole sessions of 1,200 s, not smoothly. (3) End income is the last sample, which is after rival events and boosts, so it carries event timing: `longAbsence` seed 1 reads 452,257 per second against 173,992 to 195,026 on seeds 2 to 5, and the bands span 3.3x and 4.3x. A steadier end reading (income before events) would allow tighter bands. (4) A run on any other seed or with `--set` can leave a band by design.
  evidence: `src/sim/nightly-bands.test.ts` ranges; `npm run sim:nightly` on the fix; review findings (Blind Hunter 5 and 6, Edge Case Hunter 7 and 8).
  owner: story 12.4
  re-owned: Phase 2 epics (2026-12-31, `bmad-create-epics-and-stories`): from phase 2 to Story 12.4. Phase 2 test design sets the new bands on the Phase 2 config first (end income read before events); Story 12.4 builds them into the nightly run with the first-dimension target.
  re-owned by the Story 10.9 build to `owner decision`, for the owner (not an owner decision): read at the Phase 1 exit. `npm run sim:nightly` passes inside every band (`mixed` 2,400 s on all five seeds against 1,800 to 3,000; `longAbsence` 3,035 to 3,109 s against 2,270 to 3,890; end income `mixed` 698,625 to 1,388,860 against 523,000 to 1,740,000, `longAbsence` 173,992 to 452,257 against 130,000 to 566,000), and readings (1) to (4) still hold as built. Recommended: keep the bands as placeholders for Phase 1 and revisit their design (a steadier end reading) at Phase 2 balance. Accepting keeps the code. Detail in `_bmad-output/implementation-artifacts/phase-1-exit-report.md`.
  decided: owner, 2026-12-30 (PRD Phase 2 update, PR #126, open question 5; the agent's recommendation, taken at the owner's request): Phase 2 test design re-sets the bands on the Phase 2 config, reading end income before events.
  re-owned: owner, 2026-12-30 (PRD Phase 2 update, PR #126, open question 5; the agent's recommendation, taken at the owner's request), from owner decision to phase 2 (test design).
- source_spec: `_bmad-output/implementation-artifacts/spec-post-epic-9-balance.md`
  summary: At `CUSTOMER_CRITIC_BIG_MULTIPLIER` 3.5 the Food critic's lowest band (`bad`, fraction 0.4) scales to x1.8, under the free x2, so the bigger-reward floor makes it pay exactly the free reward; `ok` pays x2.2, `good` x2.6, `perfect` x3. The offer line reads "up to x3". If a bad score should still beat the free reward, the multiplier must be at least about 4.2 (x4.5 passes the harness with an `active` margin of 11 s over 3,600 s) or the free multiplier falls; that is owner-only (D34) for the free value.
  evidence: `tests/e2e/customers.spec.ts` "a finished Sausage Catch claims the bigger reward" (floor 2 instead of 2.28); fix probes on seeds 1 to 20.
  owner: owner decision
  note: the e2e test now asserts the exact multiplier of the announced band and that the boost pays more multiplier-seconds than the free reward; `src/sim/big-customers.test.ts` asserts it on the shipped config for every band (independent review, finding 1).
- source_spec: `_bmad-output/implementation-artifacts/spec-post-epic-9-balance.md`
  summary: The per-PR harness (`CI_SIM`) stays on seeds 1 to 5 and the 20-seed check runs only in `make unit`; the golden report holds seeds 1 to 5. Seeds 21 to 40 (not tuned on) pass the nominal bounds too (`active` 3,619 to 3,809 s, `idle` first win 1,709 to 1,786 s, events cost mean 1.19%, worst 3.40%), but the margins are 19 s and 14 s.
  evidence: holdout run in the fix PR.
  owner: unassigned
- source_spec: `_bmad-output/implementation-artifacts/spec-post-epic-9-balance.md`
  summary: `.github/workflows/nightly.yaml` line 18 still says the nightly job fails only on a stall, a non-finite state or a location won while away. It now also fails outside a regression band (exit 1). A comment-only change for the owner to make.
  evidence: Verification Gap and Blind Hunter findings; the agent's GitHub App cannot edit workflows.
  owner: owner decision
- source_spec: `_bmad-output/implementation-artifacts/spec-post-epic-9-balance.md`
  summary: `AGENTS.md` "Project commands" still calls the nightly offline profiles "report-only", but `npm run sim:nightly` now exits 1 outside a regression band (P5). Proposed wording for the owner: "inside regression bands (P5)". Agents do not edit `AGENTS.md`.
  evidence: independent review, finding 4c; orchestrator guidance Q4.
  owner: owner decision
- source_spec: `_bmad-output/implementation-artifacts/spec-10-1-shell-layout-and-store-hook.md`
  summary: With `font-family: system-ui, sans-serif` on `body`, the oversized-import e2e test (`tests/e2e/transfer.spec.ts`, a one-million-character textarea) timed out at 30 s on the Linux CI runner, against 1.3 s locally and on Windows. It passed on CI after commit 4c12a04, which removed that `font-family` and added `contain: layout paint` to the share bar track; which change mattered is unproven (the review reproduced no timeout on this VM with the font restored). Candidates: font fallback, `overflow-wrap: anywhere` on `main`, `font: inherit` on `textarea`, the share bar's `contain`. Finding it needs throwaway CI branches that toggle each alone, with repeats; the orchestrator judged that out of the story's scope. The same CI job printed nothing for about 24 minutes before ending (28 min in all). Mitigation in the story: Playwright `globalTimeout` of 10 minutes (`playwright.config.ts`); the workflow `timeout-minutes` proposal is in the PR under "Workflow changes needed".
  evidence: CI run 52040378977 on `4e1c308`, PR #108; changed in `4c12a04`, run 52044152733 passed; independent review, finding 6.
  owner: owner decision
- source_spec: `_bmad-output/implementation-artifacts/spec-10-1-shell-layout-and-store-hook.md`
  summary: After a core failure or a failed draw, the stopped alert shows but the rest of the page stays live: the shell, customer, offers, mini-game and import controls still render and still dispatch to a halted runtime, and the alert has no Reload button (the boot failure screen has one). Hide or disable the game controls when `problems.stopped`, and add a Reload button with the same pattern as `BootFailed`.
  evidence: independent review, finding 17; `src/ui/App.tsx`, `src/ui/Problems.tsx`.
  owner: story 10.2
  resolved: Story 10.2, 2026-12-27: while `problems.stopped`, `App` draws no shell, customer, offers, mini-game or import, and the alert has a Reload button (`src/ui/App.tsx`, `src/ui/Problems.tsx`; `src/ui/shell-failure.test.ts` "a halted game"). Export and the settings stay (owner to confirm).
- source_spec: `_bmad-output/implementation-artifacts/spec-10-1-shell-layout-and-store-hook.md`
  summary: `ul { list-style: none }` in `src/ui/app.css` drops list semantics in Safari with VoiceOver (Equipment, Locations, Customer types). Add `role="list"` or confirm in the screen-reader pass. The selected tab's 6 px underline and the focus outline share one colour (`--accent` and `--focus`), and `<section aria-label="Tabs">` repeats the tablist's name; give the focus ring its own colour and drop the redundant landmark label.
  evidence: independent review, findings 24 and 26. Story 10.5 independent review, finding 16, adds two more accessible-name repeats: the before-you-go play button appears twice with the same name (in the welcome-back dialog and in the Upgrades tab) and the welcome-back dialog's `aria-label="Welcome back"` duplicates its h2 (`aria-labelledby` is better).
  owner: story 10.6
  resolved: Story 10.6 (2026-12-27): every `<ul>` has `role="list"` (`src/ui/a11y-names.test.ts`), the focus ring has its own colour (`src/ui/a11y-css.test.ts`), the redundant Tabs landmark is gone, and the dialogs are named by their headings with `aria-labelledby` (`src/ui/a11y-names.test.ts`). The Play button of the before-you-go offer still appears in the dialog and in the Upgrades tab: each sits in a named region (the dialog, the Before you go section), so the names are distinguished by their context.

## Deferred from: Story 10.2 (2026-12-27)

- source_spec: `_bmad-output/implementation-artifacts/spec-10-2-play-screen-share-bar-and-rival-events.md`
  summary: The same message twice in a row (a second "You are clicking too fast", a second "Not enough Cash to buy Bun Tray", the same event starting twice) leaves a polite live region's text unchanged, so a screen reader stays silent the second time.
  evidence: Blind Hunter and Edge Case Hunter, Story 10.2 build review; `src/app/play-controller.ts` notes; Story 10.6's criterion "an identical consecutive message is announced again".
  owner: story 10.6
  resolved: Story 10.6 (2026-12-27): `src/app/play-controller.test.ts` "counts an identical refusal as a new message"; e2e "an identical consecutive message is announced again".
- source_spec: `_bmad-output/implementation-artifacts/spec-10-2-play-screen-share-bar-and-rival-events.md`
  summary: The play screen's always-present, mostly empty `section aria-label` regions ("Rival event", "Food critic boost", "Play messages", "Location status") add landmarks to the screen-reader landmark list. Only "Location status" needs to be a region (it takes focus after Move on); the others could be plain divs with `aria-live`.
  evidence: Blind Hunter, Story 10.2 build review; axe reports no violation. Decide in the screen-reader pass.
  owner: story 10.6
  resolved: Story 10.6 (2026-12-27): Play messages is a plain block, not a landmark; Rival event and Food critic boost stay regions because they hold the event and boost text while active; the empty Upgrade and Share message sections are gone.
- source_spec: `_bmad-output/implementation-artifacts/spec-10-2-play-screen-share-bar-and-rival-events.md`
  summary: A Bulk order's announced Cash is the income per second after the serve times the seconds, not what the core paid from the income before the serve; they differ only if the serve itself unlocks an achievement that lifts income. An exact figure needs the core to report what it paid (for example a `customerServed` outbox event with the Cash).
  evidence: Blind, Edge Case and Verification Gap reviews; `cashFor` in `src/app/main.ts`; Spec Change Log 5.
  owner: owner decision
  resolved: PR #162 (2027-01-01) measures both Bulk order grants in the shell with the settled transaction delta, without an outbox event. The 25th-serve and £1m claim cases in `src/app/customer-controller.test.ts` and the family-unlock case in `tests/e2e/play.spec.ts` pin the receipts.
- source_spec: `_bmad-output/implementation-artifacts/spec-10-2-play-screen-share-bar-and-rival-events.md`
  summary: A game loaded with a location already won shows the Move on button but no message in the "Location status" live region (every live region starts empty). The button names the next location.
  evidence: Edge Case Hunter, Story 10.2 build review (finding 1).
  owner: story 10.5
  resolved: Story 10.5, 2026-12-27: `LocationStatus` states a win the game loaded with as plain text (`wonNote` in `src/ui/play.ts`), outside the live region, which stays mounted empty. Test "states a win the game loaded with as plain text, and keeps the live region empty" in `src/ui/play.test.ts`. A last location won at load is the end-of-slice dialog's job as well.
- source_spec: `_bmad-output/implementation-artifacts/spec-10-2-play-screen-share-bar-and-rival-events.md`
  summary: `onBuy` and `onMoveOn` in `src/app/play-controller.ts` have untested branches (`noNext`, the generic "Move on did not happen", `NOT_COUNTED`), and `onBuy` words `maxed`, `capped` and `notUnlocked` all as "could not be bought". Test the branches; the wording is fine.
  evidence: independent review, finding 20.
  owner: story 10.6
  resolved: Story 10.6 (2026-12-27): `src/app/play-controller.test.ts` "words the branches of Move on and Buy that no test reached".
- source_spec: `_bmad-output/implementation-artifacts/spec-10-2-play-screen-share-bar-and-rival-events.md`
  summary: The event counter `<progress>` (`src/ui/app.css`, `.event-details progress`) has no `accent-color`, so its fill-to-track contrast against WCAG 1.4.11 (3:1) is unchecked and rests on the browser default. Set an accent colour from the 7:1 palette and check it in the contrast pass. The agent cannot measure a rendering it has not seen.
  evidence: independent review, finding 21 and question 4.
  owner: story 10.6
  resolved: Story 10.6 (2026-12-27): `accent-color: var(--accent)`, the page's 7:1 blue (`src/ui/a11y-css.test.ts`). Measuring the rendered fill against the track is on the owner's checklist.
- source_spec: `_bmad-output/implementation-artifacts/spec-10-2-play-screen-share-bar-and-rival-events.md`
  summary: No browser test forces a store-driven throw (a selector that throws on a publish) to show the stopped alert and its Reload button. The unit tests cover the boundary, `routeShellError` and `App`; the e2e build has no hook to inject a throwing selector. Story 10.7's end-to-end pass should add one, or record why it cannot.
  evidence: independent review, finding 23; Story 10.1 e2e coverage gap.
  owner: story 10.7
  resolved: Story 10.7 (2026-12-27): no hook was needed. `tests/e2e/failures.spec.ts` "a re-render that throws stops the game and says so, and Reload brings it back" replaces the `data` setter of `CharacterData` so a text write inside `.play-screen` throws; Preact's render then reaches `ShellBoundary` and the stopped alert shows. A mutant that gives `ShellBoundary` a no-op `onError` fails it.

- source_spec: `_bmad-output/implementation-artifacts/spec-10-3-tabs-for-phase-1-features.md`
  summary: A purchase that reaches the top level (a dividend at its cap, Night Shift, a Franchise upgrade) removes the button that held focus, so focus falls to the page. Move on has `focusStatus`; the tabs need the shared focus-return helper. Also: `focusRegion('beforeYouGo')` falls back to the offers region when the Upgrades tab is not open (`src/app/main.ts`), untested; and the import preview's `focusOnMount` pulls focus when the Settings tab is reopened with a preview showing.
  evidence: Story 10.3 build review (Blind Hunter, Edge Case Hunter, Verification Gap).
  owner: story 10.6
  resolved: Story 10.6 (2026-12-27): the tab panel takes focus when a purchase reaches its top level (`src/app/play-controller.test.ts` "puts focus on the tab panel when Night Shift reaches its top level"; e2e purchaseMaxed), the `beforeYouGo` fallback is the table's row (`src/ui/focus.test.ts` "falls along the row"), and the import preview takes focus only when it is entered.
- source_spec: `_bmad-output/implementation-artifacts/spec-10-3-tabs-for-phase-1-features.md`
  summary: `upgradeNote` and `sharesNote` stay set until the next purchase, so reopening the Upgrades or Shares tab mounts the live region already holding an old message, and an identical refusal twice is not re-announced. The empty `Upgrade messages` and `Share messages` sections and the repeated section label and heading add landmarks.
  evidence: Story 10.3 build review (Blind Hunter, Edge Case Hunter).
  owner: story 10.6
  resolved: Story 10.6 (2026-12-27): purchases are spoken through the play region above the tabs; the tabs show their last message as plain text, and the empty landmarks are gone (e2e "a screen that changes tabs does not announce a stale message").
- source_spec: `_bmad-output/implementation-artifacts/spec-10-3-tabs-for-phase-1-features.md`
  summary: No browser test draws the settings sections on the page for a halted game or a failed load (the case with no tab); the fake-DOM tests in `src/ui/settings-tab.test.ts` cover it.
  evidence: Story 10.3 build review (Blind Hunter).
  owner: story 10.7
  resolved: Story 10.7 (2026-12-27): `tests/e2e/failures.spec.ts` "a core failure stops the game ..." (settings and export on the page, no import control) and "a failed load keeps the settings working on the page, and passes axe" (a setting changes and is stored). A mutant that drops the page-level settings parts fails both.
- source_spec: `_bmad-output/implementation-artifacts/spec-10-3-tabs-for-phase-1-features.md`
  summary: Only the selected tab panel is mounted, so text pasted into the import box, a chosen file and the settings, export and import notices vanish when the player changes tab; the "Importing" status and the failure notices exist only while Settings is open. The import box is a textarea with `defaultValue`. Keep the typed text in the transfer controller, focus the preview only on entering it (not on every reopen), and put the notices in a polite region that is always mounted. Related: the Settings content sits inside `ShellBoundary`, so a throw there stops the game and redraws the same throwing component outside a boundary.
  evidence: Story 10.3 independent review, finding 19 (Blind Hunter, Edge Case Hunter).
  owner: owner decision
  note: the boundary case (a Settings component that throws) goes to story 10.7's store-driven throw test.
  re-owned: Story 10.6 (2026-12-27): resolved here: the preview focuses only on entry, and the export and import status regions are always mounted within the Settings tab. Not resolved: text typed into the import box but not checked is lost when the tab changes, and a throw in the Settings content stops the game (that goes to Story 10.7's store-driven throw test, as the note says). Neither is an acceptance criterion. Recommended: keep the typed text in the transfer controller in a later accessibility follow-up.
- source_spec: `_bmad-output/implementation-artifacts/spec-10-3-tabs-for-phase-1-features.md`
  summary: A player who never opens the Upgrades tab never sees the before-you-go offer, and the tab bar has no cue (a badge or text) that something waits there. The 10.3 criterion puts the panel in the Upgrades tab, so this is not a conflict; the welcome-back dialog of story 10.5 also offers the claim.
  evidence: Story 10.3 independent review, finding 20.
  owner: owner decision
  re-owned: Story 10.5, 2026-12-27: the welcome-back dialog offers the boost on every return; the tab-bar cue goes with the entry above to Story 10.6.
  re-owned: Story 10.6 (2026-12-27): see the entry above on the tab-bar cue: not an acceptance criterion, and it changes the tab names the e2e suite asserts. Recommended: keep as built.
- source_spec: `_bmad-output/implementation-artifacts/spec-10-3-tabs-for-phase-1-features.md`
  summary: After the final location of a region is won the Dividends list can be empty and says "Win a location and move on", and the Map says "the last location of the region"; the core never moves on from the last location. Both texts should depend on the end-of-slice state.
  evidence: Story 10.3 independent review, finding 21.
  owner: story 10.5
  resolved: Story 10.5, 2026-12-27: the Map reads "Current, won: the region is complete" and an empty Dividends list reads "No dividends to show ... there is no next location to move on to" once `endOfSlice` is set (`src/ui/MapTab.tsx`, `src/ui/UpgradesTab.tsx`; tests in `src/ui/tab-panels.test.ts`; the Map test's expected text changed, listed in the PR). The entry's premise, an empty Dividends list at the end of the slice, cannot happen in region 1: four conquered locations hold dividends, so the empty-state text and its test (`src/ui/tab-panels.test.ts`, conquered empty) cover a state region 1 cannot reach; the branch stays for a region with fewer locations.
- source_spec: `_bmad-output/implementation-artifacts/spec-10-3-tabs-for-phase-1-features.md`
  summary: `list-style: none` on `.location-list`, `.map-tiles` and other lists drops list semantics in Safari with VoiceOver. Add `role="list"` to them in the screen-reader pass. The same holds for `.dialog ul { list-style: none }` in `src/ui/app.css` and the lines list of `src/ui/WelcomeBack.tsx` (Story 10.5 independent review, finding 15).
  evidence: Story 10.3 independent review, finding 22.
  owner: story 10.6
  resolved: Story 10.6 (2026-12-27): every `<ul>` has `role="list"` (`src/ui/a11y-names.test.ts`).
- source_spec: `_bmad-output/implementation-artifacts/spec-10-3-tabs-for-phase-1-features.md`
  summary: `focusRegion('beforeYouGo')` in `src/app/main.ts` falls back to the offers region when the Upgrades tab is not open, but that region no longer holds the offer. The fallback should focus the tab panel, and a test should cover it (the earlier entry on the same function is owned by story 10.6 too).
  evidence: Story 10.3 independent review, finding 23.
  owner: story 10.6
  resolved: Story 10.6 (2026-12-27): the focus table's `beforeYouGoClosed` row falls to the tab panel, then the offers region (`src/ui/focus.test.ts` "falls along the row when the first target is absent").
- source_spec: `_bmad-output/implementation-artifacts/spec-10-4-keyboard-play.md`
  summary: Click Grill Master takes focus when the shell first mounts, so a screen reader starts on the button and skips the page heading and the share bar. The screen-reader pass should judge it, and whether the first announcement should name the game. A shared focus helper (Story 10.6) may also want to own this first focus.
  evidence: Story 10.4 build; the GDD (Controls and Input) says "Grill Master is focused by default on the Map tab".
  owner: owner decision
  re-owned: Story 10.6 (2026-12-27): whether the first focus should be on the button or on the page heading is a judgement the owner makes with a screen reader (OD4). The button stays the first focus (GDD, Controls and Input); it goes through the same helper's target table (`play`).
- source_spec: `_bmad-output/implementation-artifacts/spec-10-4-keyboard-play.md`
  summary: The digit keys count rows from 1 to 9, and region 1 has five (Grill Master and four items), so a later region with more than nine rows leaves the rest reachable only by Tab or a pointer. Nothing in Phase 1 needs more. The story that first adds such a region also adds an `ItemList` assertion with more than nine rows (the cap `row < 9` and `Math.min(rows.length, 9)` survive a `< 10` mutant while a region has five rows).
  evidence: Story 10.4 build; AC 1 names digits 1 to 9.
  owner: phase 3
  re-owned: Phase 2 epics (2026-12-31, `bmad-create-epics-and-stories`): from phase 2 to phase 3. Phase 2's longest list is nine rows (Grill Master and items 1 to 8), which Story 11.4 covers with digits 1 to 9; the first region with more than nine rows is a Phase 3 region, whose story adds the assertion.
- source_spec: `_bmad-output/implementation-artifacts/spec-10-4-keyboard-play.md`
  summary: The digit and `B` shortcuts match `event.key`, so a keyboard whose unshifted top row is not digits (AZERTY) or whose `B` key types another script cannot use them without Shift or at all. Matching `event.code` (`Digit1` to `Digit9`, `KeyB`) would fix the shell's keys and the mini-game's (`src/ui/input/keys.ts` has the same limit); Tab, Space and Enter always work, so nothing is unreachable (WCAG 2.1.1).
  evidence: Story 10.4 build review, Blind Hunter and Edge Case Hunter; AC 1 names the digits 1 to 9 and the key `B`.
  owner: owner decision
  re-owned: Story 10.6 (2026-12-27): not an acceptance criterion, and matching `event.code` changes the key rule that Story 10.4's first criterion names (the digits 1 to 9 and `B`). Tab, Space and Enter always work, so nothing is unreachable (2.1.1). Recommended: keep as built unless a player on an AZERTY keyboard asks.
- source_spec: `_bmad-output/implementation-artifacts/spec-10-4-keyboard-play.md`
  summary: A held Enter on a focused Buy button repeats the browser's click natively and buys until Cash runs out, as a held Enter does on Grill Master (there the core's bucket bounds it). A digit or `B` is guarded (a held one acts once), a Buy button is not. Decide whether a repeated keydown on a Buy button is ignored (WCAG 2.1.1 is met either way: the click works by Space, Enter, digit and pointer).
  evidence: Story 10.4 independent review, finding 5 and question 1. Recommended: keep the native repeat; only Cash bounds it.
  owner: owner decision
- source_spec: `_bmad-output/implementation-artifacts/spec-10-4-keyboard-play.md`
  summary: A welcome-back dialog drawn inside `.play-area` would let the digits and `B` act behind it, because `handlePlayKey` treats everything in the play area as playable. Story 10.5 renders its dialog outside `.play-area`, or `handlePlayKey` learns to ignore targets inside `dialog, [role=dialog], [aria-modal=true]`, with a test.
  evidence: Story 10.4 independent review, finding 19 (Edge Case Hunter).
  owner: story 10.5
  resolved: Story 10.5, 2026-12-27: both dialogs are drawn by `Shell` before `.play-area` and outside it, so `handlePlayKey` never sees a key from one. Tests "leaves the digits and B to the page: pressed in the dialog, they buy and cycle nothing" (`src/ui/welcome-back.test.ts`), "comes before the play area and is outside it, so the digits and B never act behind it" (`src/ui/end-of-slice.test.ts`) and the e2e digit tests. `handlePlayKey` itself has no dialog guard: placement is the guard.

## Deferred from: Story 10.5 (2026-12-27)

- source_spec: `_bmad-output/implementation-artifacts/spec-10-5-welcome-back-and-end-of-slice-screens.md`
  summary: A dialog takes focus when it mounts, whatever else has it. A settle that lands while a mini-game is open (a debug test game; a customer's game is closed by the settle) would move focus from the game to the welcome-back dialog. The same happens from a text field, select or file input (a win or wake-up settle while the player is typing in Settings or importing a save). The screen-reader pass should decide whether the dialog should wait, or announce without taking focus, when a host is open.
  evidence: Story 10.5 build (`focusOnShow` in `src/ui/WelcomeBack.tsx` and `src/ui/EndOfSlice.tsx`).
  owner: story 10.6
  resolved: Story 10.6 (2026-12-27): a dialog takes focus only when it is free: not from a text field, a list or file input, or an open mini-game (`focusIsFree`: `src/ui/focus.test.ts`; e2e "a welcome-back dialog does not take focus from a text field"); its arrival is announced politely instead.
- source_spec: `_bmad-output/implementation-artifacts/spec-10-5-welcome-back-and-end-of-slice-screens.md`
  summary: Both dialogs are non-modal `role="dialog"` regions that take focus and rely on the focus move to be read; the end-of-slice dialog has no live region, and its "Achievement unlocked" line exists only in the dialog. A screen reader may read only the dialog's name, or switch to a forms mode, and the arrival announcement in the Offline offers region plus the focus move may be read twice (owner-to-confirm 12; the owner checks this by hand in the story 10.6 pass, OD4). The screen-reader pass should judge the role (dialog, region or alertdialog) and whether the end-of-slice text, and the achievement unlock, need a polite announcement.
  evidence: Story 10.5 build review (Blind Hunter findings 7 and 14); no agent can run a screen reader (OD4).
  owner: owner decision
  re-owned: Story 10.6 (2026-12-27): the code part is resolved: the end-of-slice unlock is announced through the achievements region (`src/app/play-controller.test.ts`), and the dialogs are named by their headings. Whether a screen reader reads the dialog, the arrival announcement and the focus move twice, and which role suits best, only the owner can judge with a screen reader (OD4, PR checklist).

- source_spec: `_bmad-output/implementation-artifacts/spec-10-6-accessibility-pass.md`
  summary: The manual screen-reader pass (NVDA with Firefox, or VoiceOver with Safari) over every screen and the debug panel, and the UI-checklist ticks that need a human: how the live regions, the two dialogs' roles and arrival announcements, list semantics, the first focus on Click Grill Master, the spoken figures under Scientific and Logarithmic, Sausage Catch's cues and the Timing radio group read; contrast of the event counter's fill; Windows forced-colors mode.
  evidence: Story 10.6 acceptance criterion "a manual screen-reader pass"; OD4: an agent cannot run a screen reader. The PR carries the checklist, unticked.
  owner: owner decision

- source_spec: `_bmad-output/implementation-artifacts/spec-10-6-accessibility-pass.md`
  summary: The welcome-back lines and the offer texts built in `src/app/offline-offers-controller.ts` print Cash and Shares through the written form (`formatCash`), so under Scientific or Logarithmic a screen reader reads `1.23e45` letter by letter there. Components and the play and Bulk order announcements use the spoken form (`formatSpoken`).
  evidence: Story 10.6 build review (Blind Hunter and Verification Gap); those strings are both the visible text and the announcement, so a spoken twin changes what a sighted player sees.
  owner: owner decision

- source_spec: `_bmad-output/implementation-artifacts/spec-10-6-accessibility-pass.md`
  summary: `tests/e2e/play.spec.ts` "a click pays, shows its value, and an ignored click shows feedback and says so" depends on 50 clicks finishing before the click bucket refills: if the loop is slow the last click counts and the "Too fast" feedback is not the one on screen. It failed once on the `test-windows` job of PR #113 (first CI run on 039fa6c, portrait-phone; the rerun on 1f075a0 passed). Locally, portrait-phone only, under 10 workers: this tree failed 15 of 160 runs and the Story 10.5 tree 6 of 120 (both zero on desktop and at 6 to 8 workers), so it is a load-dependent flake that this story made somewhat likelier.
  evidence: Story 10.6 CI. The same assertion text has not changed. A 50-click loop takes about 20 ms against 16 ms before this story (8 against 6 ms once warm), because each ignored click now replaces the live region's node so that an identical message is announced again (AC 3). Not a property or randomised test; recorded as a flaky e2e for TEA test review, not fixed by loosening the assertion.
  owner: owner decision
  resolved: Story 10.6 (2026-12-27): the second Windows run failed on the same case (desktop), so the case was changed at its root: the loop stops at the first ignored click instead of always running fifty, so a slow run can no longer end on a click that counted. The assertions are the same (the Too fast feedback, the message, the cap bound on counted clicks); under 10 workers 120 of 120 runs passed against about 5 to 10% failing before.

- source_spec: `_bmad-output/implementation-artifacts/spec-10-6-accessibility-pass.md`
  summary: The reflow runs (`tests/e2e/reflow.spec.ts`) do not cover the import preview, Show save text, the Problems alert, Sausage Catch paused and result, an active rival event or the boost panel, and `src/ui/a11y-css.test.ts` proves `forced-colors`, `accent-color`, `--focus` and `.visually-hidden` by reading the CSS source. Add those screens to the reflow runs, and a `page.emulateMedia({ forcedColors: 'active' })` case that checks computed styles.
  evidence: Story 10.6 independent review, finding 21.
  owner: story 10.7
  resolved: Story 10.7 (2026-12-27): `reflow.spec.ts` gains, in each of the three modes, "Show save text, the import preview and the Problems alert fit", "Sausage Catch paused and a finished game fit" (Sausage Catch paused, and the finished game's result is the fixture `tapGame` result, not Sausage Catch's: Sausage Catch's own result screen, with its Burnt label at 320 px, is not covered, see the Story 10.7 entry on it below) and "a rival event and a Food critic boost fit" (mutants that widen the import preview, the Paused group and the boost panel fail them), and `accessibility.spec.ts` "forced colors" reads the computed fill, `forced-color-adjust` and the focus ring with `emulateMedia({ forcedColors: 'active' })`. Not added: `accent-color` of the event `<progress>` and the `.visually-hidden` clip stay source-read in `src/ui/a11y-css.test.ts`; the rendered progress contrast is on the owner's checklist.

- source_spec: `_bmad-output/implementation-artifacts/spec-10-6-accessibility-pass.md`
  summary: `src/app/play-controller.ts` says "You are clicking too fast..." again on every ignored click, and a held Enter at the cap queues one per key repeat in a screen reader. The criterion says an identical message is announced again, so this is as built; whether a burst should be coalesced to one message (as Sausage Catch's cues are) is the owner's call. Recommended: keep as built. `tests/e2e/keyboard.spec.ts` asserts the text appears once, not how often it is announced.
  evidence: Story 10.6 independent review, finding 22 and question 2.
  owner: owner decision

- source_spec: `_bmad-output/implementation-artifacts/spec-10-6-accessibility-pass.md`
  summary: `src/app/offline-offers-controller.ts` redraws once a second for the whole of any mini-game cooldown (the wait text ticks), even when no offer is on the page. Unmeasured: Story 10.8 should look at it with the other costs of this story (unit 3 m 02 s, e2e 5.0 min, integration 5 m 20 s).
  evidence: Story 10.6 independent review, finding 23.
  owner: story 10.8
  resolved: Story 10.8 (2026-12-27): measured, not changed. The 10 minute run has two 180 s cooldowns after Sausage Catch, so about 360 once-a-second redraws, and the whole run holds 35,822 frames with 6 intervals over 50 ms, none that can be told from the long tasks at the times below, so a once-a-second cost is not distinguishable at this resolution and shows no sign of cost (the long tasks are at 13.6 s, 198.4 s and 460.6 s; see the new entry on buys below). A redraw that cost enough to matter would show as hundreds of slow frames. The controller cannot tell whether an offer is on the page (the Before you go panel is in the Upgrades tab and the welcome-back dialog is in the shell), so a smarter redraw would need the tab as an input; not warranted by the measurement. Test: the run's frame verdict and its 'Worst long tasks' line (`tests/perf/perf.spec.ts`).

- source_spec: `_bmad-output/implementation-artifacts/spec-10-6-accessibility-pass.md`
  summary: The cooldown wording is built in three places (`cooldownText` in `src/app/customer-controller.ts`, `waitText` in `src/app/offline-offers-controller.ts`, and an older copy near line 104 of the latter), and `src/app/diagnostics.ts` and `src/app/transfer-controller.ts` keep their own `noticeSeq` instead of `createChannel`. Join them in one helper when next touched.
  evidence: Story 10.6 independent review, finding 24.
  owner: unassigned

- source_spec: `_bmad-output/implementation-artifacts/spec-10-6-accessibility-pass.md`
  summary: `src/ui/tab-panels.test.ts` "names a hidden achievement once it is unlocked, and only that one" failed once in a parallel run of `src/ui` and `src/minigames` (the failure text was not captured) and passed in the three runs that followed. Flaky until shown otherwise: TEA test review should look at its use of `flush`.
  evidence: Story 10.6 fix pass, one failed run; the case was not rerun until green, only re-run three times to see whether it recurs.
  owner: unassigned

- source_spec: `_bmad-output/implementation-artifacts/spec-10-6-accessibility-pass.md`
  summary: The end-of-slice dialog's `focusOnShow` guard (`focusIsFree`, "the end-of-slice dialog's `focusOnShow` guard") has no case of its own: the helper is unit-tested and the welcome-back dialog has the e2e case (a text field keeps focus), but nothing opens the end-of-slice dialog while a field is focused.
  evidence: Story 10.6 build review, row 25 of the Review Triage Log.
  owner: story 10.7
  resolved: Story 10.7 (2026-12-27): `tests/e2e/end-of-slice.spec.ts` "does not take focus from a text field the player is typing in" (Enter in the debug panel's Level field wins the last location, and the dialog opens with focus still in the field). A mutant that drops the `focusIsFree` guard fails it.

- source_spec: `_bmad-output/implementation-artifacts/spec-10-7-end-to-end-accessibility-and-ci.md`
  summary: No browser test covers a fault at module evaluation in `src/app/main.ts` (an invalid config, `createWebPlatform` throwing, the window `error` listener's `showBootFailure` before `bootStarted`), nor the `customer?.dispose()` and `offlineOffers?.dispose()` calls or the rest of the listener wiring (the remainder of the Story 10.1 boot entry). The compiled-in config and platform cannot be corrupted from a test without a hook in shipped code, and a browser that refuses `localStorage` reaches the load-failed screen instead. The same `showBootFailure` is covered through the boot chain.
  evidence: Story 10.7 build; remainder of the Story 10.1 entry about module-level boot failure.
  owner: owner decision
  note: recommended: accept as is. A shipped test hook would add code to the release build for one path that the boot-chain case already exercises.

- source_spec: `_bmad-output/implementation-artifacts/spec-10-7-end-to-end-accessibility-and-ci.md`
  summary: Sausage Catch's own result screen (the finished game's result with its Burnt label) has no reflow case at 320 px and no axe scan: `reflow.spec.ts` and `axe.spec.ts` cover Sausage Catch paused, and the finished-game reflow case uses the fixture `tapGame` result. Playing Sausage Catch to its result needs moving sausages caught by script, and a contrast scan of a moving frame is unstable.
  evidence: Story 10.7 independent review, finding 7 and question 3.
  owner: owner decision
  note: recommended: accept as is for Phase 1 and put the result screen on the owner's checklist (Burnt label at 320 px, contrast); a test would need a seeded finished game result without a shipped hook. Accepting keeps the code as it is.

- source_spec: `_bmad-output/implementation-artifacts/spec-10-7-end-to-end-accessibility-and-ci.md`
  summary: CI time. The `integration` job took 6 m 41 s on a 10-minute `timeout-minutes` (`.github/workflows/ci.yaml`), and the e2e `globalTimeout` is 10 minutes (`playwright.config.ts`), so the job limit fires first. This story added 27 cases per project (about 25 to 30 s of wall time). Raise the job's `timeout-minutes` from 10 to 15 (the complete proposed `ci.yaml` is in PR #114's "Workflow changes needed"), or trim time with desktop-only journey and failure specs. `axe.spec.ts` tab scans partly repeat `tabs.spec.ts` (under 1 s each).
  evidence: Story 10.7 independent review, finding 12 and question 4.
  owner: owner decision
  note: recommended: raise `timeout-minutes` to 15 now and let Story 10.8 (performance and test time) decide on `globalTimeout` and any desktop-only split. Accepting changes the workflow (owner's edit), not the code in this PR.

- source_spec: `_bmad-output/implementation-artifacts/spec-10-7-end-to-end-accessibility-and-ci.md`
  summary: `tests/make/targets.test.ts` fakes `npm run test:e2e` by a shim keyed on that literal string, and nothing pins the `test:e2e` script in `package.json` to `playwright test`, so repointing it would not fail a test. Existing code, not changed by this story.
  evidence: Story 10.7 independent review, finding 13.
  owner: unassigned

- source_spec: `_bmad-output/implementation-artifacts/spec-10-8-performance-and-bundle-gates.md`
  summary: In the 10 minute `npm run perf` run three main-thread stalls of 280 to 490 ms (4x CPU) sit within a second of a purchase (long tasks at 198.4 s of 387 ms and at 460.6 s of 281 ms and 490 ms, frames of 400 and 783 ms), and one of 676 ms at 13.6 s when Sausage Catch first opened (no driver action recorded, the click was not noted). About 100 ms unthrottled, so under the frame target's 95% but visible as a freeze. The resolve and fix run (2026-12-27, after the review patches) saw a different and worse cluster: four long tasks of 455 to 1,342 ms between 81.4 s and 84.6 s (one within a second of a purchase, the others of no recorded action), a worst frame of 1,700 ms, and nothing else over 50 ms in the session (4 intervals over 50 ms in all; the first full run's stalls near 198 s and 460 s did not recur). The run still passed (99.9%). So the stalls move between runs and are not attributed: a purchase that crosses an unlock or an achievement, or the first draw of a new row, are the guesses.
  evidence: Story 10.8 build, `reports/perf.md` "Worst long tasks" and "Worst frames" lines of the full run on 2026-12-27 (35,822 frames, 99.8% at 20 ms or less, 6 intervals over 50 ms).
  owner: owner decision

- source_spec: `_bmad-output/implementation-artifacts/spec-10-8-performance-and-bundle-gates.md`
  summary: The size gate is optimistic and narrow. It gzips at level 9 (about 1% under a host's level 6) and sums only `.js`, `.mjs`, `.cjs` and `.css`, so a `.json`, `.wasm`, `.woff2` or `.svg` in a build escapes it (none is in the build today). At 71,985 of 150,000 bytes it is immaterial now; a test mutating level 9 to 1 survives because the fixtures are random text.
  evidence: Story 10.8 independent review, finding 21.
  owner: owner decision
  note: recommended: keep as built; widen the filter when a font, wasm or data file is first shipped. Accepting keeps the code.

- source_spec: `_bmad-output/implementation-artifacts/spec-10-8-performance-and-bundle-gates.md`
  summary: What the 10 minute session does not cover: the driver never reaches Move on (a location is not won in 10 minutes, `moveOns` 0), so a location change and the end-of-slice draws are unmeasured, and the driver's own 100 ms timer cost counts as frame cost (conservative). The session's save is one mid-game save left 2 hours before.
  evidence: Story 10.8 independent review, finding 22 and question 5.
  owner: owner decision
  note: recommended: accept for Phase 1 and cover a late-region save and Move on in the Story 10.9 exit verification or the owner's iPhone SE check. Accepting keeps the code.
  note: Story 10.9 (2026-12-27): the exit verification cannot measure it (the agent has no phone, and a late-region save plus Move on is a manual run); it is owner checklist item O3 in `_bmad-output/implementation-artifacts/phase-1-exit-report.md`. Stays `owner decision`.
- source_spec: `_bmad-output/implementation-artifacts/spec-10-9-phase-1-exit-verification.md`
  summary: No test checks that the GDD's constants tables, the architecture's numbers and `src/data/balance.ts` agree. The Story 10.9 build compared the 52 constants the GDD tables name by a one-off script and found them equal; a check that parses the tables would catch a stale value after the next balance change.
  evidence: Story 10.9 build review (Blind Hunter, AC 5 met by assertion); the one-off comparison is described in `phase-1-exit-report.md` section 7.
  owner: unassigned
- source_spec: `_bmad-output/implementation-artifacts/spec-10-9-phase-1-exit-verification.md`
  summary: `src/sim/phase-1-exit.test.ts` hard-codes its profile names (`idle`, `active`, `baseline`, `activeHeld`) and seeds 1 to 5 instead of importing `CI_SIM` from `scripts/ci-sim-args.mjs`, so a change to the CI set does not move the exit test with it. The profile list is pinned at `tests/make/nightly.test.ts:15` and the seeds by the golden fixture, so a drift is caught elsewhere, but not in the exit test itself.
  evidence: Story 10.9 independent review (bmad-code-review), finding 15.
  owner: unassigned
  note: recommended: import the constant when the exit test is next touched (a `.mjs` import from `src/sim` needs a lint check first). Accepting keeps the code.
- source_spec: `_bmad-output/implementation-artifacts/spec-post-epic-10-fixes.md`
  summary: `docs/standards/testing.md` still describes the nightly `mixed` and `longAbsence` profiles as "report-only" (the Story 9.1, 9.2 and 9.5 history paragraphs, lines 73, 75 and 77), although the region-1 balance fix gave them regression bands outside which `npm run sim:nightly` exits 1. Its `npm run perf` paragraph (line 117) says a scheduled job is only proposed in the Story 10.8 PR, but `.github/workflows/perf.yaml` now exists (PR #117). The post-epic fix list covered AGENTS.md, not this standard, and `nightly.yaml` lines 17-18 carry the same stale comment (an owner action in PR #118).
  evidence: Post-epic 10 independent review (bmad-code-review), finding 3; `grep -n 'report-only' docs/standards/testing.md`.
  owner: owner decision
  note: recommended: correct the four lines in the next docs change the owner approves (the standard is owner-owned process text). Accepting changes documentation only.
- source_spec: `_bmad-output/implementation-artifacts/phase-1-exit-report.md`
  summary: The last stretch of share before a win is slow. In the owner's playthrough (2026-12-28) the last 90 to 100% of the share bar felt hard and was skipped with the debug panel's 600 s skip a few times. Measured on the shipped config: a location is won at `WIN_THRESHOLD` 0.95, share is `you / (you + rival)`, so 90% to 95% means doubling income relative to the rival (9x to 19x) while the rival keeps growing, and the bar moves about five times slower per doubling at 95% than at 50%. The 90% to win stretch is 153, 198, 494 and 587 s of the four `active` locations (33 to 45% of each) and 371, 409 and 840 s of the first three `idle` locations. The bar shows raw share and does not mark the win at 95%, so a player cannot see that the target is 95 rather than 100.
  evidence: `phase-1-exit-report.md` section 8, "Owner's playthrough report"; agent measurement 2026-12-28 on main `c99f474`, seeds 1 to 5, payback bot with share read at each decision (one-off script, not committed).
  owner: fix share-bar-win-marker
  note: options measured on seeds 1 to 5, `active` (`idle` in brackets); "last 5 points" is the time from `WIN_THRESHOLD - 0.05` to the win in locations 1 to 4. (a) Shipped, 0.95: region 3,697 to 3,802 s; last 5 points 153, 198, 494, 587 s (371, 409, 840 s). (b) `WIN_THRESHOLD` 0.90 with `RIVAL_REGION_BASE` x19/9 (95): region 3,734 to 3,802 s; last 5 points 92, 129, 301, 173 s (253, 338, 605 s). (c) `WIN_THRESHOLD` 0.80 with `RIVAL_REGION_BASE` x19/4 (213.75): region 3,709 to 3,802 s; last 5 points 77, 56, 286, 90 s (135, 49, 96 s). Raising the base by `T/(1-T)` over 19 keeps the income a win needs, so win times hold and only the bar's shape changes. (d) Interface only: mark the win line on the bar, or show the income the win needs; pacing unchanged.
  note: recommended: (c) plus the win marker from (d), through `bmad-correct-course` before the Phase 2 stories are written, because regions 2 and 3 are tuned on these constants. D34 asks for before and after numbers over seeds 1 to 20 and every harness target (dividend band, `move-on-delay`, events cost, nightly bands, golden); only region time and the tail were checked here. Dominance's `shareScore` runs from the threshold to 1, so its range widens with (b) or (c). No save field changes; `SCHEMA_VERSION` would stay 4, but the correct-course must say so. Open question for the owner: was the slow part before the win, or after it while pushing the bar towards 100% for dominance?
  decided: owner, 2026-12-30 (`bmad-correct-course`, `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-30-share-tail.md`, GDD D53). The open question was answered: "It started to feel very slow around 92%, but I think that is OK", so the slow part was before the win and its pace is accepted. Option (d) "Marker only" was chosen over the recommended (c). `WIN_THRESHOLD` 0.95 and `RIVAL_REGION_BASE` 45 stay, and no D34 setting moves. The share bar marks the win line at `WIN_THRESHOLD` and names the target in its label, which rounds down so it never shows the target reached before the win. `SCHEMA_VERSION` stays 4. Re-owned from `owner decision` to the post-Phase-1 fix `share-bar-win-marker`, which resolves this entry.

## Deferred from: share-tail correct-course (2026-12-30)

- source_spec: `_bmad-output/planning-artifacts/sprint-change-proposal-2026-12-30-share-tail.md`
  summary: Level-50 milestones felt weaker than the owner expected. Asked about the share tail, the owner said "I think I was expecting more power from some of the lvl 50 upgrades". Level 50 is a Small milestone: x`MILESTONE_SMALL` (1.25) to that item only, like every multiple of 10 below 100; 100 is the first Big (x3, plus x1.02 all income). The item list (`src/ui/ItemList.tsx`) shows no milestone at all, so a player cannot see what a level gives before buying it, and the expectation may come from genre convention rather than from the game.
  evidence: Owner, 2026-12-30, in the share-tail `bmad-correct-course` session (proposal P6); GDD Milestones table; `MILESTONE_SMALL` 1.25 and `MILESTONE_BIG` 3 in `src/data/balance.ts`.
  owner: story 11.5
  re-owned: Phase 2 epics (2026-12-31, `bmad-create-epics-and-stories`): from epic P2-E1 to Story 11.5, which shows each item's next milestone and its multiplier in the item list (option 1, as decided).
  note: options: (1) show each item's next milestone and its multiplier in the item list, which is interface only with pacing unchanged; (2) stronger milestones, such as a larger `MILESTONE_SMALL` or a tier at multiples of 50, which shortens every region, so the rival needs a retune, and milestone multipliers are the owner's setting (D34), needing numbers over seeds 1 to 20; (3) no change.
  note: recommended: (1), and revisit (2) only if the friends' playtest (P2-E6) says the same, because the owner accepted the felt pace (D53). Decide before the P2-E1 stories, which add items 5 to 8 to the same list. Nothing is built until the owner decides.
  decided: owner, 2026-12-30 (PRD Phase 2 update, PR #126, open question 4; the agent's recommendation, taken at the owner's request): option (1). The item list shows each item's next milestone and its multiplier, with no balance change. Revisit (2) only if the friends' playtest (P2-E6) says the same.
  re-owned: owner, 2026-12-30 (PRD Phase 2 update, PR #126, open question 4; the agent's recommendation, taken at the owner's request), from owner decision to epic P2-E1.

## Deferred from: PRD Phase 2 update (2026-12-30)

- source_spec: `_bmad-output/planning-artifacts/prd.md` (PR #126)
  summary: `tests/e2e/keyboard.spec.ts` "a held Enter counts no more clicks than the cap allows, and says the rest were too fast" failed once on the `integration` job of PR #126 (commit 11d2b80, desktop): `getByText('Too fast: that click did not count.')` was not visible within 5 s. The commit changed Markdown only. The case looks like the `play.spec.ts` flake that Story 10.6 fixed at its root (entry above): it presses Enter 80 times and then reads the visual line, so if the loop runs slowly the bucket refills, the last keydown counts, and that click's value replaces the "Too fast" line. The live-region assertion after it never ran.
  evidence: PR #126 CI run 52743532932, `integration` job; the same job passed at 9b24601 and earlier commits of this PR. Not reproduced locally, and no rerun count is measured.
  owner: unassigned
  note: recommended: fix it the way Story 10.6 fixed `play.spec.ts`, so the visual check cannot read a line that a later counted click replaced, with the same assertions (the cap bound, keydowns above counted, the Too fast line and the polite message). It is a test change, so its PR lists it under the AGENTS.md rule on changed tests.
  resolved: PR #169, 2027-01-01 (outside that fix's scope; its PR body lists the test change): the test installs Playwright's clock and pauses it one second after the start (`page.clock.install`, `page.clock.pauseAt`), so the click bucket cannot refill between the 80 keydowns and the last press cannot count. Every assertion is kept: the cap bound, keydowns above it counted, the Too fast line and the polite message.

## Deferred from: fix cloudflare-pages-deploy (2026-12-30)

- source_spec: `_bmad-output/implementation-artifacts/spec-fix-cloudflare-pages-deploy.md`
  summary: The performance run serves `dist-perf` with its own static server (`tests/perf/serve.ts`), not `vite preview`, so it runs without the hosted headers and its CSP. The fix mirrors `public/_headers` into `vite preview` only, which covers `npm run test:e2e` (every e2e flow) and `npm run preview`. A CSP violation that only the 10 minute session reaches would not show in `npm run perf`.
  evidence: fix cloudflare-pages-deploy build, diff read (step 3); `playwright.perf.config.ts` `webServer` runs `tests/perf/serve.ts dist-perf 4174`.
  owner: unassigned
  note: recommended: have `tests/perf/serve.ts` send `previewHeaders()` from `scripts/pages-headers.mjs` when the perf harness is next touched. Accepting keeps the code.
- source_spec: `_bmad-output/implementation-artifacts/spec-fix-cloudflare-pages-deploy.md`
  summary: Once the owner adds the `/deploy` entry to `.github/dependabot.yml`, wrangler's minor and patch updates are auto-merged on green CI by `dependabot-automerge.yaml`, because `scripts/classify-pr.sh` reads only the version pair, not the directory. Wrangler holds the deploy token, so an update to it is a change to what runs with a secret. CI does not run wrangler (only the pin and lockfile tests), so green CI says nothing about the new version's behaviour.
  evidence: fix cloudflare-pages-deploy build; `scripts/classify-pr.sh`; `docs/deploy.md`, One-off setup.
  owner: owner decision
  note: recommended: route `/deploy` updates to review (a directory check in `scripts/classify-pr.sh`, a separate change), so each wrangler update is read before it can deploy. Accepting keeps auto-merge for patch and minor updates.
  note: the decision is due before the `/deploy` Dependabot entry is added, and sooner if Dependabot security updates are on: they cover `deploy/` without the entry, and the workflow merges a patch or minor security update the same way (independent review, Blind Hunter).
  resolved: decided in fix pages-deploy-test (2026-12-30): the owner kept auto-merge ("Auto merge is OK", 2026-12-30) and added the `/deploy` entry (a5692ba). Instead of a review, `scripts/deploy-test.mjs`, run by the proposed `deploy-test-build` and `deploy-test` jobs, deploys every pull request that changes `deploy/` to a throwaway Pages project in a separate test account and runs the production live check on it (`docs/deploy.md`, Deploy test; GDD D57). It does not catch a malicious release. Tests: `tests/make/deploy-test.test.ts`. The gate holds only once the owner has added the two jobs, seen one green run, and made `deploy-test` a required check (setup steps 4 and 5); until then wrangler updates still merge on CI alone.
- source_spec: `_bmad-output/implementation-artifacts/spec-fix-cloudflare-pages-deploy.md`
  summary: Every Playwright project runs Chromium, so the production CSP, `tests/e2e/csp.spec.ts` and the constructed-stylesheet helper (`tests/e2e/support/user-style.ts`) never run in WebKit, the engine of the reference iPhone SE. A WebKit-only CSP or `adoptedStyleSheets` difference would reach friends on iPhones unseen.
  evidence: fix cloudflare-pages-deploy build review (Blind Hunter); `playwright.config.ts` defines `portrait-phone` and `desktop`, both Chromium. Pre-existing: the projects predate this fix.
  owner: owner decision
  note: recommended: add a WebKit project for `csp.spec.ts` and the reflow and axe specs, which fits the owner's wish to automate the iPhone SE checks with emulators (2026-12-30); it needs `npx playwright install webkit` in CI, a workflow change for the owner.

## Deferred from: fix pages-prune-deployments (2026-12-30)

- source_spec: `_bmad-output/implementation-artifacts/spec-fix-pages-prune-deployments.md`
  summary: Nothing re-checks that `http://sausage-clicker.ziggiyzoo.uk/` answers with a 301 to HTTPS; it was checked by hand on 2026-12-30, `ziggiyzoo.uk` is not HSTS-preloaded, and a zone setting can turn the redirect off.
  evidence: fix pages-prune-deployments build review (Blind Hunter, Edge Case Hunter); architecture V12 now says the 301 was checked by hand. The deploy's live check fetches only `https://` addresses.
  owner: owner decision
  note: recommended: one more request in the live check, `http://${DOMAIN}/` with `redirect: 'manual'`, expecting a 301 to `https://${DOMAIN}/`, which fits the owner's preference for automated checks over manual ones. Accepting the gap keeps the manual check.

## Deferred from: fix pages-deploy-test (2026-12-30)

- source_spec: `_bmad-output/implementation-artifacts/spec-fix-pages-deploy-test.md`
  summary: In `deploy.yaml`, `npm ci` (every dependency's install script) and `npm run build` (Vite's plugins) run in the same job as the step that gets `DEPLOY_TOKEN`, so a dependency could leave a process behind that reads the token from `/proc/<pid>/environ` of the deploy step, or alter `deploy/` or the scripts before that step runs.
  evidence: fix pages-deploy-test build review, rows 6 and 18 (Blind Hunter, Edge Case Hunter): the same exposure moved the deploy test's build into a job without the secret. Pre-existing: `deploy.yaml` has run this way since fix cloudflare-pages-deploy. GitHub kills a job's leftover processes only when the job ends, not between steps.
  owner: owner decision
  note: recommended: split `deploy.yaml` as the deploy test is split, a build job without secrets that uploads `dist/`, and a `production` job that downloads it and runs only `scripts/deploy.sh`. It is a workflow change, so the owner makes it.
- source_spec: `_bmad-output/implementation-artifacts/spec-fix-pages-deploy-test.md`
  summary: A brand-new Pages project's `pages.dev` address may take longer to serve its first deployment than the live check's 25 tries 5 seconds apart, which would make `deploy-test` fail on a good pull request now and then. Unverified; medium if true.
  evidence: fix pages-deploy-test build review, row 21 (Edge Case Hunter), maybe-false. Against it: the production deploy's first run created `sausage-clicker-idle` and passed the same check. The first real `deploy-test` runs settle it; setup step 5 in `docs/deploy.md` asks for one green run before the check is made required.
  owner: owner decision
  note: if runs fail with `is not live with this build after 25 tries` on a pull request whose build is good, give the deploy test more tries of its own rather than changing production's `LIVE`.

## Deferred from: code review of spec-fix-pages-deploy-test.md (2026-12-30)

- source_spec: `_bmad-output/implementation-artifacts/spec-fix-pages-deploy-test.md`
  summary: AGENTS.md says "Deploy secrets exist only in the `production` environment." The deploy test adds a second Cloudflare token, `DEV_DEPLOY_SECRET`, kept in the `development` environment and as a Dependabot secret, where a pull request's own code can read it. Architecture V13 now says so; AGENTS.md does not.
  evidence: fix pages-deploy-test independent review, row 49 (Acceptance Auditor). The owner created the secret in `development` on 2026-12-30. The token has Cloudflare Pages, Edit on a separate test account only (`docs/deploy.md`, Deploy test).
  owner: owner decision
  note: recommended: "Deploy secrets for the game's own account exist only in the `production` environment; the deploy test's token, for a separate test account, is in `development` (docs/deploy.md)." AGENTS.md is the owner's file, so the owner makes the edit.
- source_spec: `_bmad-output/implementation-artifacts/spec-fix-pages-deploy-test.md`
  summary: The deploy test gates wrangler's auto-merge only once the owner has added the `deploy-test-build` and `deploy-test` jobs to `ci.yaml`, seen one green run, and made `deploy-test` a required check (`docs/deploy.md`, Deploy test, setup steps 3 to 5, with the `refs/pull/*/merge` branch rule and the Dependabot secret). Until then wrangler updates merge on CI alone.
  evidence: fix pages-deploy-test independent review, row 63 (Blind Hunter): the wrangler auto-merge entry above is resolved, so nothing open tracked these steps. Agents cannot edit `.github/workflows/`.
  owner: owner decision
  note: once the jobs are in `ci.yaml`, a story or fix adds a test that reads `ci.yaml` itself and checks the jobs against `docs/deploy.md` (review row 27); until then such a test would check nothing.

## Deferred from: fix two-thumb-taps (2026-12-30)

- source_spec: `_bmad-output/implementation-artifacts/spec-fix-two-thumb-taps.md`
  summary: Every button other than Click Grill Master counts only `click`, which a browser does not send for a tap that overlaps another finger. A player holding Grill Master with one thumb and tapping Buy, a tab or Move on with the other loses that tap silently.
  evidence: fix two-thumb-taps build review (Blind Hunter, row 8). In Chromium's phone emulation, a tap on Buy Grill Master that overlapped a touch on Click Grill Master got no `click` event, and a lone tap on it got one. This is the browser rule measured for issue #131. Pre-existing: those buttons predate the fix.
  owner: owner decision
  note: recommended: leave it unless players report it. Unlike Grill Master, those buttons are not tapped in fast runs, and a lifted-over `pointerup` on every control would need the click filter `ClickArea` uses on each of them.
- source_spec: `_bmad-output/implementation-artifacts/spec-fix-two-thumb-taps.md`
  summary: The touch tests in `tests/e2e/touch.spec.ts` run only in Chromium. A lone tap counting once and moving focus, and a key counting after it, were checked once by hand in Playwright's WebKit at iPhone SE size, and nothing repeats that check.
  evidence: fix two-thumb-taps build review (Blind Hunter, row 6). The overlap, pinch and slide tests need the DevTools protocol, which only Chromium has. Pre-existing: every Playwright project runs Chromium.
  owner: owner decision
  note: recommended: when the WebKit project from the `spec-fix-cloudflare-pages-deploy.md` entry is added, give it a lone-tap case (Playwright's `tap()`, then a key) beside the CSP, reflow and axe specs.

## Deferred from: code review of spec-fix-two-thumb-taps.md (2026-12-30)

- source_spec: `_bmad-output/implementation-artifacts/spec-fix-two-thumb-taps.md`
  summary: On iOS every browser runs WebKit, and there the fix's overlap, pinch and slide claims, and a slow lone tap counting exactly once, are checked only by hand on a phone. The Chromium-only skip in `tests/e2e/touch.spec.ts` also covers the CSS test, which WebKit could run.
  evidence: fix two-thumb-taps independent review, rows 17 and 20 (Blind Hunter) and 34 (Verification Gap). Playwright's WebKit has no DevTools protocol, and its `tap()` is a single finger pressed and lifted at once, so it cannot hold two touches. The spec's Verification lists the manual checks for the owner's iPhone SE.
  owner: owner decision
  note: recommended: when the WebKit project from the `spec-fix-cloudflare-pages-deploy.md` entry is added, split the skip so "the button is never read as a double-tap zoom or a pinch" and a `tap()`-based lone-tap test run there, and keep the overlap tests Chromium-only. Until then the manual checks stand.

## Deferred from: fix dividend-price (2026-12-30)

- source_spec: `_bmad-output/implementation-artifacts/spec-fix-dividend-price.md`
  summary: Reopen T14? Night Shift has the same cheap price after a move that issue #133 found in dividend upgrades. It costs `NIGHT_SHIFT_BASE_HOURS` x 3600 x `NIGHT_SHIFT_GROWTH`^level seconds of the current income before events (`src/core/state/night-shift.ts` `line`), Move on resets the location's items, and the level is kept across a move (`dimensionScope`), so straight after a move every level is nearly free. The owner already decided this for Night Shift: T14 (2026-12-23, the Story 6.5 entry in "Deferred from: Story 6.5 (2026-12-22)") kept "hours of current income" with no floor. Issue #133 shows a player reads the same shape in dividends as a bug, and this fix moves the dividends to the best income, so the Upgrades tab now prices its two upgrades on different incomes.
  evidence: fix dividend-price investigation and build review (Blind Hunter); `derive.ts` passes `totalBeforeEvents` to `nightShift.line`, and `dividend-upgrade.test.ts` "leaves Night Shift priced on the current income after the move" pins T14 as it stands. Issue #133 names only the dividends, so the fix kept to them.
  owner: owner decision
  note: recommended: reopen T14 and price Night Shift on `max(totalBeforeEvents, state.highestIncome)`, saying "hours of your best income" on the Upgrades tab, with the per-PR and nightly harness re-run. Keeping T14 needs no change.
  resolved: fix night-shift-best-income (PR #165, issue #143, 2027-01-01; owner decision OD7, 2026-12-31, accepted the recommendation): `derive` computes `Derived.bestIncome = max(totalBeforeEvents, highestIncome)` and prices Night Shift and the dividends on it; the tab says "N hours of your best income". The per-PR golden report and the nightly profiles are byte-identical to the base (no profile buys a level in region 1 at the shipped price, T15). Decision D59.
- source_spec: `_bmad-output/implementation-artifacts/spec-fix-dividend-price.md`
  summary: Dividend upgrades are priced on the higher of the current income and `state.highestIncome`, which is lifetime: achievement progress never falls at an Ascend (GDD "Achievement progress is lifetime"), while Ascend resets dividend levels. Without a per-dimension peak, the first upgrades of dimension 2 would be priced on dimension 1's best income, which the new dimension may take a long time to reach.
  evidence: fix dividend-price (issue #133); GDD Ascend section ("Ascend resets ... dividend levels"). Ascend is not built in Phase 1, so nothing can reach it yet. If Night Shift takes the same fix (entry above), its levels reset at an Ascend too and need the same peak.
  owner: story 12.3
  re-owned: Phase 2 epics (2026-12-31, `bmad-create-epics-and-stories`): from P2-E2 to Story 12.3, which prices dividend upgrades on the dimension's own peak income.
  note: Night Shift took the same fix (D59, fix night-shift-best-income); its levels need the same peak. See the entry "Deferred from: fix night-shift-best-income (2027-01-01)" below.
- source_spec: `_bmad-output/implementation-artifacts/spec-fix-dividend-price.md`
  summary: The Upgrades tab prices a dividend upgrade in "N seconds of your best income", but no screen shows the best income. The HUD shows the income now, after events and boosts, so just after a move the player cannot check the seconds figure against anything; the Cash price is shown and is what the purchase asks.
  evidence: fix dividend-price build review (Blind Hunter, finding 6). `highestIncome` is read by the achievement families, and `AchievementsTab.tsx` shows no counter value.
  owner: owner decision
  note: recommended: a "Best income: £X/s" line at the top of the Dividends section, read from `state.highestIncome`, with a `tab-panels.test.ts` check. UX change, so not folded into the fix.
  resolved: fix night-shift-best-income (PR #165, 2027-01-01; owner decision OD7): the line is built, first in the Dividends section, and reads `Derived.bestIncome` (the higher of the income now and `state.highestIncome`, what both prices read) rather than the saved value alone (owner to confirm). `tab-panels.test.ts` "shows the best income at the top of the Dividends section" and `tests/e2e/tabs.spec.ts` check it.

## Deferred from: code review of spec-fix-dividend-price.md (2026-12-31)

- source_spec: `_bmad-output/implementation-artifacts/spec-fix-dividend-price.md`
  summary: AGENTS.md lists what a save may hold that a retune invalidates (a lowered cap or `maxLevel`, a raised cost or growth, a changed band fraction, a location added after a region's last), and those fields are clamped or migrated. `highestIncome` is not clamped, and since issue #133 it prices dividend upgrades, so a retune that lowers income leaves saved peaks the new balance reaches later and dividend upgrades cost more against the income on screen until it passes them. Architecture 9.1 ("As built (Story 7.1)") now says such a retune's spec says whether a migration lowers the field; AGENTS.md does not.
  evidence: fix dividend-price independent review (Blind Hunter, finding 5).
  owner: owner decision
  note: recommended: add "a lowered income (saved `highestIncome` prices dividend upgrades)" to the AGENTS.md list of save-affecting changes. AGENTS.md is the owner's file, so the owner makes the edit.

## Deferred from: fix one-tab-saves (2026-12-31)

- source_spec: `_bmad-output/implementation-artifacts/spec-fix-one-tab-saves.md`
  summary: Two windows of the game open side by side, both in use, now stop the older one: only the page that loaded last saves, and the other shows "opened in another tab or window" with Reload. Before the fix both saved, each over the other's progress.
  evidence: fix one-tab-saves, Intent (decision: the newest page saves). A phone shows one tab at a time, so this is a desktop case; the owner's report was of progress lost on a phone.
  owner: owner decision
  note: recommended: leave it. Merging two games' progress is not defined, and handing the save to whichever window is in front would let each write its own older progress over the other's when it takes the save back, which is the bug this fix closes.
- source_spec: `_bmad-output/implementation-artifacts/spec-fix-one-tab-saves.md`
  summary: Other ways a phone can seem not to save, none fixed by one-tab-saves: (1) the two addresses, `sausage-clicker.ziggiyzoo.uk` and `sausage-clicker-idle.pages.dev`, keep separate saves (docs/deploy.md), so a link to the other address opens a different game; (2) on iOS a game added to the home screen has storage separate from Safari's; (3) iOS Safari deletes script-written storage, the save included, for a site not visited in 7 days; (4) a private-browsing tab's save is deleted when the tab closes.
  evidence: fix one-tab-saves investigation (owner's report, 2026-12-30: "the game not saving sometimes, possibly a mobile issue"). The two-tab overwrite was reproduced in Chromium and fixed; these four were not reproduced, since each needs a real device or a second address.
  owner: owner decision
  note: recommended: ask the friend who saw it which applies (the address in the bar, home-screen icon or Safari, how long since the last visit). (1) can be closed by redirecting `pages.dev` to the custom domain in Cloudflare, which is the owner's setting. (2) to (4) are the browser's: the game could say so on the Export screen, and `navigator.storage.persist()`, which the web storage adapter already asks for, is the only lever.

## Deferred from: review of spec-fix-one-tab-saves.md (2026-12-31)

- source_spec: `_bmad-output/implementation-artifacts/spec-fix-one-tab-saves.md`
  summary: A page the player cannot see takes the save at load, so it stops the page in use, which loses what it played since its last save (up to 30 s). That page can be one opened with Ctrl-click or middle-click into a background tab, one restored behind the active tab, or one Chrome prerenders from the address bar. If a prerender is thrown away, nothing saves until the player presses Reload on the stopped page.
  evidence: `src/app/boot.ts` calls `saveClaim.take()` on every boot, before the load, whether or not the page has been shown. The fix's Intent records this loss for any later page loading while an earlier one is showing. The build's review (Edge Case Hunter, Verification Gap, Blind Hunter) found that its example, two windows side by side, undersells it.
  owner: owner decision
  note: recommended: make "the newest page" mean the one the player saw last. `bootGame` would wait for the page's first `visible` (a prerendered page is `hidden` until it is shown) before taking the claim and loading. A small change in boot and the `Lifecycle` port, with an e2e case per opening path.
- source_spec: `_bmad-output/implementation-artifacts/spec-fix-one-tab-saves.md`
  summary: When the game stops, whether a core error halts it or another page takes the save, the stopped view removes Click Grill Master without moving focus, so focus falls to `<body>`. The focus table in `src/ui/focus.ts` rules that out, and it has no row for a stopped game. A takeover usually happens while the page is hidden, so its `role="alert"` is inserted unseen, and a screen reader is unlikely to announce it when the player comes back.
  evidence: `src/ui/App.tsx` hides the game for any `problems.stopped` and is unchanged by this fix. `tests/e2e/accessibility.spec.ts` has no stopped case. A takeover reaches this view more often than a core error.
  owner: owner decision
  note: recommended: add a `gameStopped` row that moves focus to the stopped message, which carries a heading or `tabindex="-1"`, once the page is visible, and an accessibility.spec.ts case for each cause of a stop.
- source_spec: `_bmad-output/implementation-artifacts/spec-fix-one-tab-saves.md`
  summary: The two-tab e2e tests run only in Chromium, and they imitate a frozen page (one that hears no `storage` event) and a hidden one (a redefined `visibilityState`). Safari's handling of storage events between tabs, and a page restored from the back/forward cache, are not checked anywhere.
  evidence: `playwright.config.ts` defines Chromium projects only. Whatever events a phone fires, the fix checks the claim before every write, and that check runs in e2e. An event that never arrives only delays the stop to the next save.
  owner: owner decision
  note: recommended: when the WebKit project from the `spec-fix-cloudflare-pages-deploy.md` entry is added, include `tests/e2e/two-tabs.spec.ts`.

## Deferred from: code review of spec-fix-one-tab-saves.md (2026-12-31)

- source_spec: `_bmad-output/implementation-artifacts/spec-fix-one-tab-saves.md`
  summary: A tab or window of the game loaded before this fix is deployed keeps running the old autosave, with no claim check, until it is reloaded or closed. Until then it can still write its older game over newer progress, as before the fix.
  evidence: Review Triage Log row 22. A page on the new build cannot reach code running on an old one. The phone in the owner's report may hold such a tab.
  owner: owner decision
  note: recommended: after the deploy, close or reload every open tab or window of the game on each device, including the phone in the report. Nothing needs building once that is done.

## Deferred from: CI of PR #137 (2026-12-31)

- source_spec: `_bmad-output/implementation-artifacts/spec-fix-one-tab-saves.md`
  summary: `tests/e2e/keyboard.spec.ts` "a held Enter counts no more clicks than the cap allows, and says the rest were too fast" fails at random. It asserts that the visible line for the last of 80 held presses says "Too fast". The click bucket (a `CLICK_BURST` of 2, then `CLICK_CAP` 15 a second) refills while the key repeats, so on a slow runner the last press can count and the line shows "+£…" instead.
  evidence: It failed once in CI on PR #137 (`integration`, `portrait-phone`). Locally it failed twice in 130 runs on that branch, both in the first, cold batch of 30, and passed 130 of 130 on `main` (`47ab0e7`). Nothing in its path changed in that PR, and the bucket dates from the architecture. `main`'s own CI failed `integration` the same day on another timing-dependent e2e test (`welcome-back.spec.ts:210`).
  owner: owner decision
  note: recommended: a fix branch that asserts what the cap guarantees: that some held press was refused and said so (the test already collects what the polite region said), not that the last one was. That PR lists the change to the test with its before and after.
  resolved: PR #169, 2027-01-01: fixed as in the PR #126 entry above. The browser clock is paused instead of loosening the assertion as recommended here, so the test still checks that the last held press was refused.

## Deferred from: code review of spec-fix-zone-script-no-transform.md (2026-12-31)

- source_spec: `_bmad-output/implementation-artifacts/spec-fix-zone-script-no-transform.md`
  summary: The live deployment check verifies HTML headers and the entry script's compression. Deploy-time comparison of other asset headers remains open.
  evidence: Finding 10 and G10 of the independent review. The shared `liveCheck` checks the hashed entry script's HTTP status and encoding. E4 found the custom domain applied `max-age=14400` on the script while retaining `max-age=0` for the page.
  owner: unassigned
  note: Define which asset response headers should be tested at deploy time. The custom domain's Cache-Control on the content-hashed entry script differs by design, so any future check should account for the zone's asset TTL.

## Deferred from: code review of spec-fix-claim-checkpoint.md (2027-01-01)

- source_spec: `_bmad-output/implementation-artifacts/spec-fix-claim-checkpoint.md`
  summary: The portrait-phone keyboard case for closing the unfinished before-you-go game can read the welcome-back announcement in the status region where it expects the close message.
  evidence: At FINISH, the standalone browser run for PR #161 failed the portrait-phone test "opens the before-you-go game with Enter, closes it unfinished with Enter, and focus returns to the dialog" in `tests/e2e/welcome-back.spec.ts`. The same case passed in integration. The location quoted for the failure on `main` in the CI of PR #137 entry is the declaration of this same test. The PR #161 failure was at its status assertion. The test closes the game without claiming a reward.
  owner: unassigned
  note: TEA test review. It is unverified whether the offer controller's startup announcement, scheduled after the initial render in `src/app/main.ts`, can overwrite the close message.

## Deferred from: fix move-on-map-feedback (2027-01-01)

- source_spec: `_bmad-output/implementation-artifacts/spec-fix-move-on-map-feedback.md`
  summary: A Bulk order's reward announcement can stay in the Play messages after its customer has gone, and it survives a Move on. `createCustomerController` announces it as a customer reward, not as a cart sale or purchase, so the Move on feedback clean-up leaves it alone. It reads as a receipt of the old cart in the new one.
  evidence: fix move-on-map-feedback Code Map; the clean-up boundary is cart sale, equipment purchase and Upgrades refusals (AC3, AC4), tested in `src/app/play-controller.test.ts` and `tests/e2e/play.spec.ts`.
  owner: owner decision
  note: belongs with the #144 part 2 message-lifetime question (how long any message stays). Recommended: settle it there, with the welcome-back and before-you-go reward notes, which carry across a move by design.

## Deferred from: code review of spec-fix-customer-receipt.md (2027-01-01)

- source_spec: `_bmad-output/implementation-artifacts/spec-fix-customer-receipt.md`
  summary: There is no shell-level test that selects a non-default number format and asserts a Bulk order receipt.
  evidence: Independent review finding 6. `formatCash` in `src/app/main.ts` passes the stored number format to `formatSpoken`, but the receipt tests use Named and would pass with a hard-coded Named setting.
  owner: unassigned
  note: Seed Scientific and a grant of at least £1 million, then assert the visible polite status uses the spoken Scientific form.

- source_spec: `_bmad-output/implementation-artifacts/spec-fix-customer-receipt.md`
  summary: If both lifetime Cash and spendable Cash lose digits when the same small grant is credited, the shell cannot recover those digits from either delta.
  evidence: Independent review finding 1 and the fix spec Change Log. At £1 trillion lifetime Cash the literal £187.2 regression is recoverable when the spendable balance retains the grant.
  owner: owner decision
  note: Recommend accepting the measured precision for this fix. Decide separately whether to expose an exact transaction amount when neither Cash field retains it.

## Deferred from: fix night-shift-best-income (2027-01-01)

- source_spec: `_bmad-output/implementation-artifacts/spec-fix-night-shift-best-income.md`
  summary: Night Shift is now priced on `Derived.bestIncome`, which reads the lifetime `state.highestIncome` (D59). Night Shift levels reset at an Ascend (`dimensionScope`), so without a per-dimension peak the first levels of dimension 2 would be priced on dimension 1's best income, as the dividend entry above says of the dividends. Story 12.3 must take `bestIncome` from `highestIncomeThisDimension` for both, so the Best income line and the two prices stay one number.
  evidence: fix night-shift-best-income (issue #143); `derive.ts` computes `bestIncome` once and both prices read it, so the change is one place. GDD Ascend section ("Ascend resets ... Night Shift levels").
  owner: story 12.3

## Deferred from: code review of spec-fix-night-shift-best-income.md (2027-01-01)

- source_spec: `_bmad-output/implementation-artifacts/spec-fix-night-shift-best-income.md`
  summary: The "Best income: £X/s" figure sits in the Dividends section, but the Night Shift section says "N hours of your best income" without the figure. A screen-reader user moving by heading reaches the basis without the value, and the line's label does not say it drives Night Shift.
  evidence: Independent review finding 14 (Blind Hunter). `src/ui/UpgradesTab.tsx` `Dividends` (the line) and `NightShift` (the wording).
  owner: owner decision
  note: recommended: keep the line in Dividends and add nothing now. PR #166 (unaffordable Buy buttons) also edits the Night Shift row, and the wording is already owner-to-confirm (OD9). Alternatives: add "(£X/s)" to the Night Shift cost text, or name both upgrades in the line's label.
- source_spec: `_bmad-output/implementation-artifacts/spec-fix-night-shift-best-income.md`
  summary: Some `src/ui/tab-panels.test.ts` tests depend on the order of the file. A panel opened by a click mounts outside `act`; its `useGame` subscriptions are not live when a later `move()` publishes (waiting 300 ms, or drawing again inside `act`, fixes it, which points at Preact's post-paint effect timer), and the update shows only when a timer left pending by an earlier test fires. Run alone, "names a hidden achievement once it is unlocked, and only that one" fails (it expects "Wrong Sauce: unlocked"). The new Best income test hit it on the Windows CI job and needed an explicit `redraw({})`.
  evidence: CI run 53095707714 (`test-windows`), and `npx vitest run src/ui/tab-panels.test.ts -t "<name>"` at the review head, which reproduces it. The build also saw one unreproduced failure in `vitest run src/ui`.
  owner: unassigned
  note: recommended for TEA test review: make `open` (or `move`) draw again inside `act` so every tab test starts with its subscriptions live, then run each test in the file alone.

## Deferred from: fix/shares-only-return (2027-01-01)

- source_spec: `_bmad-output/implementation-artifacts/spec-fix-shares-only-return.md`
  summary: An absence in which the player's market share falls but that earns no Cash and no Shares still shows nothing, so the rival's progress while away goes unreported. The Shares part of the entry "An absence that earns no Cash but earns Shares, or loses share" is resolved by this fix; this is the part left.
  evidence: Issue 152 and the fix spec (Never: the "loses share" part). `settle` makes a record only for a Cash-bearing absence, and the notice needs Shares above 0.
  owner: owner decision
  note: No design exists for it (what to say, when a lost share is worth a screen). Recommend leaving it until the owner asks for it.
  resolved: PR #169 (OD10). Under shipped settings, zero income gives zero share and positive income earns Cash during a qualifying absence. The invariant grid covers the fixture’s positive base rate and its tested event multipliers, with plain and boosted credit. A configured rate of zero falls outside that evidence.

- source_spec: `_bmad-output/implementation-artifacts/spec-fix-shares-only-return.md`
  summary: The coverage guard `expect(withCountered).toBeGreaterThan(0)` in `src/core/save/save-property.test.ts` failed once in 200 random runs, although the core is unchanged on this branch.
  evidence: At FINISH of PR #164 (2027-01-01) the full `make unit` run failed only at that line (`expected 0 to be greater than 0`, no round-trip assertion failed); three targeted reruns of the file then passed. The property is unseeded, so the inputs were not captured. It is not a round-trip counterexample: the guard says no random sequence reached `eventsCountered > 0`.
  owner: unassigned
  note: TEA test review. Seed the property or make the run reach a countered event (for instance with a forced event in one step), so the guard cannot fail by chance. The same guard failed again during Story 11.2 Packet 7 on `3de73e1` (2027-01-02). `withCountered` was 0 after 200 unseeded runs and the failure output supplied no seed or generated inputs. All round-trip assertions completed before the guard failed.

## Deferred from: code review of spec-fix-shares-only-return.md (2027-01-01)

- source_spec: `_bmad-output/implementation-artifacts/spec-fix-shares-only-return.md`
  summary: `mount` in `src/app/main.ts` disposes a previous offers controller, and the `runtime.onAwayNotice` unsubscribe from `beforeStart` is discarded, so on a remount or a hot reload a held notice is dropped and the listener is never removed.
  evidence: Independent review finding 17. The relay's `reset` (each boot) covers a new boot; only a remount of a running game and hot reload are affected.
  owner: unassigned
  note: Keep the unsubscribe and call it when the runtime stops, if a remount of a running game ever becomes possible.

- source_spec: `_bmad-output/implementation-artifacts/spec-fix-shares-only-return.md`
  summary: `WelcomeBackNotice` repeats the dialog frame of `WelcomeBack` (section attributes, heading id, Escape handling, `focusOnShow`), so the two can drift.
  evidence: Independent review finding 18, `src/ui/WelcomeBack.tsx`.
  owner: unassigned
  note: Extract a shared frame component when either dialog next changes.

- source_spec: `_bmad-output/implementation-artifacts/spec-fix-shares-only-return.md`
  summary: Wording of the Shares-only notice: the spend line "Spend your Shares on Franchise upgrades in the Shares tab." (OD6 named a "Franchise tab" that does not exist), and whether the notice should drop "Cash earned: 0" and the rival-event disclaimer, which it inherits from the record's lines.
  evidence: Independent review finding 11 and question 4; PR #164 owner-to-confirm comment.
  owner: owner decision
  note: Recommend keeping the spend line. The spend line and the rival-event disclaimer are unchanged.
  resolved ("Cash earned: 0" part): agent/fix/shares-only-return (PR #164, owner decision 2027-01-01): the notice drops "Cash earned: 0."; a record's dialog keeps its Cash line. Open in PR #164: the spend line and the rival-event disclaimer.
  resolved (spend and rival-event parts): PR #169 (OD10). Both return surfaces gate spending guidance on the displayed Shares balance and report the specific event dropped at departure with its signed effects.

- source_spec: `_bmad-output/implementation-artifacts/spec-fix-shares-only-return.md`
  summary: A newer Shares-only notice replaces one not yet dismissed, so the player sees only the latest absence's Shares, not the sum.
  evidence: Independent review finding 19; spec decision 4.
  owner: owner decision
  note: Recommend keeping the latest only: the earlier Shares are already credited and shown in the Shares tab.

## Deferred from: code review of spec-fix-move-on-map-feedback.md (2027-01-01)

- source_spec: `_bmad-output/implementation-artifacts/spec-fix-move-on-map-feedback.md`
  summary: Config validation does not reject an empty location name. The schema's location `name` is `v.string()` with no minimum length.
  evidence: Independent review finding 7. The core's `noNext` depends only on `location + 1 >= length`, so a won stall with an empty-named successor can move on. The UI now follows the core (`moveOnDestination` in `src/ui/play.ts`, tested in `src/ui/play.test.ts`), but the button would read "Move on to " and the Map row and win note would carry an empty name. The shipped config has no such location.
  owner: unassigned
  note: Recommended: add `minLength(1)` to the location name in `src/core/config/schema.ts` with a config test that rejects an empty name.

## Deferred from: code review of spec-fix-welcome-back-lines.md (2027-01-01)

- source_spec: `_bmad-output/implementation-artifacts/spec-fix-welcome-back-lines.md`
  summary: A zero effective offline rate can leave a qualifying share loss with no Cash record or Shares-only notice.
  evidence: Independent review F12. In `src/core/config/schema.ts` the rate is a probability that accepts zero. Decision 2 in the spec describes how a growing rival can lower share when no Cash is paid.
  owner: owner decision
  note: Keep the configurable zero rate. The shipped base rate is 0.5. Decide whether a custom zero-rate game should have a share-loss-only return.

- source_spec: `_bmad-output/implementation-artifacts/spec-fix-welcome-back-lines.md`
  summary: A spendable Shares threshold crossing repeats the whole arrival in the polite status when it still contains the arrival.
  evidence: Independent review F17. `refreshSpendLine` calls `sayArrival` when the displayed balance crosses the threshold and the same arrival owns the status.
  owner: owner decision
  note: Keep the full refresh so the status matches the visible lines. While the non-modal notice is open, spending can make the player cross the threshold again.

- source_spec: `_bmad-output/implementation-artifacts/spec-fix-welcome-back-lines.md`
  summary: A newer Shares-only credit that formats to zero keeps a previously eligible notice visible or waiting.
  evidence: Independent review F18. The intake check in `showNotice` returns before replacing the notice. The controller test pins this and spec Decision 3 records the choice.
  owner: owner decision
  note: Keep the older eligible notice. Settlement has already credited the tiny amount. Decide whether the newer absence should clear the earlier notice.

## Deferred from: code review of spec-fix-unaffordable-buttons.md (2027-01-01)

- source_spec: `_bmad-output/implementation-artifacts/spec-fix-unaffordable-buttons.md`
  summary: Other UI test files that use `src/ui/fake-dom.testing.ts` may also depend on when Preact flushes its effects.
  evidence: Review finding 2 and the #166 timing checks. At default Preact timing, Best income missed a redraw in 2 of 2 full unit runs and 4 of 6 parallel file runs during the build. The bounded comparison reproduced a dividend Cash transition miss in 1 of 6 runs. `src/ui/tab-panels.test.ts` now scopes a zero-delay scheduler to its suite and restores the prior scheduler afterwards.
  owner: unassigned
  note: TEA test review to check other fake-DOM suites in isolation and see whether their subscriptions are live before the first state update.

## Deferred from: triage of the 2026-12-31 issue reports (#142 to #154)

The issues were filed by a third party (ASPECT-XA) after an audit of `55512f2`. These entries record the parts that need an owner
decision or a playtest, not code. The code fixes are their own `agent/fix/` PRs (#142, #143, #144 part 1, #147, #148, #150, #152).

- source_spec: GitHub issue #144 (part 2), triage 2026-12-31
  summary: Visible status lines (`actionNote`, `achievementNote`, customer and Sausage Catch lines) stay on screen until another line of the same kind replaces them, so a stale "The Food critic has left." or "Achievement unlocked: …" can sit beside the cart for minutes.
  evidence: `src/ui/ClickArea.tsx` renders the notes through `src/ui/LiveRegion.tsx`, and nothing clears them. No UX-DR, Story 10.2 criterion or `docs/standards/accessibility-web.md` line sets how long a message stays. The Move on case (old cart's sale shown at the new stall) is fixed in the #150 PR.
  owner: owner decision
  note: recommended: take it through `gds-ux`. A time-out must respect WCAG 2.2.1 and the Timing setting (Relaxed ×2), and must keep the polite announcement and the repeat-announcement behaviour (Story 10.6). One option is to fade a line after a time, keeping it in a short log the player can open.
- source_spec: GitHub issue #145, triage 2026-12-31
  summary: Playtest feedback on early Village Fête: (1) counter goals feel harsh before Sharper Tongs (`counterFactor` 58 Rain shower, 220 Free mushy peas); (2) a Standard Customer stays only 15 s and the stay does not pause while the player reads the offer; (3) the shared 180 s mini-game cooldown can block a customer game or Before you go, and Before you go does not show how a score band maps to the offline percentage and hours before play.
  evidence: `src/data/events.ts`, `src/data/balance.ts` (`CUSTOMER_STAY`, `MINIGAME_COOLDOWN`, `MINIGAME_REWARD_CAP`), `src/core/state/apply.ts` (goal `counterFactor × locationIncomeBeforeEvents`). Counter factors are owner-only knobs (D33, D34) confirmed as shipped on 2026-12-30; FR16 says countering pays nothing; the stay is a D19 placeholder; WCAG 2.2.1 is met by the Timing setting (D36).
  owner: story 16.5
  note: recommended: ask the friends' playtest about (1) and (3) in the Story 16.5 kit and note them in Story 16.6's "slowest stretch"; change no knob before then. (2) pausing the stay while the offer is read is a GDD change for `gds-gdd` then `bmad-correct-course`, with harness numbers if the window length changes.
- source_spec: GitHub issue #146, triage 2026-12-31
  summary: On desktop (1280×800) every section stacks in one 48 rem column, so Equipment and the tab panels push Market Share, events and Click Grill Master off screen and the player scrolls back and forth.
  evidence: `src/ui/app.css` (`main { max-width: 48rem }`; the one `min-width: 48rem` query changes padding only). UX-DR1, the Story 10.1 criterion and the GDD say "portrait first, scaling up to desktop" and set no desktop layout.
  owner: owner decision
  note: recommended: a `gds-ux` pass for a two-column layout at or above about 64 rem (stand, events and click area in one column; Equipment and tabs in the other), keeping DOM and focus order, 320 px reflow and 200% text, then a story after the friends' playtest.
- source_spec: GitHub issue #149, triage 2026-12-31
  summary: A rush or counter event's goal is read live (`counterFactor × locationIncomeBeforeEvents`), so buying producers during an event raises the goal while the credit already earned stays the same: the shown progress falls and a sequence of taps that would have cleared the event can fail. A cart with zero income has a goal of zero.
  evidence: `src/core/state/apply.ts` (manual counter), `src/core/state/auto-counter.ts`, `src/ui/EventPanel.tsx` (percentage). FR16, Story 4.6 and `gdd.md` say "read live at the click", so this is the written rule, not a bug. It affects how often the `not-today-chippy` unlock (50 counters) is reached (#153).
  owner: owner decision
  note: recommended: `bmad-correct-course` to freeze the goal at spawn (credit kept on a purchase) with a minimum goal for a zero-income cart; the change adds a save field (SCHEMA_VERSION bump with a migration) and needs counter rates over seeds 1 to 20 against the D33 band. Settle it before #151, #153 and #154.
- source_spec: GitHub issue #151, triage 2026-12-31
  summary: The player cannot see the rival's rate, the income still needed to win, or what the next purchase adds (tap and passive), so it is hard to tell which purchase wins the stall.
  evidence: `src/ui/ShareBar.tsx` shows share only; `src/ui/ItemList.tsx` shows cost and level. The D53 win marker (`post-phase-1-share-bar-win-marker`) adds the finish line, Story 11.5 the next milestone; neither shows a gap or a purchase preview.
  owner: owner decision
  note: recommended: after the win marker merges, a `gds-ux` pass for "rival £/s and £/s still needed" beside the marker (no time-to-win promise), and a `gds-game-architecture` decision on a pure `previewPurchase(state, id)` in `src/core` with a test that the preview equals the executed purchase.
- source_spec: GitHub issue #153, triage 2026-12-31
  summary: In the reporter's simulations bulk buying unlocks only at the fourth win and ordinary play rarely reaches 50 successful counters, so the labour-saving unlocks (FR39) arrive at or after the end of Village Fête.
  evidence: `src/data/achievements.ts` (`fete-worse-than-death` unlocks bulk buy; `not-today-chippy` the auto-counter). The auto-counter rate is held for the friends' playtest (owner decision 2026-12-30). Counter success depends on #149.
  owner: story 16.5
  note: recommended: ask the playtest where repeated buying stops feeling like a decision, and when players first use each unlock; revisit an earlier "buy to next 10" (a `gds-gdd` change) only after that and the #149 decision.
- source_spec: GitHub issue #154, triage 2026-12-31
  summary: A proposed experiment: once a player reaches a level 10, let the cart equip one of two "specials" (Batch Prep, House Relish) so a Parish winner tries a different plan at Duck Pond.
  evidence: No document or code covers it. It adds a mechanic, save fields and balance (D34), and the reporter makes it depend on #149 and #151.
  owner: owner decision
  note: recommended: consider it in Phase 3 planning (`bmad-brainstorming` or `gds-gdd`, then `bmad-correct-course`) after the friends' playtest; not in Phase 2, whose epics were validated on 2026-12-31.

## Deferred from: code review of spec-11-1-tier-up-into-regions-2-and-3.md (2027-01-01)

- source_spec: `_bmad-output/implementation-artifacts/spec-11-1-tier-up-into-regions-2-and-3.md`
  summary: D1. Announce the new tier and unlocks during tier-up.
  evidence: Finding 16. `announceArrival` in `src/app/play-controller.ts:93–99` announces the location and rival. Tier labels are configured in `src/data/regions.ts:16,28,40`. The source spec and `epics.md:2986–2993` assign the tier-up dialog to Story 11.4.
  owner: story 11.4
  note: Cover the new tier, items and Batterside branch in the dialog and live-region announcement, including the bulk-buy message on the first tier-up.

- source_spec: `_bmad-output/implementation-artifacts/spec-11-1-tier-up-into-regions-2-and-3.md`
  summary: D2. Suspected intermittent desktop Sausage Catch announcement timing miss.
  evidence: FINISH local integration measured 924 ms against a 950 ms minimum in `tests/e2e/accessibility.spec.ts:499,517`. The focused run passed in both projects. CI integration passed on `d1a8d23` in run 53190370427, job 164714179636. The cue scheduler and the timing assertion are unchanged from the base.
  owner: unassigned
  note: TEA test review can compare cue emission timestamps with DOM mutation timestamps if the miss reproduces. Keep the timing assertion in force.
