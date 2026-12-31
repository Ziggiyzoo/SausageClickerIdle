---
title: 'One page saves the game: a page opened later takes over, and an earlier one stops'
type: 'bugfix'
created: '2026-12-31'
status: 'in-review'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: '47ab0e7'
context:
  - '{project-root}/_bmad-output/planning-artifacts/game-architecture.md'
  - '{project-root}/docs/standards/failure-paths.md'
  - '{project-root}/docs/standards/accessibility-web.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The owner reports that the game sometimes does not save on a phone, while it saves fine on a PC (conversation, 2026-12-30). Every open page of the game writes the one save (`sc:save:current`) from its own memory, with no check on whether another page has saved since. A page left in the background keeps its 30 s autosave timer (Android Chrome throttles it but runs it), and a phone resumes frozen pages later, so an old page writes its older game over progress made in a newer one. Reproduced on `47ab0e7`: page B saved 11 clicks, then page A's timer wrote 1 over it.

**Approach:** The page that loaded most recently owns the save. Loading records a random page id under its own key, `sc:save:owner`, before the save is read. Before every write, and whenever the page becomes visible or another page changes that key, the autosave asks whether this page still owns the save. A page that has lost it writes nothing more. It stops its autosave and runtime, and tells the player the game was opened in another tab or window, with a Reload button that continues from the latest save.

Decisions (owner default: take the recommended option, memory of 2026-12-26):
- **The newest page wins, not the first page to write.** A link that opens the game in a new tab leaves the old tab in the background, where its timer usually saves first. "First writer wins" would stop the tab the player is using.
- **Ownership is a platform port** (`SaveClaim`: `take`, `held`, `onLost`), because `held` must be synchronous. A `hidden` or `pagehide` save cannot wait for an asynchronous read. The web version reads `localStorage` and listens for the `storage` event. The memory platform has a fake.
- **Fail open.** If the owner key cannot be read or written, or it has been removed, the page saves as it does today. Storage that refuses a short key is already failing the save, and the existing "could not be saved" message covers that.
- **Not checked: an import from the failed-load screen** (`commitToFailed`). It is an explicit "replace my game", and the page reloads after it and takes ownership.
- **Known loss (not fixed here).** Progress made in an earlier page since its last save is lost when a later page loads while the earlier one is still showing (two windows side by side). Switching tabs hides the earlier page, which saves it first.
- **No save change:** `SCHEMA_VERSION` does not bump. The owner key is not part of the envelope, and export and import do not carry it.

## Boundaries & Constraints

**Always:** A `hidden` or `pagehide` write is still issued in the same task. A single open page writes exactly the save keys it writes today. The message is an undismissable alert with a Reload button at least 44 px (WCAG 2.5.8, 4.1.3), and it shows no error text. `core/` stays pure; `runtime/` imports only the port.

**Never:**
- Change the save envelope, `SAVE_KEYS` or the backup rotation.
- Hold a lock with a lease or heartbeat.
- Use `BroadcastChannel`.
- Handle the other phone-only causes in this fix: two origins, a home-screen app's own storage, iOS's 7-day storage cap, private browsing. They are recorded for the owner.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior |
|---|---|---|
| Takeover heard | A running; B loads | A stops at once, writes nothing more, and shows the alert |
| Takeover missed | A frozen or cached; B loads | A's next write of any reason, or A becoming visible, finds it; A writes nothing and stops |
| Reload | A stopped; player presses Reload | A takes ownership and loads B's latest save |
| Owner key unreadable, refused or removed | storage throws, or the key is absent | The page keeps saving (fail open) |
| Other key changes | `storage` event for another key | Ignored |
| Listener throws | the shell's `onSuperseded` throws | Reported; autosave and runtime still stopped |

</frozen-after-approval>

## Code Map

