# Sausage Clicker — BMAD Kickoff Prompts

Route: GDS for design, BMM for delivery, TEA for testing. Paste each block into Claude Code in order.

**Before you start**
- Put `sausage-clicker-seed.md` and `sausage-clicker-phase-map.md` in `docs/design/` (or adjust the paths below).
- Make sure `uv` is available wherever Claude Code runs: `bmad-build` and `bmad-build-auto` halt without it.
- Skill names below match BMAD 6.12.4 / GDS 0.7.2 as reported in your repo. TEA skill names (`bmad-testarch-*`) are unverified for v1.27.2: confirm with `/bmad-help` before stage 4.
- Add the project-context block (end of this file) to `CLAUDE.md` or your project context file once the architecture stage has chosen the UI framework and big-number library.

| # | Stage | Skill | Output |
|---|---|---|---|
| 1 | Game design document | `gds-gdd` | `gdd.md` |
| 2 | Architecture | `gds-game-architecture` | `game-architecture.md` |
| 3 | Epics and stories (Phase 1) | `bmad-create-epics-and-stories` | epics + stories |
| 4 | Test design + framework | `bmad-testarch-*` | test design, framework, CI |
| 5 | Readiness check | `gds-check-implementation-readiness` | findings |
| 6 | Sprint and build | `bmad-sprint-planning` → `bmad-build` → `bmad-code-review` | code |

---

## 1. Game design document

```text
/gds-gdd

Create the Game Design Document for Sausage Clicker.

Source of truth: docs/design/sausage-clicker-seed.md — read it fully first.
Build phases: docs/design/sausage-clicker-phase-map.md.

Rules:
- Every decision in the seed is settled. Carry each into the GDD with its meaning unchanged. Do not reopen, re-ask or propose alternatives.
- Ask me only about seed §12 (open items) and genuine gaps or contradictions. Batch your questions and give a recommended answer for each.
- Game type: Idle/Incremental. Platform: web, TypeScript, no engine. Mark engine-specific template sections N/A rather than filling them.
- Detail Phase 1–2 content in full (regions 1–3: items, signature effects, customers, achievements, twists). Outline regions 4–8.
- Signature effects and twists must be expressible as multipliers or rate changes on existing numbers.
- Write formulas as parameterised functions with named constants. Constants belong in balance config, not prose; mark them (placeholder).
- Keep the seed's currency rule: every reward states whether it pays cash, shares or dimension currency.
- Rival names must be original; note that any released name needs a trademark check.
- Under each GDD section, add a traceability line citing the seed section(s) it implements.
```

---

## 2. Architecture

```text
/gds-game-architecture

Design the architecture for Sausage Clicker from gdd.md. Treat docs/design/sausage-clicker-seed.md §10 as fixed constraints.

Fixed — do not re-decide:
TypeScript strict + Vite; no game engine; framework-free, DOM-free core with pure state transitions (state, dt, rng) → state, shared by UI, tests and the balance harness; big-number library for all currency; all tunables in data files; seeded RNG; local versioned saves; platform adapters (storage, clock, rng, ad provider, entitlements); debug panel behind a build flag; Capacitor-safe browser APIs; no backend; static hosting.

Decide, with rationale and trade-offs:
- UI framework: Svelte, Preact or plain DOM (bundle size, WebView performance, testability).
- Big-number library: break_infinity.js vs break_eternity.js (value ceilings across three prestige layers and generated content; tick-loop performance).
- Tick loop, render throttling, background-tab behaviour.
- Offline calculation: closed form where possible (rival curve), bounded stepped simulation otherwise; clock-backwards guard.
- Save schema: version field, migration chain, backup rotation, export/import format.
- Module layout (e.g. core/, data/, sim/, ui/, platform/, minigames/) and dependency rules: core imports nothing from ui/ or platform/.
- Mini-game interface: duration limit, seeded rng, score → reward band, pause on blur, input abstraction (mouse, touch, keyboard).
- Click cap enforced in core.
- Balance harness CLI: reuses core, bot policies and profiles, report format, non-zero exit on target failure for CI.

Skip engine-specific sections (scene graphs, Unity/Unreal/Godot asset pipelines). Ask only about genuine gaps.
```

---

## 3. Epics and stories — Phase 1

