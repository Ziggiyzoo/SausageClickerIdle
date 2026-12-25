---
title: 'Story 9.4: Sausage Catch'
type: 'feature'
created: '2026-12-25'
baseline_commit: '71f74786f59fb7fb9514db43aa2841695e9df3cc'
status: 'in-progress'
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
- [ ] failing tests first, in their own `test:` commit -- ATDD
- [ ] `src/minigames/sausage-catch/game.ts`, registry -- the game, `createGames`, the config-game assertion
- [ ] `src/ui/SausageCatchView.tsx`, `MiniGameHost.tsx`, `App.tsx`, input -- view, drag, refocus, reduced motion
- [ ] `src/app/main.ts`, `src/debug/MiniGameCheck.tsx` -- wiring and the debug route
- [ ] e2e, deferred-work, docs, schema decision

**Acceptance Criteria:**
- Given the AC list of Story 9.4 in epics.md, when the tests run, then each criterion maps to a named test (the PR table).

## Implementation Notes

## Spec Change Log

## Review Triage Log

## Verification

**Commands:**
- `scripts/toolchain-check.sh`, `make lint unit`, `npm run test:e2e`, `make migrate seed integration` -- expected: all pass; the golden report does not move.