- `src/core/ports/save-claim.ts` (new), `index.ts`, `platform.ts` -- the `SaveClaim` port and `Platform.saveClaim`.
- `src/platform/web/save-claim.ts` (new), `index.ts` -- the `localStorage` key, the random id and the `storage` event.
- `src/platform/memory/save-claim.ts` (new), `index.ts` -- the fake, with `takeElsewhere()` (heard) and `takeElsewhereQuietly()` (missed).
- `src/runtime/autosave.ts` -- the `held()` check in `saveNow`; `onLost` and `onVisible` while started; `onSuperseded`, called once.
- `src/app/boot.ts` -- `take()` before `store.load()`; on superseded, stops the runtime and calls `BootDeps.onSuperseded`.
- `src/app/problems.ts`, `src/ui/Problems.tsx`, `src/app/main.ts` -- the `superseded` state, its alert, and the wiring.
- `game-architecture.md` 9.2 -- the ownership rule.

## Tasks & Acceptance

**Execution:**
- [x] `tests/e2e/two-tabs.spec.ts` -- write the failing tests first (ATDD).
- [x] The port, the two adapters, and the autosave, boot and shell changes above, each with unit tests. The tests cover the matrix and the failure-path checklist (failure-paths.md):
  - A listener throws: covered by the matrix.
  - Stopped, restarted or never started: a stopped autosave hears nothing; after `stop` then `start`, the first save checks again; before `start`, `saveNow` still checks.
  - Bad input: a foreign or absent value, a `null` event key from `clear()`.
  - Time not finished: the owner key is taken before the load reads, and a web write is synchronous.
  - A step fails mid-loop: not applicable, because nothing loops.
- [x] Architecture 9.2 and `deferred-work.md` -- document the rule; record the other phone causes with `owner: owner decision`.

**Acceptance Criteria** (e2e in `two-tabs.spec.ts`, unit in the files named):
- AC1: Given page A running, when page B loads, then A writes no save key again. Its `hidden` save does not replace B's save. ("a page opened later takes over saving, and the earlier page stops at once and says so")
- AC2: Given AC1, then A shows the alert and Reload, and its game controls are gone. (same test; `Problems` and `App` unit tests)
- AC3: Given A missed the takeover, when A hides, then nothing is written, and A then stops and says so. ("a page that missed the takeover writes nothing when it hides"; autosave unit tests for every `SaveReason` and for `onVisible`)
- AC4: Given A stopped, when the player presses Reload, then A shows B's progress and B stops. ("Reload carries on here from the latest save")
- AC5: Given one page, then its saves are unchanged. ("a single page stores the save keys it always has, and its owner key besides"; the existing suites, whose test bodies are unmodified)

## Implementation Notes

**Serves** FR29 (autosave every 30 s, on hidden, on `pagehide`, and before Move on and import), goal G1 (`epics.md`). A save that another page overwrites is an autosave that did not keep the game.

**Red first.** On `47ab0e7` all five tests in `tests/e2e/two-tabs.spec.ts` fail, on `portrait-phone` and `desktop` (10 of 10). The first four were seen red before the fix was written. The fifth, "a single page stores the save keys it always has, and its owner key besides", was added in the build's own review and seen red on `47ab0e7` in the independent review's rerun: no `sc:save:owner`. "writes nothing when it hides" fails on the saves themselves: page A's hidden save wrote its 1 click over page B's 11. The other three fail because no alert shows. After the fix all five pass on both projects.

