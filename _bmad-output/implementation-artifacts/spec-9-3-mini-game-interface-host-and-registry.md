---
title: 'Story 9.3: Mini-game interface, host and registry'
type: 'feature'
created: '2026-12-25'
baseline_commit: 'a3ed7b4b2a9195bac2a04cd9785cd0fa2252c066'
status: 'in-progress'
route: 'dispatch'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Sausage Catch (9.4), the customers' bigger rewards (9.5) and the offline claims (9.6) all need a mini-game to run in, and nothing yet defines what a game is or how a session is timed, paused, limited and handed to a reward. Serves FR42 (epics.md, Story 9.3). WCAG 2.1.1 (a game completable from the keyboard) and 2.2.1 (Relaxed timing stretches the limit; a pause loses no time). Not balance-affecting: the harness never plays a mini-game (architecture 13.4) and no core rule changes.

**Approach:** Architecture 11, as built. `src/minigames/` (DOM-free) holds the `MiniGame` and `GameInput` types, a `createRegistry` that asserts `maxDurationMs <= 30000` and an unlock rule from config for every game, and a host `createSession` (`idle -> playing <-> paused -> finished`) that is stepped only through `advance(dtMs, inputs)`. `src/ui/input/` maps keyboard, pointer and on-screen buttons to `GameInput`. `src/app/minigame-controller.ts` runs a session on the frame scheduler and clock, pauses it on hidden or blur, and shows a Paused overlay with a Resume button. The host never pays: at the end it hands over `{ gameId, score }`, and only in `rewards: 'claim'` mode. Games are registered in 9.4; this story drives the host with a test and debug-build fixture game.

## Boundaries & Constraints

**Always:**
- `MiniGame<S>` is architecture 11's: `id`, `maxDurationMs`, `hint { primary, keys }`, `init(seed, { timeScale })`, `step(s, dtMs, input)`, `isFinished(s)`, `score(s)`. A game reads no DOM event, wall clock or `Math.random`.
- Registry: every game's `maxDurationMs` is finite, above 0 and at most 30000; ids are unique; every game has a config entry in `minigames` with an `unlock` rule (OD7). Config gains `unlock` per game: `{ kind: 'start' }` or `{ kind: 'dimension', dimension >= 2 }`; Sausage Catch is `{ kind: 'start' }`. A game over the limit fails a test (and `createRegistry` throws).
- Host: `timeScale` is read once at `start` (finite, at least 1) and fixed for the session; the limit is `maxDurationMs x timeScale`. The host accumulates `dtMs` and finishes at the limit whatever `isFinished` says, stepping the game only for the time left. A game is stepped in slices of at most 50 ms, so the result does not depend on the frame rate. `paused` ignores `advance`, so no time passes and none is lost; `pause` and `resume` outside `playing` and `paused` do nothing.
- Host validates what it is handed: a bad `dtMs` (negative, not finite) throws; a `GameInput` that is malformed (a point outside 0..1, a non-integer or negative select index, an unknown name) is dropped; at most 64 inputs per `advance`. The score the host reports is finite and at least 0 (`resolveBand` throws otherwise).
- `rewards: 'none'` offers no claim: the result's `claim` is `null`, and the controller renders no claim control. In `'claim'` mode the result carries `{ gameId, score }` and the controller's `open` requires an `onClaim` handler. The host and controller hold no dispatch and import no core action, and a test shows it cannot pay.
- Sessions are never saved. A closed or reloaded tab leaves no session: nothing is paid, no cooldown starts. Move on drops no mini-game state because the core holds none, and keeps `minigameReadyAt` (a time, not a boundary kind).
- Input layer (`src/ui/input/`): Space is `primary`; arrows or A, D, W, S are `left`, `right`, `up`, `down`; Enter is `confirm`; Escape is `cancel`; digits 1 to 9 are `select` 0 to 8; a pointer press inside the play area is `point` (0..1); on-screen Left, Right and Action buttons are `action`. Letter and digit keys honour the `keyboardShortcuts` setting (WCAG 2.1.4); arrows, Space, Enter and Escape always work. Keys with Ctrl, Alt or Meta are ignored.
- Pause: the page hiding (`Lifecycle.onHidden`) or the window blurring pauses; the overlay is labelled "Paused" with a native Resume button that takes focus; Resume returns focus to the play area. A polite live region announces "Paused" and the finish.
- Never `SCHEMA_VERSION`: stays 4 (see Implementation Notes). `RELAXED_TIME_SCALE` must be at least 1 in the config schema (closes the skip-bound entry).

