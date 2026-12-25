---
title: 'Story 9.4: Sausage Catch'
type: 'feature'
created: '2026-12-25'
baseline_commit: '71f74786f59fb7fb9514db43aa2841695e9df3cc'
status: 'in-review'
route: 'dispatch'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The mini-game host (9.3) runs only a test game; the customers' bigger rewards (9.5) and the offline claims (9.6) need a real one. Serves FR43 and G1 (epics.md, Story 9.4). WCAG 1.4.1 (burnt is not shown by colour alone), 2.1.1 (completable from the keyboard) and 2.2.1 (Relaxed timing stretches it). Not balance-affecting: the harness never plays a mini-game (architecture 13.4), no core rule changes, and the parameters are tuned by playtest.

**Approach:** `src/minigames/sausage-catch/` is a pure `MiniGame` built by `createSausageCatch(params)`. The caller reads the five GDD parameters from the config (`SC_*` in `balance`, band `minScore` in `data/minigames.ts`); the game never sees rewards. It is registered in the release registry, drawn by a view inside the 9.3 host, and reached until 9.5 only through the debug build's "Mini-game host check".

## Boundaries & Constraints

**Always:**
- 30 s of game time (`maxDurationMs` 30000). The game reads `timeScale` at `init` and slows its own pace by it (spawn gap and fall time), so a Relaxed session has the same sausages in `30 s x timeScale`. Sausages are dealt from the seed at `init` (core RNG, never `Math.random`), so the same seed and input script give the same score at any frame rate.
- Score = `max(0, caught x SC_POINTS - burntCaught x SC_BURNT_PENALTY)`, read from counts: never below 0, and never lower for one more sausage caught. A sausage lands after its fall time; it counts if the catcher is in its lane at that moment.
- Five lanes. `left` and `right` move one lane, a `point` moves to the lane under it, `primary` centres the catcher; other inputs are ignored. Key repeats are presses: a held arrow keeps moving (closes the repeat entry).
- The view shows both hint lines, the catcher and the falling sausages; a burnt sausage has its own shape (square corners, a cross) and the text "Burnt", a sausage the text "Sausage" (WCAG 1.4.1). With reduced motion the fall is drawn in a few steps, not a glide. A press or drag in the play area moves the catcher (mouse and touch). After a pointer click on an on-screen button focus returns to the play area, so keys keep working.
- Registered in the release registry, and the registry now asserts every config game is registered. `GAMES` becomes `createGames(balance)`, because a game takes its parameters from the config and `minigames/` may not import `data/`.
- `SCHEMA_VERSION` stays 4: nothing is saved (a session is shell memory) and no payload field or saved bound changes.

**Never:** a reward, band or cooldown in the game, customers wiring (9.5), a new dependency, a change to `.github/workflows/`, a change to a harness target, tolerance or the golden report's numbers.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected | Error Handling |
|----------|--------------|----------|----------------|
| Replay | same seed and key script, frames of 16 ms or 120 ms | same score | N/A |
| Burnt catch | burnt lands in the catcher's lane | score drops by the penalty, floor 0 | N/A |
| All missed | no input, catcher centred | score 0 or the centre-lane catches only | N/A |
| Relaxed | `timeScale` 2 | same sausage count, fall and gaps doubled, ends at 60 s | N/A |
| Perfect | a bot that reads the schedule | reaches the top band (22) | N/A |
| Keyboard only | arrows, Space, digits | finishes with a finite score, with letter keys on or off | N/A |
| Bad input | point out of range, select | dropped by the host, ignored by the game | N/A |
| Registry | a config game with no implementation | `createRegistry` throws | names the game |

</frozen-after-approval>

## Code Map

- `src/minigames/sausage-catch/` -- new: `game.ts` (`createSausageCatch`, `sausageCatchParams(balance)`, the pure view model), `game.test.ts`. `src/minigames/registry.ts` -- `GAMES` becomes `createGames(balance)`; `createRegistry` asserts every config game is registered. Tests: `registry.test.ts`, `host.test.ts` (recursive DOM/clock scan), `src/ui/input/keyboard-run.test.ts` loop over the real game.
- `src/ui/SausageCatchView.tsx`, `src/ui/MiniGameHost.tsx` -- new view; host passes `reducedMotion`, handles pointer drag and refocuses the play area after a pointer click on a button. `src/ui/App.tsx` -- passes `reducedMotion` to the host.
- `src/app/main.ts`, `src/debug/MiniGameCheck.tsx` -- registry from `createGames(config.balance)`; the check opens Sausage Catch (rewards off or on).
- `src/data/minigames.ts`, `src/data/data.test.ts` -- band `minScore` comment; shipped bands are reachable.
- `tests/e2e/minigames.spec.ts` -- Sausage Catch in a browser. `_bmad-output/implementation-artifacts/deferred-work.md`, architecture 11, GDD "Mini-games" -- entries and as-built note.