**Claims and the tests that check them** (unit files under `src/`):
- Takeover heard: e2e "a page opened later takes over saving..."; `app/autosave.test.ts` "a page told of the takeover stops at once, then says so once, after the callback that told it"; `app/boot.test.ts` "stops the runtime and the autosave when a later page takes the save".
- Takeover missed, every reason: `autosave.test.ts` "saveNow(%s) writes nothing once the claim reads as taken" (all six `SaveReason`s); "a timer save on a page that missed it..."; "refuses the save that hide raises, through the runtime checkpoints" and the same for `pageHide`, one page event per case; e2e "writes nothing when it hides" (`pagehide` on a page that is already hidden, so only the check before the write can stop it).
- Takeover missed, page shown: `autosave.test.ts` "a page that missed the takeover finds out when it is shown again"; e2e "stops when it is shown again".
- Reload: e2e "Reload on the stopped page carries on there from the latest save, and the other page stops"; `boot.test.ts` "takes the save before it reads one" and "takes the save on a boot whose keys all failed, too".
- Fail open: `platform/web/save-claim.test.ts` "fails open" (before take, take refused, a later take refused, key unreadable, key removed).
- Other key changes: `save-claim.test.ts` "is not told for another key, for a cleared store..." and "reads nothing for another key's write".
- Listener throws: `autosave.test.ts` "reports a takeover listener that throws"; `boot.test.ts` "reports a shell listener that throws, with the runtime and the autosave stopped all the same" and "still says so when stopping the runtime throws".
- Failure-path checklist: "a stopped autosave hears no takeover", "checks again after stop and start", "checks before start too", "stays stopped when the claim later reads as held again, and says so only once".
- The message: `ui/shell-failure.test.ts` "the taken-over message" (exact text, one alert, no error or diagnostics wording, Reload of 44 px outside the alert, nothing to dismiss) and "hides the game the same way when another page has taken the save"; `app/problems.test.ts` "a game taken over by another page"; e2e axe scan of the stopped page, and the Reload button's measured box of at least 44 px. Axe's own target-size rule passed a 10 px Reload with space round it, so the box is measured.
- A single page saves as before (AC5): e2e "a single page stores the save keys it always has, and its owner key besides" (exactly `sc:save:current` and `sc:save:owner` after a hidden save; it fails when boot takes no claim); the existing suites pass with their test bodies unmodified; and `autosave.test.ts` "a page that keeps the claim saves as before". `autosave.test.ts`'s shared `setup` gained an optional `onSuperseded`; no existing call passes it.
- Fakes: `platform/memory/memory.test.ts` "fake save claim".

**Mutations, each caught by the tests above:** the `held()` check in `saveNow`; the sticky `superseded` check; the `onLost` subscription; the `onVisible` check; the `superseded` guard in `start`; the once-only guard in `yieldSave` (survived at first, so "stays stopped..." now also counts `onSuperseded`); `onSuperseded` called synchronously; `take()` in boot; either half of boot's stop-then-tell; in the web claim, the absent-key, not-taken and unreadable fail-opens, the key filter on the `storage` event (survived at first, so "reads nothing for another key's write" was added), the `held()` check in the listener, the refused-take reset, and the platform's injected store; in the shell, the takeover text, the hidden save notice, and each line of `problems.superseded()`; and a Reload button shrunk to 10 px.

**Beyond the spec's words, within its intent:**
- A stopped page that was taken over no longer shows its own "could not be saved" notice: the other page saves the game now, so the notice would be stale. A game stopped by an error still shows it.
- A forced save (`moveOn`) that is the first to find a missed takeover reports a `SaveWriteError` with no failed keys, as any forced save of a stopped game does (Story 7.6). It goes into the diagnostics log only; the player sees the takeover message.
- `problems.superseded()` logs nothing: nothing went wrong.
- The web adapter's id is 128 random bits from `crypto.getRandomValues`, with `Math.random` only where there is no `crypto`. It needs to be unique, not secret: any script of the origin can write the save keys anyway.

**After the independent review** (Review Triage Log, rows 22 to 46). Where these notes differ from the ones above, these hold.
- Boot's stop-then-tell reports a throw from `runtime.stop()` (a bad clock) itself, then tells the shell, so a throw from the shell's listener can no longer replace it. `boot.test.ts` "reports both throws when stopping the runtime and the shell listener both fail" failed first: only the shell's error was reported.
- The `microtasks` helpers of `autosave.test.ts` and `boot.test.ts` waited a whole task (`setTimeout`), so no test pinned the "later microtask" that `AutosaveDeps.onSuperseded` documents. They now flush microtasks only. Mutation: telling the takeover from a `setTimeout` instead fails 19 tests.
- **Changes to existing tests**, with before and after:
  - `core/ports/ports.test.ts`: the compile-time tuple `PortNames` named eight ports and now names nine (`SaveClaim` added), and its comment says "all nine ports".
  - `app/autosave.test.ts`: the shared `setup` gained an optional `onSuperseded`, which no existing call passes.
  - No other existing test's body, bound, tolerance, time, count, seed or setup changed.

