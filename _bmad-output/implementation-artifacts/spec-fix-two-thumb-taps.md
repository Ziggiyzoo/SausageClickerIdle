---
title: 'Count every tap on Click Grill Master, including overlapping two-thumb taps'
type: 'bugfix'
created: '2026-12-30'
status: 'in-review'
route: 'oneshot'
review_loop_iteration: 0
baseline_commit: '82b3b94e5af40fb7f2d5cfe26bb9446409f531c7'
context:
  - '{project-root}/_bmad-output/planning-artifacts/game-architecture.md'
  - '{project-root}/docs/standards/accessibility-web.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Issue #131: on a phone, tapping Click Grill Master fast with two thumbs stops counting after 2 to 20 taps, and it does not count again until the player pauses. The button counts only the native `click` event, and a browser sends no `click` for a tap that overlaps another finger. Measured in Chromium's phone emulation, 11 alternating thumb taps (each landing before the other thumb lifts) gave 11 `pointerup` events and 0 `click` events.

**Approach:** Count each touch on the lift of its own finger (`pointerup` with `pointerType` `touch`, released over the button) instead of waiting for `click`, and stop the `click` that a lone tap still produces from counting it a second time. Mouse, pen, keyboard (Enter, held Enter, Space) and assistive-technology activation keep counting through `click` as now. `.click-button` gets `touch-action: manipulation`, so quick taps are never read as a double-tap zoom; pinch zoom is left alone (WCAG 1.4.4).

Decisions (owner default: take the recommended option, memory of 2026-12-26):
- A touch counts on lift, not on press (WCAG 2.5.2 Pointer Cancellation): a finger that slides off the button before it lifts, or a touch the browser cancels for a scroll or pinch, counts nothing.
- The core click cap (`CLICK_CAP` 15 a second, `CLICK_BURST` 2) is unchanged; a tap over it still says "Too fast".
- No save change: `SCHEMA_VERSION` does not bump, because nothing a save holds or may hold changes.

</frozen-after-approval>

## Implementation Notes

- **Files:** `src/ui/ClickArea.tsx` (touch `pointerup` counts when lifted over the button; every `touchend` cancels the follow-up `click`), `src/ui/app.css` (`touch-action: manipulation` on `.click-button`), `tests/e2e/touch.spec.ts` (new), `game-architecture.md` (the Click Grill Master input rule, beside held Enter and Space).
- **Reproduced first.** The new e2e tests send raw touches through the DevTools protocol (`Input.dispatchTouchEvent`), because Playwright's `tap()` cannot hold one finger down while another lands. Before the fix, 10 overlapping two-thumb taps counted 0, and the cap and `touch-action` tests failed too.
- **Surprise 1: a short slide off the button still earns a native `click`.** Chromium sends `pointercancel` once a finger moves past its touch slop (about 15 px here), because `manipulation` allows a pan. A finger that drifts 3 to 10 px past the edge gets no `pointercancel`, and the browser still sends a `click`. A first version cancelled the `click` only after a counted lift, so such a slide counted once through `click`, against the Intent's "slides off counts nothing". The slide-off test now stays inside the slop. It failed on that version (received 1), and the fix cancels the `click` at every `touchend` on the button. This also removes a flag that assumed each lift's `pointerup` comes before its `touchend`. Chromium sends them in that order, and the cancel no longer relies on other browsers doing the same.
- **Surprise 2: the first cap test depended on timing.** It counted alternating taps against `CLICK_BURST + 2`, but the protocol's round trips spread 12 lifts over about 0.4 s, so the bucket refilled and 7 counted. That is correct core behaviour. The test now lifts five fingers in one protocol message, so only the burst can pay, and the refused last lift leaves "Too fast" showing.
- **Mutation checks.** Each was made by hand and reverted; every one failed at least one test.
  - Remove the `touchend` cancel: the lone-tap and slide-off tests fail.
  - Remove the `liftedOver` check: the slide-off test fails.
  - Count on `pointerdown`: the slide-off and cancel tests fail.
  - Remove `touch-action`: the double-tap-zoom test fails.