## Tasks & Acceptance

**Execution:**
- [x] failing tests first, in their own `test:` commit -- ATDD
- [x] `src/minigames/sausage-catch/game.ts`, registry -- the game, `createGames`, the config-game assertion
- [x] `src/ui/SausageCatchView.tsx`, `MiniGameHost.tsx`, `App.tsx`, input -- view, drag, refocus, reduced motion
- [x] `src/app/main.ts`, `src/debug/MiniGameCheck.tsx` -- wiring and the debug route
- [x] e2e, deferred-work, docs, schema decision

**Acceptance Criteria:**
- Given the AC list of Story 9.4 in epics.md, when the tests run, then each criterion maps to a named test (the PR table).

## Implementation Notes

Built 2026-12-25 on `agent/story/9-4-sausage-catch`, stacked on `agent/story/9-3-mini-game-interface-host-and-registry` (PR #99, open, based on `main`). Docs commit `f6e1d01`, red `test:` commit `1842ac5` (four test files failed to import `createGames` and `game.ts`), then the feature commit.

- **Schema decision (OD5):** `SCHEMA_VERSION` stays 4. A session is shell memory and never saved; the core gains no state or action; no payload field or saved bound changes. No migration step, no fixture. The golden report did not move: the config is unchanged (the `SC_*` keys and band minimums were already there), and the harness never plays a mini-game.
- **Config keys (AC 2), reading:** the four `SC_*` parameters already are validated config keys (`balance`, schema, GDD "Balance constants"), and the band `minScore` values are in `data/minigames.ts`. They are referenced, not moved: moving them would change the schema, the config hash, the golden report and the GDD's key table for no gain. `createGames(balance)` reads them through `sausageCatchParams`; a test overrides each key and the game follows. Owner to confirm.
- **`GAMES` became `createGames(balance)`:** a game takes its parameters from the config and `minigames/` may not import `data/` (architecture 5.1), so the shell passes the loaded balance in. The 9.3 loops now run over `createGames(balance)`.
- **Game design choices the documents leave open (owner to confirm):** five lanes; a 2 s fall (`FALL_MS`), both constants and not config keys; the first sausage appears at game time 0 and 36 are dealt in 30 s; a sausage counts if the catcher is in its lane at the landing slice; the score is read from counts (`max(0, caught x points - burntCaught x penalty)`), not clamped as it runs; `primary` (Space, the Action button) centres the catcher, because the host's on-screen set always has an Action button and the game has no use for one; `timeScale` slows the fall and the spawn gap, not the controls.
- **Held keys (deferred entry):** repeats are presses; a held arrow slides the catcher, and nothing scores presses.
- **Pointer:** a press or a held drag in the play area moves the catcher (`onPointerMove` with the primary button down). Padding was removed from the play area so a press maps to a lane by its fraction of the box.
- **Focus (deferred entry):** a pointer click (`detail > 0`) on an on-screen button returns focus to the play area; a keyboard activation does not, so Space on a focused Left button does not become the game's Space.
- **Reduced motion:** `App` passes its `reducedMotion` (the setting or the device) to the host; the view draws the fall in five jumps. The game's motion is essential, so it is stepped, not removed.
- **Reaching the game before 9.5:** only the debug build's "Mini-game host check" (two new buttons, a fixed seed 1); the release has the game registered and no way to open it. Owner to confirm.
- **Test changes to existing tests, and why:** `registry.test.ts` lists only the test game's config (a config game with no implementation now throws), `host.test.ts`'s cannot-pay import regex now matches `../../core` too (stronger), `minigame-host.test.ts` passes a `{ detail: 0 }` event to the button handler. No target, tolerance, property or e2e assertion was loosened.
- **Deferred entries:** the three owned by 9.4 and the band `minScore` entry are resolved (`resolved:` lines); two new entries (a non-visual route, for epic 10; the fall time, lanes and Action, owner decision).
- **Vacuous criteria:** none. The 9.3 `GAMES` loops (AC1, AC2, AC7) now cover a real game; the keyboard-only run for Sausage Catch finishes at its own end (`finishedBy: 'game'`).

## Spec Change Log

## Review Triage Log

**Build's own review (bmad-build step 4), 2026-12-25.** Layers that ran, as independent subagents (general-purpose, Sonnet, high effort): Blind Hunter, Edge Case Hunter, Verification Gap (it ran no mutants; it read the diff and tests). bmad-build has no Acceptance Auditor layer; the author checked every criterion of Story 9.4 against a named test (the PR table). The independent `bmad-code-review` pass with its four layers is recorded by the review step that follows this build. Before the review the author ran 11 mutants of `game.ts`, `MiniGameHost.tsx` and `SausageCatchView.tsx` (all killed; the first host mutant of the drag check had not applied and was redone).

| # | Layer | Finding | Verdict | Disposition |
|---|-------|---------|---------|-------------|
| 1 | Verification Gap | No test ties a sausage's and the catcher's `left` to the lane the game scores by | medium | patch: view test asserts `left` of both for several lanes |
| 2 | Blind Hunter | Stale comment "Empty until Story 9.4" in `main.ts` | low | patch |
| 3 | Blind Hunter | The cannot-pay scan checks only `../runtime` for a nested game folder | low | patch: the game sources are also scanned for `ui`, `app`, `platform`, `data` imports (the controller and component, which live in `app` and `ui`, keep the old rule) |
| 4 | Blind Hunter | Top band shown reachable for one seed only | low | patch: 100-seed sweep, at least 95 reach 22 |
| 5 | Blind Hunter | No evidence a keyboard-only player can reach the top band | medium | deferred (owner decision): playtest; the deferred entry on the fall time, lanes and Action now says it |
| 6 | Blind Hunter | "Burnt" label can clip at 200% text size | low | deferred (epic 10) |
| 7 | Blind Hunter, Edge Case Hunter | View key uses the array index and shifts when the oldest sausage lands | low | patch: `FallingView.index` is the key |
| 8 | Blind Hunter, Edge Case Hunter | `gameState as CatchState` unchecked | low | dismissed: `gameId` and `gameState` come from one session, and a throwing render is caught by the render guard |
| 9 | Blind Hunter | Two weak assertions in `game.test.ts` ("at most 1 falling"; reference identity of `dealt`) | low | patch: exact length; the second test renamed to what it checks |
| 10 | Blind Hunter, Edge Case Hunter | `refocusPlayArea` relies on `detail > 0` and string selectors; a pointer-driven tool with detail 0 keeps focus on the button | low | dismissed: speculative; the keyboard path is the case `detail 0` must keep, and the e2e test covers the real click |
| 11 | Blind Hunter, Edge Case Hunter | A drag that leaves the box is dropped, so the edge lane is unreliable | medium | patch: moves are clamped to the box; test |
| 12 | Blind Hunter, Edge Case Hunter | Tiny `SC_SPAWN_INTERVAL` deals a huge list | low | deferred (unassigned) |
| 13 | Blind Hunter | E2E gaps (score handed over equals the one shown, real-time waits, device reduced-motion query, seed not pinned) | low | dismissed: the claim test reads the host's own hand-over text, the waits pass in 2 s, the query is the existing shell's and feeds the same prop, seed 1 is in `main.ts` |
| 14 | Edge Case Hunter | `move` does not clamp a `point` below 0 or NaN | low | dismissed: the host drops a point outside 0..1 (9.3) |
| 15 | Edge Case Hunter | Several sausages landing in one step are judged by the final lane | low | dismissed: unreachable at 50 ms slices and an 800 ms gap |
| 16 | Edge Case Hunter | `init` does not guard `timeScale` below 1 | low | dismissed: the host refuses it |
| 17 | Edge Case Hunter | `createGames` does not validate the four `SC_*` values | low | dismissed: the config schema validates them at load |
| 18 | Edge Case Hunter | "36 sausages" holds only at the shipped gap | low | patch: architecture note says so |

## Verification

**Commands:**
- `scripts/toolchain-check.sh`, `make lint unit`, `npm run test:e2e`, `make migrate seed integration` -- expected: all pass; the golden report does not move.