**Never:** Sausage Catch or any real game, a fake game in the release registry or release bundle, paying, a cooldown, the customer's session link (OD6, 9.5), saving a session, a new dependency, a change to `.github/workflows/`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected | Error Handling |
|----------|--------------|----------|----------------|
| Limit | game never finishes, `timeScale` 1 | finished at `maxDurationMs`, `finishedBy: 'limit'` | N/A |
| Relaxed | `timeScale` 2 | finished at 2 x `maxDurationMs`, past 30000 allowed | N/A |
| Game ends | `isFinished` true early | finished at once, `finishedBy: 'game'` | N/A |
| Big dt | one `advance` far past the limit | game stepped only to the limit | N/A |
| Pause | hidden or blur while playing | no stepping, no time lost on resume | pause when not playing is a no-op |
| Resume | resume button | `playing`, elapsed unchanged | N/A |
| Closed tab | page reloaded mid-game | no session, state and cooldown unchanged | N/A |
| None mode | session ends with `rewards: 'none'` | `claim` null, no claim control | N/A |
| Claim mode | session ends | `{ gameId, score }` handed over, nothing paid | N/A |
| Keyboard run | Space, arrows, digits only | any registered game finishes | N/A |
| Bad input | point (2, 0.5), select -1, NaN dt | input dropped; dt throws | RangeError |
| Registry | game with 30001 ms, no config entry, duplicate id | `createRegistry` throws | names the game |

</frozen-after-approval>

## Code Map

- `src/minigames/types.ts`, `registry.ts`, `host.ts` -- new: types, `createRegistry` (+ `GAMES`, empty in release, one line per game), `createSession`. `src/minigames/fixture.testing.ts` -- the test game (never imported by release code).
- `src/core/config/schema.ts`, `fixture.ts`, `src/data/minigames.ts` -- `unlock` per game; `RELAXED_TIME_SCALE >= 1`. Tests: `config.test.ts`, `data.test.ts`.
- `src/ui/input/` -- new: `keys.ts`, `pointer.ts`, `queue.ts`. `src/ui/MiniGameHost.tsx` -- play area, on-screen buttons, Paused overlay, result. `src/ui/App.tsx` -- `miniGame` prop. `src/app/render-guard.ts` -- `miniGameProps`.
- `src/app/minigame-controller.ts` -- session on `frames` and `clock`, hidden and blur, focus, `isOpen` and `onOpenChange` (for 9.5). `src/app/main.ts`, `src/debug/` -- wiring; debug-build "Mini-game host check" opens the fixture game; e2e probe gains `minigameReadyAt`.
- `src/core/state/moveon.ts` and its tests -- the cooldown survives Move on (test only).
- `_bmad-output/implementation-artifacts/deferred-work.md`, architecture 11, GDD, `docs/standards/testing.md` -- entries, wording.

## Tasks & Acceptance

**Execution:**
- [x] failing tests first, in their own `test:` commit -- ATDD
- [x] config `unlock` and `RELAXED_TIME_SCALE >= 1`
- [x] `src/minigames/` types, registry, host, fixture game
- [x] `src/ui/input/`, `MiniGameHost.tsx`, controller, main and debug wiring
- [x] e2e: Paused overlay, keyboard-only run, closed tab, none mode
- [x] deferred-work entries, docs, schema decision

**Acceptance Criteria:**
- Given the AC list of Story 9.3 in epics.md, when the tests run, then each criterion maps to a named test (the PR table).

## Implementation Notes

Built 2026-12-25 on `agent/story/9-3-mini-game-interface-host-and-registry`, **stacked on PR #98 (Story 9.2, unmerged)** from `agent/story/9-2-free-customer-rewards` at `a3ed7b4`. Red `test:` commit `e803748`, then the feature commits.