```text
/bmad-create-epics-and-stories

Create epics and stories for Sausage Clicker, Phase 1 only.

Requirements sources — there is no PRD; treat the GDD as the requirements document:
- gdd.md: functional requirements
- game-architecture.md: technical design and constraints
- docs/design/sausage-clicker-phase-map.md: Phase 1 scope, epic order, exit criteria
- docs/design/sausage-clicker-seed.md: tie-breaker for intent

If this skill cannot proceed without a PRD, stop and tell me. Do not invent one.

Rules:
- Phase 1 scope exactly as the phase map lists. Later phases: one-line epic stubs only.
- Follow the phase map's epic order: the balance harness and debug panel come straight after items, so every later story is validated by the harness.
- Every story has testable acceptance criteria. Core-logic stories include unit tests. Balance-affecting stories include a passing harness run in their definition of done.
- Refer to tunable numbers by config key, never as literals in acceptance criteria.
```

> Fallback if the skill insists on a PRD: run `/bmad-prd` in update mode with `gdd.md` as the source, then rerun this stage.

---

## 4. Test design and framework

```text
/bmad-testarch-test-design

Risk-based test design for Sausage Clicker Phase 1, from gdd.md, game-architecture.md and the Phase 1 epics.

Highest risks to cover:
- Economy maths with big numbers: cost growth, milestone tier selection (10/100/1000, highest tier only), dividend additivity, click value.
- Offline calculation: agrees with online simulation within tolerance; rate and cap applied; rival can win offline; clock moved backwards → zero offline time.
- Save versioning: migration from every prior version, export/import round trip, backup rotation.
- Click cap enforced in core, not just UI.
- Determinism: same seed and inputs → identical state.

Balance targets: turn seed §11 into automated pass/fail checks run by the balance harness in CI. The values are placeholders — confirm them with me, then record them in config with a tolerance.
```

```text
/bmad-testarch-framework

Set up the test framework per game-architecture.md:
- Vitest for core and data.
- Playwright end-to-end tests at portrait-phone and desktop viewports.
- Balance harness as an npm script (e.g. `npm run sim -- --profile active`) that exits non-zero when a target fails.
- A CI workflow running all three (use /bmad-testarch-ci if present).
```

---

## 5. Readiness check

```text
/gds-check-implementation-readiness

Check Phase 1 readiness for Sausage Clicker. gdd.md, game-architecture.md, the Phase 1 epics and the test design must agree with each other and with docs/design/sausage-clicker-seed.md.

Report: gaps, contradictions, and seed decisions not covered by any Phase 1 story. Do not fix anything — list findings for me to decide.
```

---

## 6. Sprint planning and build

```text
/bmad-sprint-planning

Plan Phase 1 for Sausage Clicker from the Phase 1 epics, in the phase map's epic order.
```

For each story, run `/bmad-build`, then `/bmad-code-review`. Add this to each build if it isn't already in project context:

```text
Definition of done: unit tests pass; `npm run sim` passes for balance-affecting changes; end-to-end tests pass for UI stories. Comments sparse: decisions, traps and non-obvious constraints only.
```

To run a whole epic unattended with fresh-context subagents, use the prompt in
[epic-orchestrator-prompt.md](epic-orchestrator-prompt.md).

---

## 7. Starting a later phase

```text
Phase N kickoff for Sausage Clicker:
1. /gds-gdd — update gdd.md with the Phase N content from the phase map, only where it isn't already detailed. Seed rules still apply.
2. /bmad-create-epics-and-stories — Phase N only, same rules as Phase 1.
3. /bmad-testarch-test-design — Phase N risks and balance targets.
   Phase 2: set dimensionUnlockRegion = 3 and add the first-dimension target.
   Phase 3: set dimensionUnlockRegion = 8.
4. /gds-check-implementation-readiness → /bmad-sprint-planning → /bmad-build.
```

---

## Project context block

Fill the two bracketed values after stage 2, then add to `CLAUDE.md` or your project context file.

```markdown
# Sausage Clicker — project context

- Design source of truth: docs/design/sausage-clicker-seed.md, then gdd.md. Seed decisions are settled: raise conflicts, never resolve them silently.
- Stack: TypeScript strict, Vite, [UI framework]. No game engine. No backend.
- Core is framework-free and DOM-free; core never imports from ui/ or platform/.
- All currency uses [big-number library]; never native number.
- All tunable numbers live in data/config; no literals in game logic.
- Seeded RNG only; Math.random is banned in core and minigames.
- Debug panel and cheats are excluded from release builds.
- Done = unit tests pass + balance harness passes + end-to-end tests for UI stories.
- Comments: sparse — decisions, traps, non-obvious constraints. Never restate the code.
- Spelling: player-facing game text in British English (the setting is British); code identifiers and comments in American English.
```
