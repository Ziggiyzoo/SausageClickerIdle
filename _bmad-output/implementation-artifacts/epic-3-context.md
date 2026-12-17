# Epic 3 Context: Balance harness, debug panel and CI

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

The owner can run a bot through the real core in virtual time, read a pacing report, skip time in dev builds, and have CI fail on a balance regression. Serves G2 (balance verifiable by harness).

## Stories

- Story 3.1: Harness CLI over the real core
- Story 3.2: Targets, stall detection and the compare command
- Story 3.3: Dev-only debug panel
- Story 3.4: Harness in CI

## Requirements & Constraints

- The harness runs the real `core` and `data` in event-driven virtual time; wall-clock cost scales with decisions, not virtual seconds.
- Exit codes: 0 all targets pass, 1 a target failed or a run stopped buying early, 2 usage or config error, 3 harness fault (including non-finite state and a failed determinism self-check).
- Reports are versioned JSON plus Markdown; Big values go through `encodeBig`.
- Targets and stages are data; stages with no producer yet are `not-yet-available`. Epics 4, 5 and 6 add location, region, dividend and `mixed`/`longAbsence` stages.
- Until Story 4.4 gates regions in the core, the bot buys only Grill Master and `regions[0].itemIds`.
- No loosening of a target, tolerance or assertion to get a pass.

## Technical Decisions

- `src/sim/` imports `core` and `data` only (not `ui`, `runtime`, `debug`); TypeScript runs through Node type stripping (`.ts` import extensions, no enums).
- Config overrides (`--set`, `--config`) merge onto the shipped config and revalidate through `core/config`.
- RNG has a named `bot` stream for harness decisions. Click bots dispatch `clickBatch` through the real bucket.
- Workflow files are not editable by agents; CI changes are proposed in the PR (Story 3.4).

## Cross-Story Dependencies

- 3.2 adds targets, stall rules, `compare` and the `longRun` profile on top of 3.1's report and stage plumbing.
- 3.4 wires the harness into `integration` and CI.