## Spec Change Log

1. **2026-12-31, build review rows 6 and 18.**
   - **Frozen claim narrowed:** the Approach says "A page that has lost it writes nothing more", and the Tasks' failure-path note relies on "a web write is synchronous". Both hold within one page. A browser may run two pages in separate processes, each holding its own copy of `localStorage` that the other's writes reach a few milliseconds late. In that window the older page still reads the claim as its own. A save it issues then can land after the newer page's read, and the newer page's next save replaces it.
   - **Amended:** nothing in the code. The comment in `src/app/boot.ts` and architecture 9.2 now name the window. Closing it needs a lock with a lease or a message between pages, which the Boundaries rule out.
   - **Bounded:** the window is milliseconds, it opens only when the newer page loads, and its cost is the frozen Known loss: the older page's progress since its last save. A player switching tabs hides the older page before the newer one loads, and that `hidden` save lands well before the newer page's read.
   - **KEEP:** `take()` before the load, and the check before every write.
   - The frozen text is unchanged; the PR asks the owner to confirm.
2. **2026-12-31, build review row 20.**
   - **Frozen citation wrong:** the Boundaries cite WCAG 2.5.8 for the 44 px Reload. 2.5.8 Target Size (Minimum) sets 24 px; 44 px is 2.5.5 Target Size (Enhanced), which `docs/standards/accessibility-web.md` adopts.
   - **Amended:** nothing. No code or test cites 2.5.8, and the e2e test measures 44 px.
   - The frozen text is unchanged; the PR asks the owner to confirm.
3. **2026-12-31, independent review row 30.**
   - **Frozen claim untrue:** the Boundaries say "A single open page writes exactly the save keys it writes today". Every page now also writes `sc:save:owner` as it loads, which the frozen Approach itself requires. AC5's test names the key, but this entry should have been made before the build relied on it, as AGENTS.md asks. It is made late, here.
   - **Amended:** nothing in the code. The save keys (`sc:save:current` and its three backups) are written as before. The owner key sits beside them, holds only a random page id, and is not part of an export.
   - The frozen text is unchanged; the PR asks the owner to confirm.

## Review Triage Log

**Build's own review** (bmad-build, 2026-12-31): the uncommitted worktree against `47ab0e7`, a diff of about 72 kB.
- **Layers:** Blind Hunter (14 findings), Edge Case Hunter (6, one a claim check) and Verification Gap (no gaps, one other finding). Each ran as an independent subagent at the session's model. bmad-build's review has no Acceptance Auditor; it runs in the independent `bmad-code-review` pass below.
- **Findings:** 21 rows. Eight patched (six groups: 5 with 17, 6 with 18), five deferred to `deferred-work.md` (three groups: 1, 7 and 8 share a root cause), seven rejected, one recorded in the Spec Change Log only. No finding needed a loopback.