- **Side effect:** cancelling at `touchend` also cancels the compatibility mouse events, so a tap no longer moves focus to the button. Focus starts on the button (`focusFirst`) and stays wherever keyboard or assistive technology moved it.
- **Not covered by automation:** WebKit (iOS Safari). Playwright's WebKit build cannot send overlapping touches through a protocol, so only Chromium's phone emulation is exercised. The `touchend` cancel does not depend on the order in which a lift's `pointerup` and `touchend` arrive, so the iOS risk is limited to `touch-action` and `pointerup` support, both shipped since iOS 13.
- **Claims and the tests that check them** (`tests/e2e/touch.spec.ts`, portrait-phone project):
  - Overlapping touches each count on their own lift: "overlapping two-thumb taps each count".
  - A lone tap's `click` does not count it a second time: "a lone tap counts once, not again through the click that follows it".
  - A finger that slides off counts nothing (WCAG 2.5.2): "a touch that slides off the button before it lifts counts nothing (WCAG 2.5.2)".
  - A touch the browser cancels counts nothing: "a touch the browser cancels counts nothing".
  - The core cap is unchanged and still says "Too fast": "taps over the cap still meet the core cap and say so".
  - `touch-action: manipulation`: "the button is never read as a double-tap zoom".
  - Mouse, keys and assistive technology still count through `click`: the existing e2e suites (`play.spec.ts` and `keyboard.spec.ts` among them) and the unit tests, all passing (562 e2e on both projects, 4341 unit).
  - `SCHEMA_VERSION` does not bump: no file under `src/core/save/` changed.
- **Serves** FR5 (Grill Master is a click item that pays Cash) and FR6 (counted clicks capped inside the core, unchanged), goal G1 (`epics.md`).

**After the build's own review** (Review Triage Log, rows 1 to 12). These notes supersede the `touchend` cancel, the side effect and the WebKit note above.

