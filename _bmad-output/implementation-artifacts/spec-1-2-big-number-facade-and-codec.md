---
title: 'Story 1.2: Big-number facade and codec'
type: 'feature'
created: '2026-12-14'
status: 'done'
baseline_commit: '7a4a5ea6f6c4b59a91b31af44d301c47c3e86283'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-1-context.md'
  - '{project-root}/src/AGENTS.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Every later story (config, state, stepping, save) needs currency maths, but nothing yet wraps the big-number library. Without a facade and a lossless codec, the library leaks everywhere and a swap, or a rounding save, becomes a rewrite. Serves AR3; ASVS 2.2.1, 15.1.2.

**Approach:** Add `src/core/big/` exposing `Big` and a function set over break_infinity.js 2.2.0, plus `encodeBig`/`decodeBig` in `codec.ts`. Lint bans both libraries outside `core/big`. A contract suite runs the same properties against break_infinity.js and break_eternity.js.

## Boundaries & Constraints

**Always:** Follow `src/AGENTS.md`. Pin new dependencies exactly and commit the lockfile. Codec string is `"<mantissa>e<exponent>"` carrying full double precision, never `toString()`. `decodeBig` throws a typed `BigDecodeError` for malformed or non-finite input and never returns NaN. Each acceptance criterion is a test, seen failing first. The PR names the new dependencies and the break_infinity.js inactivity note (last release 2023-02-26).