| # | Layer | Finding | Verdict | Disposition |
|---|---|---|---|---|
| 1 | Edge Case Hunter | A page that boots hidden (a background tab, a prerender) takes the save, and the visible page in use stops and loses its unsaved progress. | medium | Deferred with rows 7 and 8: one root cause, `take()` on every boot whatever the page's visibility. The frozen Known loss covers any later page that loads while an earlier one is showing; its example, two windows side by side, undersells it. Architecture 9.2's limits now name these cases. The `deferred-work.md` entry recommends waiting for the page's first `visible` before taking the claim and loading. |
| 2 | Edge Case Hunter | "Start a new game" on the failed-load screen, after a later page took the save, plays up to 30 s before its first save stops it. | low | Rejected. It needs a failed load, a second page opened after it, and then a new game started on the first. The save is never overwritten, and only the new game's first seconds are lost. The fix would add a check to `start`. |
| 3 | Edge Case Hunter | A non-urgent save waiting on its re-read can be issued after the claim was lost, writing an older game over a newer save. | false | A save waits for a re-read only after a write of this page failed (`stale`, `save-store.ts:235`). The web adapter resolves each read in a microtask of the same task (`attempt` in `platform/web/storage.ts`). Another page's change reaches this page only as a later task, so nothing can change between the `held()` check and the write. |
| 4 | Edge Case Hunter | A Move on that is first to find a missed takeover logs "not written because the game is not running", which misleads. | low | Rejected. A running, visible page misses the `storage` event only in the milliseconds of row 6, and then the player must press Move on in that window. The log line goes to diagnostics only; the player sees the takeover message. The Implementation Notes record the behaviour. The fix would add a guard. |
| 5 | Edge Case Hunter | The e2e tests assume no 30 s autosave timer fires. In a slow run B's timer changes `savedAt` (a flaky failure), and a timer save could stop page A before test 3 shows it, so that test would pass without the check on becoming visible. | low | Patched with row 17. Test 3 now asserts that page A is still running before it is shown, as test 2 does, so a timer stop fails the test instead of passing it. A slow run still fails loudly. The file runs 10 tests in 13.8 s on two workers, about 3 s a test against a 30 s timer. |
| 6 | Edge Case Hunter | Claim check: "the owner key is taken before the load reads, so no older save lands after it" fails across processes, because each process caches `localStorage`. | low | Patched with row 18: the `boot.ts` comment and architecture 9.2 name the window. Spec Change Log entry 1. |
| 7 | Verification Gap | No verification gaps. Other finding: a page opened in a background tab, or duplicated or restored there, stops the page in use, a case the recorded Known loss does not name. | medium | Deferred with row 1. |
| 8 | Blind Hunter | Pages the player cannot see take the save: a Chrome prerender, a Ctrl-click or middle-click tab, a session-restore tab. A thrown-away prerender leaves nothing saving until Reload. | medium | Deferred with row 1. |
| 9 | Blind Hunter | A page whose load fails still takes the save from a working page, which then says the other page "now saves it". | low | Rejected. It needs a second page whose load fails while a working one runs (a key that cannot be read, a stale build), and the stopped page's Reload loads normally. Taking the claim only once the load succeeds would read the save before taking it, which the frozen Approach orders the other way, and it needs extra state. |
| 10 | Blind Hunter | Architecture 5.2 still says "three small ports" and has no `SaveClaim` row, so the Capacitor build would not see the port or its rule. | low | Patched: 5.2 lists `SaveClaim` as the fourth small port, with its web and Capacitor behaviour, and the table row names it. |
| 11 | Blind Hunter | The spec names no PRD goal or FR. | low | Patched: a "Serves" line (FR29, goal G1) at the head of the Implementation Notes, outside the frozen block, as in `spec-fix-two-thumb-taps.md`. AGENTS.md's planning rule requires it. |
| 12 | Blind Hunter | The Review Triage Log is empty although the status is `in-review`. | false | This triage writes the log. The reviewers read the diff before it existed. |
| 13 | Blind Hunter | Export on a stopped page offers that page's older game, and importing it later would roll the player back. | low | Rejected. Export and a later import are both deliberate. In the two-windows case, Export is the only way to keep what the stopped page played since its last save. A stopped page shows Export today for a core error too. |
| 14 | Blind Hunter | A takeover leaves almost no trace in Copy diagnostics. | low | Rejected. The diagnostics log is held in memory per page (`problems.ts`), so a line there would sit on the stopped page beside the alert that already names the cause. The misleading Move on line is row 4. |
| 15 | Blind Hunter | The phone paths are only imitated, and only in Chromium. A page restored from the back/forward cache is not handled by `Lifecycle`. | low | Deferred. Chromium-only e2e predates this fix, and a WebKit project is an open owner decision (`spec-fix-cloudflare-pages-deploy.md` entry). The fix's safety rests on the check before every write, which no page event gates and which e2e runs. A restore that fires no `visibilitychange` only delays the stop to the next save. A new entry adds `two-tabs.spec.ts` to the WebKit project. |
| 16 | Blind Hunter | Half of "refuses a hidden or a pagehide save" checks nothing: `hide()` already stops the autosave, so `pageHide()` never reaches the check. | low | Patched: `it.each` over `hide` and `pageHide`, each from a fresh setup, and each also asserts `onSuperseded` once. With the `held()` check removed from `saveNow`, both cases fail. |
| 17 | Blind Hunter | Two `aMisses` e2e tests depend on unstated timing (the 30 s timer). | low | Patched with row 5. |
| 18 | Blind Hunter | Comments and docs overstate the guarantee: across processes, `held()` can read true for a short time after another page's `take()`. | low | Patched with row 6. |
| 19 | Blind Hunter | A takeover removes the focused control and nothing moves focus, so it falls to `<body>`. The alert, inserted while the page is hidden, is unlikely to be announced on return. | medium | Deferred. The stopped view (`App.tsx`, unchanged here) has no focus row in `src/ui/focus.ts` for a core error either; a takeover reaches it more often. The `deferred-work.md` entry recommends a `gameStopped` focus row and an accessibility.spec.ts case for each cause of a stop. |
| 20 | Blind Hunter | The Boundaries cite WCAG 2.5.8 for 44 px; that is 2.5.5. | low | Recorded in Spec Change Log entry 2; the fix would edit this spec's frozen text. No code or test cites 2.5.8. |
| 21 | Blind Hunter | AC5's "existing suites, unmodified" cannot see a single page's stored keys change (the memory fake writes no claim), and `autosave.test.ts`'s `setup` was changed. `settings.spec.ts:178` now refuses the claim silently too. | low | Patched: e2e "a single page stores the save keys it always has, and its owner key besides" asserts exactly `sc:save:current` and `sc:save:owner`, and fails when boot takes no claim. AC5 and the notes now say the test bodies are unmodified and that `setup` gained an option. The `settings.spec.ts` point does not hold: that test makes `sc:save*` writes throw only after the page has loaded and taken its claim, so the claim is untouched and the test still checks a page whose save keys throw. |

