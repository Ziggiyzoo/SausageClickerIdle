---
title: 'Story 1.3: Config schema, data modules and validation'
type: 'feature'
created: '2026-12-14'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-1-context.md'
  - '{project-root}/src/AGENTS.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Tunables do not exist yet. Later stories need typed, validated data they can read, and the harness needs to override it, without any number living as a literal in `src/`.

**Approach:** Add a valibot schema and `ConfigError` in `core/config`, shipped data in `data/`, an override merge, a canonical `configHash`, and a minimal `createCore(config)` that validates once. Serves AR4. ASVS V2.1.1 (documented business limits) and V2.2.1 (input validated against expected structure).

## Boundaries & Constraints

**Always:** Config values are plain `number`s, strings and arrays, with `Big` conversion left to later stories. Every GDD "Balance constants" key exists under `balance` with its GDD placeholder value. All finite, no NaN or Infinity. `core` imports no `data`; `data` imports only `core/config`. Owner decisions (owner delegated final say, 2026-12-14): valibot 1.6.0 is added as a pinned dependency (architecture D-12); `createCore` returns only `{ config, configHash }` for now; the rival, item and region shapes below are the minimum the four validation rules need.

**Never:** No state, stepping or RNG (Stories 1.4, 1.5). No achievements, customers or twist data (later stories add their own modules). No `Date`, `Math.random` or node imports in `core`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Shipped config | `data` config | `createCore` returns frozen config and 16-hex-char hash | N/A |
| Negative cost | `items[0].baseCost = -1` | Throws | `ConfigError.path` is `items.0.baseCost` |
| Unordered tiers | `milestoneTiers` every 100 before 10 | Throws | path `milestoneTiers.1.every` |
| Unknown item | region lists `nope` | Throws | path `regions.0.itemIds.N` |
| Bad probability | `SC_BURNT_SHARE = 1.5` | Throws | path `balance.SC_BURNT_SHARE` |
| Override | `RIVAL_REGION_STEP=12` | Merged and re-validated, hash changes | invalid value: `ConfigError` naming the key |
| Unknown override key | `NOPE=1` | Rejected | `ConfigError` path `NOPE` |
| Hash | same config, key order shuffled | Identical hash | N/A |

</frozen-after-approval>

## Code Map

- `src/core/config/` -- new: `schema.ts` (valibot, `GameConfig` type), `error.ts` (`ConfigError`), `validate.ts`, `overrides.ts`, `hash.ts`, `index.ts`.
- `src/core/index.ts` -- placeholder; becomes `createCore(config)`.
- `src/data/` -- new `balance.ts`, `items.ts`, `regions.ts`; `index.ts` assembles `config`.
- `.dependency-cruiser.cjs` -- already lets `data` import `core/config`; unchanged.
- GDD "Balance constants", "Items by region" and "Locations" tables are the source of values.

## Tasks & Acceptance

**Execution:**
- [x] `tests/` and `src/core/config/*.test.ts` -- write failing tests from the AC first (ATDD)
- [x] `package.json` -- add `valibot` 1.6.0 pinned
- [x] `src/core/config/*` -- schema, errors, validation, overrides, hash
- [x] `src/data/*` -- shipped placeholder data
- [x] `src/core/index.ts` -- `createCore`

**Acceptance Criteria:**
- Given the four invalid configs, when `createCore` runs, then `ConfigError` carries the failing path.
- Given the GDD key list, when `src/` outside `data/` is scanned, then no key is assigned a numeric literal; and each key is present in the shipped config.
- Given overrides, when merged, then re-validated and bad ones are reported with their key.
- Given equal config, when hashed, then equal across runs and different when any value changes.
- Given the config, then `TICK_MS`, `MAX_STEPS_PER_FRAME`, `PUBLISH_MS`, `BACKGROUND_MAX_GAP_SECONDS` and `MAX_BOUNDARIES_PER_STEP` exist.

## Implementation Notes

- Added `GRILL_MASTER_BASE_COST` (15) to `balance`: the GDD gives it in prose, not in the constants table.
- Config is strict: unknown or missing keys fail with their path. `balance` keys are validated by range class (positive, non-negative, probability in [0, 1]).
- Overrides accept a bare balance key, a dotted path (`items.0.baseCost`) or a nested object. `__proto__`, `constructor` and `prototype` keys are rejected.
- `configHash` is FNV-1a 64 over sorted-key canonical JSON: informational, not cryptographic, and free of Node imports.
- The "no literal" check scans `src/` outside `data/`, tests and the core fixture for `KEY: <number>` or `KEY = <number>`. It catches assignments, not every inlined number.
- Deferred NaN item from Story 1.2: config rejects NaN and Infinity at the boundary. Story 1.5 still owns state.
- No `.github/` change is needed.

- Epic 2 retro fix (`spec-epic-2-retro-fixes.md`): `applyOverrides` now rejects two keys that name the same value (`CLICK_CAP` and `balance.CLICK_CAP`) with "override given twice".

## Verification

**Commands:**
- `scripts/toolchain-check.sh` -- expected: exit 0
- `make lint unit` -- expected: exit 0

## Review Triage Log

Four layers (Blind Hunter, Edge Case Hunter, Verification Gap, Acceptance Auditor), 2026-12-14.

| Finding | Verdict | Action |
|---|---|---|
| `in` checks, `items.length`, inherited names in overrides | high | Patched: `Object.hasOwn`, array index check |
| `__proto__=` and repeated keys in `parseOverridePairs` | high | Patched: blocked and rejected |
| Loop keys accept fractions or 0 | high | Patched: integer, at least 1 |
| Cross-field relations (dividends, weights, income curve) | medium | Patched: six relation checks |
| Duplicate ids for tiers, locations, itemIds; unlisted items; empty items; free items | medium | Patched |
| Error rewriting by regex | low | Patched: `ConfigError.detail` |
| Range classes, tier multiple, duplicate region, nested proto, deep freeze, golden hash, override hash, `NOPE` path untested | high | Patched: tests added |
| Scan self-test used a copy of the regex; scan skipped any `data` directory | medium | Patched: `findOffences` extracted and tested; only `src/data` skipped; line comments ignored |
| No upper bounds on values | low | Deferred |
| JSON override file loader | n/a | Harness (Story 3.1) owns file reading; `core` takes parsed objects |
| `tinyConfig` fixture may drift from `data/balance.ts` | low | Deferred |