**Never:** Import either library outside `src/core/big/` (the contract test's break_eternity adapter lives in `core/big` too). Use valibot, config, RNG or state (Stories 1.3 to 1.5). Edit `.github/workflows/`. Skip, weaken or stub a check. Add display formatting (`ui/format`, later).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Round trip | any finite `Big`, exponent up to 1e6, either sign and zero | `decodeBig(encodeBig(x))` exactly equals `x` | n/a |
| Malformed string | `""`, `"abc"`, `"1e"`, `"e5"`, `"1e2e3"`, whitespace | throws `BigDecodeError` | typed error, no NaN |
| Non-finite | `"NaN"`, `"Infinity"`, `"-Infinity"`, `"1eInfinity"` | throws `BigDecodeError` | typed error |
| Out of range | exponent beyond the library's range | throws `BigDecodeError` | typed error |
| Oversized input | string over a fixed length bound | throws `BigDecodeError` before parsing | typed error |
| Banned import | `break_infinity.js` or `break_eternity.js` imported outside `core/big` | `make lint` fails naming the rule | n/a |

</frozen-after-approval>

## Code Map

- `eslint.config.js` -- add a `no-restricted-imports` entry for both packages, with an exemption for `src/core/big/**`; keep existing per-module rules (they use the same rule key, so merge, don't override)
- `.dependency-cruiser.cjs` -- add a forbidden rule: the two packages may be reached only from `^src/core/big/`
- `tests/lint/rules.test.ts` -- the inline-fixture pattern to extend: ESLint via `lintText` at a virtual path, dependency-cruiser over temporary trees; also assert imports inside `core/big` stay clean
- `src/core/index.ts` -- placeholder; may re-export from `./big/index.ts`
- `vitest.config.ts` -- `include` already covers `src/**/*.test.ts`
- `package.json` -- add `break_infinity.js` 2.2.0 (dependency), `break_eternity.js` 2.2.2 and `fast-check` (devDependencies), all pinned
- Architecture 4.2 and 4.3 -- the decisions this implements; do not re-decide them

## Tasks & Acceptance

**Execution:**
- [x] `package.json`, `package-lock.json` -- add the three pinned packages -- AR3
- [x] `src/core/big/big.ts`, `index.ts` -- `Big` type and `add`, `sub`, `mul`, `div`, `pow`, `log10`, `cmp`, `gt`, `gte`, `lt`, `eq`, `max`, `min`, `floor`, `fromNumber`, `fromString`, `toNumber`, `ZERO`, `ONE`; only `index.ts` is the public surface -- facade
- [x] `src/core/big/codec.ts` -- `encodeBig`, `decodeBig`, `BigDecodeError`; strict grammar, length bound, finite check -- save safety
- [x] `src/core/big/codec.test.ts` -- fast-check round trip (exponents to 1e6), matrix error rows -- AC 2, 4
- [x] `src/core/big/big.contract.test.ts`, `src/core/big/adapters/` -- the same properties (round trip, monotonicity, `add` associativity within epsilon, `pow`/`log10` inverse) against both libraries through a minimal adapter interface -- AC 3
- [x] `eslint.config.js`, `.dependency-cruiser.cjs`, `tests/lint/rules.test.ts` -- ban both packages outside `core/big`, with fixtures proving each fires and that `core/big` is allowed -- AC 1
- [x] `AGENTS.md` and `src/AGENTS.md` need no change; update the architecture only if the function set differs from section 4.2's list -- docs

**Acceptance Criteria:**
- Given `core/big`, when other code needs `Big`, then it imports only from `core/big`, and a lint fixture shows importing either library elsewhere fails.
- Given any finite `Big`, when encoded then decoded, then the result is exactly equal (property test, exponents to 1e6).
- Given the conformance suite, when it runs, then all four properties pass against both libraries.
- Given a malformed or non-finite string, when `decodeBig` runs, then it throws `BigDecodeError`.
- Given the PR, then it lists the new dependencies and the break_infinity.js inactivity note.

## Implementation Notes

- `library.ts` is the one place that imports `break_infinity.js` for the facade: the package is CommonJS with ESM-style typings, so `nodenext` types the default import as the namespace. A cast fixes the typing; runtime is the class in Node, Vite and Vitest.
- Codec grammar is strict and canonical: one digit mantissa in [1, 10) or `0e0`, integer exponent without leading zeros, at most 48 characters, exponent within 9e15. `-0` and denormalised forms are rejected, so each value has one encoding. Decoding uses `fromMantissaExponent_noNormalize`, which is why the round trip is exact.
- Finding: break_eternity's `fromMantissaExponent` perturbs the mantissa (1.5 becomes 1.5000000000000002), and both libraries round `add` by an ulp for close operands. The contract suite therefore checks round trip, monotonicity and associativity within epsilon (1e-13 to 1e-9). Exact round trip is proven for the facade in `codec.test.ts`.
- The ban is an ESLint `no-restricted-imports` merge (`withBigLibs`) into every module's rule, with `src/core/big` keeping the core rules only, plus a dependency-cruiser rule `big-libraries-only-in-core-big`. Seen failing first: codec tests (no module), and both lint rules mutated away (33 tests fail).
- `npm audit` output unchanged by the new packages apart from the existing preset advisories.

## Spec Change Log

## Code Review Triage Log (second pass, 2026-12-14, PR #11)

Four reviewers (Blind Hunter, Edge Case Hunter, Verification Gap, Acceptance Auditor).

| Finding | Verdict | Evidence and route |
|---|---|---|
| Length-bound test passes without the guard (fell through to "not canonical") | medium | Patched: asserts `too long` one past the bound and `out of range` at the bound. |
| `encodeBig` exponent guard untested | medium | Reachable: `mul(1e9e15, 1e9e15)` gives exponent 1.8e16. Patched: test added. |
| UK spelling in code comments, strings, test names | low | Patched: `AGENTS.md` requires American English in code. |
| Contract suite never runs through the facade or codec | medium | Patched: the break_infinity adapter now wraps `big.ts` and `codec.ts`. |
| Deep imports of `core/big/big.ts` bypass `index.ts` | medium | Patched: ESLint pattern banning everything in `big/` except `index.ts`, with fixtures. |
| `withBigLibs` drops a module rule's own `paths` | low | Patched: merged. |
| Ban misses `scripts/`, root configs, `vite.config.ts` | low | Patched: one global block before the per-module entries, with fixtures. |
| Deferred note says div by zero gives NaN | low | Real: it returns zero. Note corrected, behaviour pinned in `big.test.ts`. |
| Failure reasons not asserted | low | Patched: reason checks added for `too long`, `out of range`, `not canonical`, `malformed`. |
| Contract round trip epsilon-only, no zero or negatives | low | carried: already deferred (break_eternity perturbs the mantissa). |
| `library.ts` cast untested in a Vite bundle | maybe-false | carried: deferred to Story 1.7. |
| Eternity adapter under shipped source | low | carried: rejected, no production entry imports it. |
| `encodeBig` accepts non-normalized mantissa | low | Rejected: the library normalizes and 2000 random round trips pass. |
| `isFinite` true for Infinity, `encode`/`decode` error types differ, `cmp` with NaN, mutable `ZERO` | low | Rejected: documented behaviour or no caller yet. |
| Spec versus sprint status, adapter interface drift (`toParts`), architecture function list | false | Sprint moves to `review` as the legend says; §4.2 has no function list to update. |
| PR text lists dependencies | medium | Patched in the PR body: now includes `pad-end` and `pure-rand`. |

## Design Notes

The contract suite needs a library-neutral surface, so each library gets a tiny adapter (`fromParts`, `add`, `pow`, `log10`, `cmp`, `toParts`) and the properties run over both. The facade binds break_infinity.js directly; it is not generic, because a generic facade costs speed on the hot path (architecture 4.2).