**Independent review** (`bmad-code-review`, 2026-12-31): `47ab0e7..1f1a039`, reviewed in full mode against this spec.
- **Layers:** Blind Hunter (13 findings), Edge Case Hunter (6), Verification Gap (no gaps, one other finding) and Acceptance Auditor (5). Each ran as an independent subagent at the session's model.
- **Acceptance Auditor's verdict:** no acceptance criterion is violated. AC1 to AC5, the I/O matrix, the Always and Never lists and the Decisions are met. The records were unfinished: the "Red first" count (row 42), the undeclared change to `ports.test.ts` (row 43), this section and the status commit.
- **Findings:** 25 rows.
  - 8 rows patched, in 5 groups (24 with 35 and 44; 41 with 42).
  - 1 row deferred, with a new `deferred-work.md` entry.
  - 16 rows rejected: 9 false, 7 low and too rare to build for, or fixed only by changing frozen text.

| # | Layer | Finding | Verdict | Disposition |
|---|---|---|---|---|
| 22 | Blind Hunter | A page still running the build from before this fix never checks the claim, so until it is reloaded it can write its older game over newer progress. The phone in the report may hold such a tab. | medium | Deferred. No code in the new build can reach a page running the old one. The `deferred-work.md` entry and the PR ask the owner to close or reload every open tab of the game on each device after the deploy. |
| 23 | Blind Hunter | `start()` never checks `held()`, so a takeover in the gap between boot's `take()` and `start()` is found only at the first save. | low | Rejected, as build row 2. On the ordinary path the gap is microtasks of one task (build row 3), so a `storage` event cannot fall into it. Only "Start a new game" on the failed-load screen opens a longer gap, and there nothing is overwritten: the new game's first save stops it. The fix would add a check to `start`. |
| 24 | Blind Hunter | When `runtime.stop()` and the shell's listener both throw, the `finally` loses the stop's error (`boot.ts`). | low | Patched, with rows 35 and 44. `runtime.stop()` throws on a bad clock. Boot now reports that throw itself and then tells the shell, and "reports both throws when stopping the runtime and the shell listener both fail" checks both reach the report. |
| 25 | Blind Hunter | `superseded()` after `halted()` replaces the error message and its Copy diagnostics hint. | false | A core failure runs `routeFailures`, which calls `autosave.stop()` before `problems.halted()`. That removes the `onLost` and `onVisible` listeners, and `saveNow` returns before the claim check once the runtime is not running, so nothing calls `superseded()` after `halted()`. The other order cannot happen either: a takeover stops the runtime, so no core failure follows. Rejected. |
| 26 | Blind Hunter | If `onLost` or `onVisible` throws inside `start`, the runtime's two subscriptions leak, and a second `start()` subscribes twice. | false | Both throw only without a `window` or `document`, which a browser page always has. A throw there leaves `launch`, so that runtime never starts, and nothing calls `start()` on that autosave again; the failed-load screen's retry builds a new runtime and autosave. Rejected. |
| 27 | Blind Hunter | No test proves the takeover is told in a microtask: the `microtasks` helper is a `setTimeout`. | low | Patched. The helpers in `autosave.test.ts` and `boot.test.ts` flush microtasks only. Telling the takeover from a `setTimeout` now fails 19 tests. |
| 28 | Blind Hunter | The Reload e2e test never checks that the reloaded page saves, or that the other page's later hide leaves that save alone. | false | Both are pinned already. e2e test 2 checks that a stopped page's `hidden` save leaves the newer save alone, the same path with the roles swapped. The single-page e2e test checks that a page that has booted stores its save, and fails when boot takes no claim; a reload is the same boot. Rejected. |
| 29 | Blind Hunter | The owner key sits in the `sc:save` namespace; rename it to `sc:claim` while that is cheap. | false | No harm follows. No code reads keys by the `sc:save:` prefix: `save-store.ts` names `current` and its three backups, and the claim names its own key. Rejected. |
| 30 | Blind Hunter | The Boundaries' "A single open page writes exactly the save keys it writes today" is untrue (`sc:save:owner`), and the Spec Change Log does not say so. | medium | Patched: Spec Change Log entry 3, made late, and the PR lists it for the owner. |
| 31 | Blind Hunter | `sc:settings` has the same two-page overwrite, and a stopped page still draws Settings. | low | Rejected. The settings store writes its whole object from memory on a change, so a change made in an older page can undo one made in a newer page. That predates this fix, needs settings changed in two pages, and touches preferences, not progress. The fix would need a claim or a merge for settings. |
| 32 | Blind Hunter | The takeover message does not say that play since the last save is lost, or point to Export. | low | Rejected. The message says the page "will not save again" and that Reload carries on "from the latest save". Its words are frozen in this spec, and Export stays on the stopped page (build row 13). |
| 33 | Blind Hunter | The Review Triage Log lacks the independent review. | false | This section is that review, written by the review itself. Rejected. |
| 34 | Blind Hunter | The spec presents this as the fix for the phone, but the phone's own cause is unconfirmed. | low | Rejected as a change to the frozen Problem. The reproduction proves the mechanism, not that it is what the phone met. The PR says so plainly and lists the other phone causes recorded in `deferred-work.md`. |
| 35 | Edge Case Hunter | When both `runtime.stop()` and the shell's listener throw, the stop error is lost (`boot.ts:81-87`). | low | Patched with row 24. |
| 36 | Edge Case Hunter | A throw from `onLost` or `onVisible` inside the array literal in `start` leaks the runtime subscriptions, and a retry subscribes twice. | false | Rejected with row 26. |
| 37 | Edge Case Hunter | `superseded()` after `halted(error)` replaces the error text, the Copy diagnostics hint and the save-failing notice. | false | Rejected with row 25. |
| 38 | Edge Case Hunter | `createWebSaveClaim({ window: undefined })` falls back to the default `globalThis.window`, though the type offers `undefined` as "no window". | low | Rejected with row 39. `createWebPlatform` never passes `window`, so only a test meets it. Honouring an explicit `undefined` needs an `in` check. |
| 39 | Edge Case Hunter | The no-window test in `save-claim.test.ts` passes only because the tests run under Node. | low | Rejected. `vitest.config.ts` runs every file under `environment: 'node'`. Under a DOM environment that test would fail, not pass wrongly, since `onLost` would find a `window`. |
| 40 | Edge Case Hunter | An import from the failed-load screen, while a later page holds the claim, can be overwritten by that page's save before the reload takes the claim back. | low | Rejected. It needs a failed load, a later page running a game, and that page's save landing in the moment between the import's write and the reload's `take()`. Before this fix that page overwrote the import at every save; now only in that moment. The spec's Decisions leave `commitToFailed` unchecked, and the fix would pass the claim into `transfer.ts`. |
| 41 | Verification Gap | No verification gaps. Other finding: the "Red first" note counts four tests where there are five, and does not say the fifth was red on `47ab0e7`. | low | Patched, with row 42. The five tests were rerun on `47ab0e7`: 10 of 10 fail, the fifth on the missing `sc:save:owner`. The note says so. |
| 42 | Acceptance Auditor | The "Red first" count is four; it should be five. | low | Patched with row 41. |
| 43 | Acceptance Auditor | The change to `ports.test.ts` (eight ports to nine) is not declared as a change to an existing test. | low | Patched. The Implementation Notes ("After the independent review") and the PR list it with its before and after, beside the `setup` option. |
| 44 | Acceptance Auditor | If both `runtime.stop()` and `onSuperseded` throw, the `finally` error replaces the stop error. | low | Patched with row 24. |
| 45 | Acceptance Auditor | If `stop()` throws inside `yieldSave`, the microtask is never queued, so no alert shows. | false | `stop()` only deletes entries from the runtime's listener sets, removes DOM listeners and clears a timer, and none of these throws. Rejected. |
| 46 | Acceptance Auditor | AC3's e2e test covers `pagehide` only; `hidden` is checked by unit tests only. | false | No path goes unchecked. A visible Chromium page receives the `storage` event, so a page that missed the takeover is hidden or frozen. Its next events are `pagehide` (e2e test 3) or being shown, which stops it (e2e test 4) before it can hide again. The `hidden` refusal itself is unit-tested and caught by mutation (row 16). Rejected. |

