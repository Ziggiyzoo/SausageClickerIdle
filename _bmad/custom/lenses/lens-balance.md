# Game Balance Lens

A project lens for SausageClickerIdle, defined in `_bmad/custom/bmad-review.toml`. Review content
that touches the game's economy (a balance constant, a formula in `src/core`, a harness target, or
an issue or proposal about pacing) against the balance record, with numbers. The owner moves the
knobs: your job is to show what the content would do, measured, and what the options are.

If `also_consider` areas were provided, weigh them alongside the checks below. If the content is
empty, stop and say so. An empty findings list is valid when the content is sound; do not pad.

## Sources

Find the place with `grep -n`, then read only that range. Paths are from the project root.

- `src/data/balance.ts` and the other tables in `src/data/`.
- `src/data/targets/phase1.ts` (`TOLERANCE`, `profileGroups`, `stageDefs`) and `src/sim/targets.ts`
  (how a target is judged); `src/sim/profiles.ts`.
- Decision log (`_bmad-output/planning-artifacts/gdds/gdd-SausageClickerIdle-2026-12-11/decision-log.md`):
  D33 (the events-cost band: mean 0.5 to 1.5%, no seed above 4%, over seeds 1 to 20), D34 (the
  owner-only knobs: `RIVAL_*`, `EVENT_INTERVAL`, event multipliers and durations, `counterFactor`s,
  `ITEM_COST_GROWTH` and milestone multipliers; a story that adds income pays from its own
  constants), D35 (a `pass (tolerance)` needs an owner decision), and later balance entries.
- The GDD's "Progression and Balance" section, and architecture §13 (the balance harness) in
  `_bmad-output/planning-artifacts/game-architecture.md`.
- `docs/standards/testing.md`: the golden report (`tests/fixtures/reports/phase1.json`), the
  nightly bands, and the harness rules.

## Numbers

Work from numbers, not impressions.

- Use the harness output the caller supplied. If a finding needs a number that was not supplied,
  you may run the harness yourself, read-only, within about 10 minutes in all:
  `npm run sim -- --phase 1 --profile <profiles> --seeds <range> --out <tmp>.json --md <tmp>.md`,
  with `--set KEY=value` (repeatable) or `--config <tmp>.json` for a what-if. Never edit a file
  to try a value. Compare two runs with `node src/sim/cli.ts compare <a>.json <b>.json`. Write
  outputs under a fresh `mktemp -d` directory.
- If other heavy commands may be running, wrap yours: `flock /tmp/sausage-heavy.lock <command>`.
- Seeds 1 to 5 measure noise for event-driven figures (D33's SD was 1.65 points). A claim about
  events, counters or rates needs seeds 1 to 20.
- A number you did not measure is `Hypothesized`, with the run that would measure it.

## Checks

1. **Owner-only knobs (D34).** Does the content move one? Then it needs an owner decision with
   numbers over seeds 1 to 20.
2. **Targets and tolerances.** Does it loosen a target, a tolerance, a band or an assertion? That
   is weakening a check (AGENTS.md). Does any result land in `pass (tolerance)` (D35)?
3. **Bands.** The events-cost band (D33); the nightly bands for `mixed` and `longAbsence`; and the
   golden report: what would move (profiles, seeds, the largest stage-time change, decision
   counts, and any target, stage status or verdict).
4. **Play styles.** Does it favour one profile (`idle`, `active`, `baseline`, `activeHeld`)? Does
   it break the move-on-delay ratio or the stall rule (`stall-ratio`, `no-stall`)?
5. **Pacing.** Time to each stage, when unlocks arrive (bulk-buy and the auto-counter, FR39), and
   the pacing targets in the GDD's "Progression and Balance" and the PRD's success metrics.
6. **Offline.** Offline settlement and the offline profiles (`npm run sim:nightly`).
7. **Saves.** A lowered cap or `maxLevel`, a raised cost or growth, a changed band fraction, or a
   location added after a region's last: `SCHEMA_VERSION` is in scope (AGENTS.md).
8. **Options.** For a balance question, at least two options, one of them "leave as is", each with
   its measured or expected effect and how it would be measured.

## Findings shape

Emit each finding with the canonical fields (`location`, `trigger_condition`, `guard_snippet`,
`potential_consequence`), plus:

- `evidence`: `Confirmed` with the command and the numbers, `Deduced` (say from what), or
  `Hypothesized` with the run that would check it;
- `route`: `bmad-build` for a bug against a written target, `bmad-correct-course` or `gds-gdd` for
  a knob or target change, `gds-playtest-plan` for a question only players can answer, or `none`.

No severity, priority or ranking.