- **Schema decision (OD5):** `SCHEMA_VERSION` stays 4. A session is shell memory and never saved; the core gains no state and no action; the only new data is the config's `unlock` per game (config, not payload). The config hash changes, so `tests/fixtures/reports/phase1.json` was regenerated: only the 20 `configHash` lines moved (every profile and seed; no number, stage, target or verdict changed, the harness never plays a mini-game). `src/core/config/config.test.ts` re-pins the tiny config hash (`70232e24c9fbe353` to `52bf555913e75739`). No migration step, no fixture.
- **Unlock rule (OD7):** `unlock: { kind: 'start' } | { kind: 'dimension', dimension >= 2 }` on each `minigames` entry (schema, `src/data/minigames.ts`, the tiny fixture). The `dimension` kind is the GDD's Order Memory ("Unlocked at dimension 2"); it has no player dimension to read before Phase 2, so `registry.unlocked({ dimension })` takes the dimension as a parameter and callers pass 1. Owner to confirm the shape.
- **No fake game in the release registry (the architecture is silent, so the simplest reading):** `GAMES` is empty until 9.4. The test game (`fixture.testing.ts`) drives the unit tests, and the debug build's "Mini-game host check" (a section of its own in `src/debug/`, so the debug panel's tab order and button names are untouched) opens it in `none` and `claim` modes for the e2e tests. `__SC_TEST_GAME__` is a third marker in `scripts/check-release-bundle.mjs`; the e2e bundle contains it (checked), the production build does not.
- **The registry asserts what it is given against the config, not the reverse** (a config game with no implementation is allowed until 9.4); a deferred-work entry for 9.4 asks for the reverse assertion once Sausage Catch is registered.
- **Host decisions (not in architecture 11):** a game is stepped in slices of at most 50 ms (`MAX_STEP_MS`), so a slow frame cannot skip a game over a catcher and the result does not depend on the frame rate; inputs go with the first slice; at most 64 valid inputs per `advance`; a bad `dtMs` throws, a bad input is dropped; the reported score is finite and at least 0; the seed is an integer in [0, 2^32) and the caller supplies it (drawing from the `minigame` stream is a saved-state change, so it belongs to Story 9.5; deferred-work). All owner-to-confirm.
- **Pause:** `onHidden` and window `blur` pause; the time played up to the pause is counted; a hidden page at open starts paused; the page coming back does not resume by itself. The lifecycle port has no blur event, and the port was left alone: `main.ts` supplies `onBlur` from `window`.
- **Keyboard (WCAG 2.1.4):** arrows, Space, Enter and Escape always work; A, D, W, S and the digits follow the "Keyboard shortcuts" setting, so a game is completable with it off. Owner to confirm that reading of D20.
- **On-screen buttons:** Left, Right and Action only (`MiniGame` declares no controls); see the deferred-work entry for Phase 3.
- **What 9.5 needs (OD6), exposed and not built:** `controller.isOpen()` and `onOpenChange`. "Open" means from `open()` until `close()`, so a finished session awaiting its claim is still open; Move on or a dismiss while a session is open is Story 9.5's to decide (deferred-work).
- **Test changes to existing tests, and why:** `config.test.ts` re-pins the tiny hash (above); `customers.test.ts` gains one test; `tests/make/release-bundle.test.ts` runs its marker case for the third marker. No target, tolerance, property or e2e assertion was loosened; the debug panel's own e2e tests pass unchanged.
- **Deferred entries:** the three owned by 9.3 are resolved (`resolved:` lines in `deferred-work.md`); five new entries (seed, OD6 and Move on with a session, the 9.4 registration assertion and view, the Phase 3 buttons, the per-frame redraw for epic 10).
- **Vacuous criteria:** none known. "Any registered game" in the keyboard-only AC is exercised for the test game only, because no real game is registered; the test loops over `GAMES` too, so Sausage Catch is held to it the day it is registered.

## Spec Change Log

## Review Triage Log

## Verification

**Commands:**
- `scripts/toolchain-check.sh`, `make lint unit`, `npm run test:e2e`, `make migrate seed integration` -- expected: all pass; the golden report does not move.