- **The follow-up `click` is ignored, not cancelled.** Cancelling it at every `touchend` broke two things. A stylus that sends touch events as well as `pen` pointer events (iPad, Android) lost its `click` and counted nothing. And a tap no longer moved focus, so focus stayed on whatever field or button an earlier tap had focused. The button now records the `pointerType` of its latest `pointerdown`. A `click` that follows a touch press is ignored, because its lift already counted or slid off. A `click` with `detail` 0 (a key, assistive technology) always counts, even when an overlap or a pan left a touch press as the latest. Nothing cancels anything, so a tap focuses the button as before, and a pen counts through its `click` wherever it sends touch events. The Intent's "pen ... keep counting through `click`" holds again.
- **Trap:** the `click` cannot say which pointer made it. In Playwright's WebKit build at iPhone SE size, a lone tap's events were `pointerdown(touch) touchstart pointerup(touch) touchend click(mouse)[detail 1]`, so the `click`'s own `pointerType` reads `mouse` after a touch. That is why the press type is read at `pointerdown`.
- **`touch-action: pan-x pan-y`, not `manipulation`** (Spec Change Log, entry 1). Under `manipulation`, two thumbs that moved 20 px or more apart while both were down became a pinch, which cancelled both touches. Of 10 overlapping taps, 2 counted at a 20 or 30 px spread and 10 at 10 px. Under `pan-x pan-y`, all 10 counted at every spread. Chromium never double-tap-zooms this page under any value: with `auto`, two quick taps counted 2 and `visualViewport.scale` stayed 1. So the computed value stays the check for that half.
- **"Greys out" (issue #131).** No style greys the button: `app.css` has no `:active`, `:disabled` or tap-highlight rule for it, and it is never disabled. The likely cause is the browser's tap highlight, which is grey in iOS Safari and shows while a finger is down. Overlapping taps keep a finger down, so the highlight stays and nothing counted. The fix leaves the highlight as it is; taps now count while it shows. This is unverified: the issue names no device or browser, so the PR asks.
- **WCAG.**
  - 2.5.2: the press does nothing, the lift over the button counts, and sliding off or a pan aborts.
  - 2.5.6 (AAA, assessed per story): touch, pen, mouse, keys and assistive technology all work at any time and in any mix. A key press after overlapping taps counts (tested).
  - 1.4.4: browser zoom and text size are untouched, and a pinch that starts off the button still zooms.
  - 2.5.5: the target is unchanged.
- **Event mix the protocol cannot send.** Two tests replay synthetic events in a browser's order: a stylus with touch events, and touch pointers with touch events off. Each drops the `click` when its `touchend` was cancelled, as a browser does. Both failed on the `touchend`-cancel version: the stylus counted 0 and the touch tap counted 2.
- **Mutation checks, final code** (each made by hand and reverted):

  | Mutation | Tests that fail |
  |---|---|
  | `click` counts directly, with no press check | lone tap, slide-off, touch events off |
  | No `liftedOver` | slide-off |
  | Counts on `pointerdown` | slide-off, pan, system cancel |
  | No `detail` check | key after overlapping taps |
  | Pen counts on its lift | pen tap, stylus with touch events |
  | `touch-action: manipulation` | spreading thumbs, computed value |

- **WebKit, run once by hand** (Playwright 1.66.1 WebKit, the iPhone SE (3rd gen) descriptor, a throwaway config not committed): a lone `tap()` counted once and focused the button, Enter then counted once, and the computed `touch-action` was `pan-x pan-y`. The overlap, pinch and slide tests need the DevTools protocol, so they run in Chromium only.
- **Claims and the tests that check them, final** (`tests/e2e/touch.spec.ts`; skipped unless the project has touch and runs Chromium):

  | Claim | Test |
  |---|---|
  | Overlapping touches each count | "overlapping two-thumb taps each count" |
  | Spreading thumbs are no pinch | "overlapping taps whose thumbs spread apart each count, and are never a pinch" |
  | Core cap unchanged, says "Too fast" | "taps over the cap still meet the core cap and say so" (exactly `CLICK_BURST` of five simultaneous lifts) |
  | A lone tap counts once | "a lone tap counts once, not again through the click that follows it" |
  | A tap moves focus | "a lone tap moves focus to the button, as any tap on a button does" |
  | Slide-off counts nothing (WCAG 2.5.2) | "a touch that slides off the button before it lifts counts nothing (WCAG 2.5.2)" |
  | A pan counts nothing | "a touch that pans along the button counts nothing, though it lifts over it" |
  | A cancelled touch counts nothing | "a touch the system cancels counts nothing" |
  | Keys still count after taps | "a key press after overlapping taps still counts" |
  | Pen counts through `click` | "a pen tap counts once, through its click"; "a stylus that also sends touch events (iPad, Android) counts once" |
  | Touch events off | "a touch tap in a browser with touch events off counts once" |
  | No double-tap zoom or pinch | "the button is never read as a double-tap zoom or a pinch" |
  | Mouse, keys, assistive technology | the existing e2e and unit suites |
  | No `SCHEMA_VERSION` bump | no file under `src/core/save/` changed |

- **An existing test's setup changed.** The row 1 patch keeps the latest press type in a `useRef`, and `src/ui/useGame.test.ts` ("no source under src/ui keeps state of its own except the allowed UI-only ones") failed with `ClickArea.tsx` listed. The press type is input handling, never game state: nothing reads it but the button's own `click` handler, and it never reaches the store or a save. Its `ALLOWED` set goes from `['ui/TabBar.tsx', 'ui/useGame.ts']` to `['ui/TabBar.tsx', 'ui/ClickArea.tsx', 'ui/useGame.ts']`, and the architecture's rule on component state (7.3 Rendering) names it beside the selected tab. Keeping it on the element (a `data-` attribute) would pass the heuristic while hiding the same state from it, so it was not done. The PR lists the change with its before and after values.

## Spec Change Log

1. **2026-12-30, build review row 3.**
   - **Frozen claim found false:** the Approach says "`.click-button` gets `touch-action: manipulation` ... pinch zoom is left alone (WCAG 1.4.4)". With `manipulation`, two thumbs moving apart during an overlap become a pinch, the browser cancels both touches, and only 2 of 10 taps count. That is the issue's symptom again.
   - **Amended:** the button gets `touch-action: pan-x pan-y`. It still never double-tap-zooms, and a pinch that starts on the button does not zoom. A pinch elsewhere on the page, browser zoom and text size are unaffected, so WCAG 1.4.4 still holds.
   - **Avoids:** fast two-thumb tapping with any spread losing most of its taps.
   - **KEEP:** counting on the lift over the button, and the core cap unchanged.
   - The frozen text is unchanged; the PR asks the owner to confirm.

## Review Triage Log

**Build's own review** (bmad-build oneshot, 2026-12-30): the uncommitted worktree against `82b3b94`, a change of about 16.6 kB.
- **Layers:** only the Blind Hunter ran, as an independent subagent at the session's model. The oneshot route has no Edge Case Hunter, Verification Gap or Acceptance Auditor; they run in the independent `bmad-code-review` pass below.
- **Findings:** 12. Nine patched (rows 1 and 2 share a root cause), two deferred to `deferred-work.md`, one rejected.

| # | Layer | Finding | Verdict | Disposition |
|---|---|---|---|---|
| 1 | Blind Hunter | A stylus that sends touch events (iPad, Android) counts nothing, because `touchend` cancels its `click` and `pointerup` skips `pen`. A touch pointer with touch events off counts twice. | high | Patched (shares a root cause with row 2: the `click` was cancelled, not ignored). The button ignores the `click` that follows a touch press. Tests: the stylus replay (0 on the previous version), touch events off (2 on the previous version), and the pen tap (2 if pen counts on its lift). |
| 2 | Blind Hunter | A tap no longer moves focus, so focus stays on a field or button an earlier tap focused. | medium | Patched with row 1. "a lone tap moves focus to the button, as any tap on a button does" failed on the previous version. |
| 3 | Blind Hunter | Thumbs that spread apart during an overlap pinch, and both touches are cancelled. | medium | Patched. Measured: 2 of 10 counted at a 20 px spread. `touch-action: pan-x pan-y`, Spec Change Log entry 1. "overlapping taps whose thumbs spread apart each count, and are never a pinch" counts 2 of 10 under `manipulation`. |
| 4 | Blind Hunter | The "browser cancels" claim is tested only with a platform `touchCancel`, not a pan or pinch. A slide that leaves and comes back is untested. | low | Patched. "a touch that pans along the button counts nothing, though it lifts over it" fails when counting on `pointerdown`. The `touchCancel` test is renamed to "the system cancels". The pinch case is row 3. A slide that leaves and comes back counts within the slop, as a native button does, and past the slop it is a pan. |
| 5 | Blind Hunter | The cap test's bounds (1 to `CLICK_BURST + 1`) are looser than the behaviour. | low | Patched. The five lifts are handled in one task, so it asserts exactly `CLICK_BURST`. Stable over five repeats of the file (65 of 65). |
| 6 | Blind Hunter | WebKit is not covered at all. | medium | Deferred. Playwright's WebKit was run once by hand (Implementation Notes): a lone tap counted once, focused the button and logged the event order. A WebKit project in CI is the existing owner-decision entry from `spec-fix-cloudflare-pages-deploy.md`. A new entry adds this file's tap checks to that project. |
| 7 | Blind Hunter | The issue's "greys out" is never explained. | low | Patched in the notes: no style greys the button, and the likely cause is the browser's tap highlight held by overlapping fingers. Unverified; the PR asks for the device. |
| 8 | Blind Hunter | Other buttons (Buy) get no `click` when tapped while a thumb is down on Grill Master. | medium | Deferred. Pre-existing: it is the same browser rule, and those buttons predate this fix. Entry in `deferred-work.md`, `owner: owner decision`. |
| 9 | Blind Hunter | The double-tap-zoom test reads CSS instead of testing behaviour. | false | Chromium never double-tap-zooms this page: with `touch-action: auto`, two quick taps counted 2 and the scale stayed 1. A behavioural test could not fail. The computed value does fail without the CSS, and the pinch half now has the behavioural test from row 3. Rejected. |
| 10 | Blind Hunter | The skip guard checks touch only; a WebKit phone project would fail on `newCDPSession`. | low | Patched: the tests skip unless the project has touch and runs Chromium. |
| 11 | Blind Hunter | The `cancelable` guard and the `pen` exclusion are untested. | low | Patched. The `cancelable` guard went with the `touchend` handler. The pen tap and stylus tests cover `pen`, and the key-after-overlap test covers the `detail` check. Every branch fails a test when mutated (Implementation Notes). |
| 12 | Blind Hunter | The spec names no FR, has no `baseline_commit`, has no accessibility standard in `context`, has no WCAG 2.5.6 assessment, and has no Spec Change Log, Verification or review logs. | low | Patched in this file. |

## Verification

**Commands:**
- `npx playwright test tests/e2e/touch.spec.ts --project=portrait-phone`: expected 13 passed.
- `npm run test:e2e`: expected all passed, with the 13 touch tests skipped on `desktop`.
- `scripts/toolchain-check.sh` and `make lint unit`: expected both pass.

**Manual checks:**
- On a phone (the owner's iPhone SE when it is available), tap Click Grill Master fast with two thumbs. Every tap under 15 a second should count. Above that, "Too fast" shows and the button keeps counting.
