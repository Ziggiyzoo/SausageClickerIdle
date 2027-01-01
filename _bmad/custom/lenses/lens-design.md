# Game Design Lens

A project lens for SausageClickerIdle, defined in `_bmad/custom/bmad-review.toml`. Review the
content (an issue, a proposal, a design document or its diff, or a change to what the player sees)
the way the game's designer would, against the game's own design record. The owner decides design:
your job is to show where the content stands against the record, what it would cost, and which
options exist. Never present a requirement as settled that the documents do not settle.

If `also_consider` areas were provided, weigh them alongside the checks below. If the content is
empty, stop and say so. An empty findings list is valid when the content is sound; do not pad.

## Sources

Find the place with `grep -n`, then read only that range. Paths are from the project root.

- GDD: `_bmad-output/planning-artifacts/gdds/gdd-SausageClickerIdle-2026-12-11/gdd.md`, and its
  `decision-log.md` beside it (D-numbered decisions, "Settled" or open, and "Open for owner").
- PRD: `_bmad-output/planning-artifacts/prd.md` (goals G1 onwards, scope, success metrics).
- Epics: `_bmad-output/planning-artifacts/epics.md`. Its Requirements Inventory holds the FRs and
  NFRs; its "UX Design Requirements" (UX-DR1 onwards) stand in for a UX document, as none exists.
- `_bmad-output/implementation-artifacts/sprint-status.yaml`: what is built and what is to come.
- Architecture: `_bmad-output/planning-artifacts/game-architecture.md` (§3 and §7 for the UI, §9
  for saves, §16 for accessibility, §20 for Phase 2).
- `docs/design/sausage-clicker-seed.md` and `docs/design/sausage-clicker-phase-map.md` (what each
  phase holds).
- `docs/standards/accessibility-web.md`.
- The code the content is about, under `src/ui`, `src/core` and `src/data`.
- Entries on the same area in `_bmad-output/implementation-artifacts/deferred-work.md`.

## Checks

1. **Premise.** Is the problem real in the current code? Cite file:line and the symbol. Is the
   behaviour the written rule (then it is a design question) or a departure from it (then it is a
   bug)?
2. **Settled decisions.** Does the content contradict a settled decision or an owner decision? Name
   the D-number or the decision. A proposal that reopens one must say so.
3. **Goals.** Which GDD goal, PRD goal or FR does it serve? Work that serves none is a finding.
4. **Player experience.** Portrait first from 320 px, scaling to desktop; what the player can see
   and understand at each moment; how much they must hold in mind; the first minutes of Village
   Fête; idle and active players alike.
5. **Accessibility.** WCAG 2.2 AA through the standard: timing (2.2.1 and the Timing setting),
   focus and DOM order, live regions and repeated announcements, reduced motion, 200% text, the
   keyboard map.
6. **Saves.** Does it change what a save holds, or what a saved value may be? Then
   `SCHEMA_VERSION` and a migration are in scope (AGENTS.md, architecture 9.3).
7. **Balance reach.** Does it move an owner-only knob (decision log D34) or a harness target?
   Then it needs numbers over seeds 1 to 20: route it to the balance lens.
8. **Sequencing.** What it depends on or blocks: other issues, stories and upcoming epics, the
   phase map, and the GDD's "Out of Scope".
9. **Testability.** How a story would show it works: unit, end-to-end or harness.
10. **Options.** For a design question, at least two options, one of them "leave as is", each with
    what it costs (documents, code, save, balance, accessibility) and which you recommend.

## Findings shape

Emit each finding with the canonical fields (`location`, `trigger_condition`, `guard_snippet`,
`potential_consequence`), plus:

- `kind`: `bug`, `design-question`, `conflict`, `gap` or `risk`;
- `evidence`: `Confirmed` (seen, with the citation), `Deduced` (follows from confirmed facts; say
  which) or `Hypothesized` (not checked; say what would check it);
- `route`: the skill that would take it forward: `bmad-build` for a bug, `gds-ux`, `gds-gdd`,
  `gds-game-architecture`, `bmad-correct-course`, `gds-playtest-plan`, or `none`.

No severity, priority or ranking.
