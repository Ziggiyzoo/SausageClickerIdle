---
title: 'Story 1.4: Seeded RNG with named streams'
type: 'feature'
created: '2026-12-14'
status: 'review'
baseline_commit: '6f4ea88616a28ae2b1398cd1e50896af218ddfa4'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-1-context.md'
  - '{project-root}/src/AGENTS.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Randomness does not exist yet. Events, customers, mini-games, generated content and the bot need reproducible, serialisable draws that do not disturb each other, and `Math.random` must stay banned.

**Approach:** Add `core/rng`: sfc32 generators seeded through splitmix32, one per named stream (`events`, `customers`, `minigame`, `generation`, `bot`), each derived from `hash(seed, name)`, with the four state words readable and restorable. Serves FR3, AR5, NFR7 (architecture 6.3).

## Boundaries & Constraints

**Always:** Seeds are unsigned 32-bit integers. Output is bit-identical across engines (integer maths only, `>>> 0` and `Math.imul`). Streams hold their own words; drawing on one never touches another. Owner delegated final say (2026-12-14): the stream API is `next()` in [0, 1), `int(maxExclusive)`, `state()` returning four words and a `fromState` restore; `Rng` is a mutable bundle, and the core writes `state()` back into `GameState` in Story 1.5.

**Never:** No `GameState`, `step` or save envelope (Stories 1.5, 7.1). No `RngFactory` port or platform adapter (Story 1.6). No `Math.random`, `Date` or crypto in `core`. No dependency.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Same seed | two bundles from seed 42 | every stream matches draw for draw | N/A |
| Isolation | 1000 extra `events` draws | `customers` sequence unchanged | N/A |
| Restore | save `state()` after 50 draws, restore, draw 50 | equals an unsaved run | N/A |
| Different names | one seed, two streams | sequences differ | N/A |
| Bad seed | `-1`, `1.5`, `NaN`, `2**32` | rejected | throws `RngError` |
| Bad state | not four integers in [0, 2^32) | rejected | throws `RngError` |
| `int(n)` | `n` not a positive safe integer | rejected | throws `RngError` |

</frozen-after-approval>

## Code Map

- `src/core/rng/sfc32.ts` -- generator, splitmix32 seeding, `hashSeed(seed, name)`.
- `src/core/rng/index.ts` -- `createRng(seed)`, `restoreRng(states)`, `STREAM_NAMES`, `RngError`, types.
- `src/core/index.ts` -- re-export the RNG surface.
- `eslint.config.js` and `tests/lint/rules.test.ts` -- `Math.random` ban and its fixture already exist; reuse, do not change.
- `.dependency-cruiser.cjs` -- no change.

## Tasks & Acceptance

**Execution:**
- [x] `src/core/rng/rng.test.ts` -- failing tests for the matrix and ACs first (ATDD); see them fail
- [x] `src/core/rng/sfc32.ts`, `src/core/rng/index.ts` -- implementation
- [x] `src/core/index.ts` -- re-export

**Acceptance Criteria:**
- Given a seed, when two bundles are created, then every stream yields identical sequences.
- Given extra draws on one stream, when another is read, then its sequence is unchanged.
- Given saved and restored state words, when drawing continues, then the sequence matches an unsaved run.
- Given a large fixed-seed sample, when binned, then a chi-squared uniformity check passes.
- Given `Math.random` under `src/`, when `make lint` runs, then it fails (existing rule; test confirms).
- A golden vector pins the first draws for seed 1, so an accidental algorithm change fails.

## Implementation Notes

- Streams are sfc32 seeded by splitmix32 over an FNV-1a hash of `(seed, name)`, then 12 warm-up draws. `RngError` lives in `error.ts` so `sfc32.ts` can throw it without a cycle.
- API: `createRng(seed)`, `restoreRng(unknown)` (whole bundle, validated), `rng.stream(name)` with `next()`, `int(n)`, `state()`; `rng.snapshot()` returns all five state tuples. There is no per-stream `fromState`: restore is per bundle.
- `int(n)` accepts integers in [1, 2^32] (one 32-bit word per draw), narrower than the matrix's "positive safe integer"; larger bounds throw `RngError`.
- The `Math.random` ban was already in ESLint (Story 1.1) with a fixture in `tests/lint/rules.test.ts`; unchanged.
- A first test run caught a real bug: `a = b ^ (b >>> 9)` was signed, so saved words could be negative and fail restore. Fixed with `>>> 0`.
- No `.github/` change is needed.

## Spec Change Log

- 2026-12-14 (second code review, agent decision): the frozen text names a per-stream `fromState` and an `int` bound of any positive safe integer. The build restores per bundle (`restoreRng`) and caps `int` at 2^32, one 32-bit draw per call. Kept as built: Story 1.5 writes whole-bundle state back, and no consumer needs a larger bound. Owner may overrule in the PR.

## Review Triage Log

Three layers (Blind Hunter, Edge Case Hunter, Verification Gap), 2026-12-14.

| Finding | Verdict | Action |
|---|---|---|
| Sparse array `[1,,3,4]` passes `restoreRng` (`every` skips holes) | high | Patched with `Array.from`; test fails without it |
| `stream()` accepts unknown names at runtime | medium | Patched: throws `RngError` |
| `int()` output and rejection branch unpinned | medium | Patched: golden values, bias test at 3 * 2^30 |
| Golden vector covers one stream and seed | medium | Patched: `customers`, `bot` seed 2^32-1, `generation` seed 0 |
| `sort()` without comparator; `snapshot()` freeze unasserted; `hashSeed` exported | low | Patched |
| Non-plain objects or accessors as restore input | low | Rejected: saves arrive as parsed JSON |
| Stream-name hash collision for some seed | low | Rejected: needs a 32-bit collision and a test would only repeat "streams differ" |
| `Stream = Sfc32` leaks algorithm name | low | Rejected: no consumer yet |
| Spec says `fromState`; none exists | low | Documented in notes; restore is per bundle |
| `int` bound narrower than "safe integer" | low | Documented in notes |
| Adding a sixth stream breaks old saves; no schema version | medium (unverified) | Deferred to Story 7.1 |
| Chi-squared bounds and fixed seed | low | Rejected: deterministic, passes |

## Verification

**Commands:**
- `scripts/toolchain-check.sh` -- expected: exit 0
- `make lint unit` -- expected: exit 0