**Frozen claims after the patches** (the Auditor's list, rechecked by the build):
- A page that loads later takes the save over, and the earlier page writes no save key again: held within one browser process. Narrowed across processes (Spec Change Log entry 1).
- A page that missed the takeover writes nothing, and stops when it next saves or is shown: held, by AC3's tests.
- The stopped page says so in an alert with Reload, and its game controls are gone: held, by AC2's tests.
- Reload carries on from the latest save, and the other page stops: held, by AC4's test.
- A `hidden` or `pagehide` write is still issued in the same task: held. The claim check is synchronous and comes before the write.
- A single open page writes exactly the save keys it writes today: does not hold. It also writes `sc:save:owner` (Spec Change Log entry 3). Its saves themselves are unchanged (AC5).
- An undismissable alert, a Reload of at least 44 px, no error text: held. The citation should be WCAG 2.5.5 (Spec Change Log entry 2).
- `core/` stays pure, and `runtime/` imports only the port: held, by dependency-cruiser in `make lint`.
- No save schema change: held. `SCHEMA_VERSION` does not bump.

## Verification

**Commands:**
- `npx prettier --check src tests && scripts/toolchain-check.sh && make lint unit` -- expected: exit 0.
- `npx playwright test tests/e2e/two-tabs.spec.ts` -- expected: fails before the fix, passes after.
- `npm run test:e2e` -- expected: the suite passes.
