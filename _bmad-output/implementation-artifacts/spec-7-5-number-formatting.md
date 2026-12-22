---
title: 'Story 7.5: Number formatting'
type: 'feature'
created: '2026-12-22'
baseline_commit: '64e6acd11e01f060ee0fd557f854780d2fbe755b'
status: 'in-review'
route: 'dispatch'
review_loop_iteration: 1
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** A `Big` has no player-facing text, so a late-game price or income cannot be read. Serves FR33, G1 (epics.md, Story 7.5). Not balance-affecting; no ASVS or WCAG requirement is cited (the output is plain text for the UI to render).

**Approach:** Pure `format(value, settings) -> string` in `src/ui/format/`, with no DOM and no clock, over the `core/big` facade only. Three formats (Named, Scientific, Logarithmic) follow owner decision OD4: Named uses full lowercase words with two decimals; below 1e6 every format shows the number grouped with up to two decimals, trailing zeros dropped; every format truncates and never rounds up; zero is `0`. The settings control and its storage are Story 7.6; this story defines the format type and the function.

## Boundaries & Constraints

**Always:** Named steps one name per factor of 1,000 from million (1e6) to centillion (1e303, 100 names, the short scale), then `aa` to `zz` (676 suffixes, `aa` at 1e306), then `Aa` to `Zz` (676, ending at 1e4359 to 1e4361), then Scientific for 1e4362 and above. Scientific is the mantissa to two decimals, `e`, the exponent (`1.23e45`). Logarithmic is `e` and the base-10 log to two decimals, always two (`e45.09`, `e6.00`). Truncation works on the exact decimal digits of the value, not on a float product, so `9.999999999999999e6` is `9.99 million`, never `10 million`. A value that is not a number (NaN) formats as `NaN` and never throws.

**Never:** A new dependency, a `core` change, a balance key, DOM or `Date` or `Intl` in `ui/format` (grouping is a plain comma, so output does not depend on the device locale), wiring every shell number to the formatter (Epic 10 does this), the settings control or storage (Story 7.6).

## I/O & Edge-Case Matrix

| Scenario | Input | Expected (Named / Scientific / Logarithmic) |
|----------|-------|-----------------------------------|
| Zero | 0 | `0` in all three |
| Below 1e6 | 999,999; 12.5; 1000; 0.125 | `999,999`; `12.5`; `1,000`; `0.12` in all three |
| Truncation | 1.999e6; 999,999.999 | `1.99 million`, `1.99e6`, `e6.30`; `999,999.99` |
| 1e6 | 1e6; 1.5e6 | `1 million`, `1e6`, `e6.00`; `1.5 million`, `1.5e6`, `e6.17` |
| Centillion | 1e303; 9.99e305; 1e306 | `1 centillion`; `999 centillion`; `1 aa` |
| Letter ends | 1e2331; 9.99e2333; 1e2334 | `1 zz`; `999 zz`; `1 Aa` |
| Largest Zz and above | 9.99e4361; 1e4362 | `999 Zz`; `1e4362` |
| Negative | -12.5; -1.5e6 | `-12.5`; `-1.5 million`; a leading `-` before the magnitude's text |
| Tiny nonzero | 0.004; -0.004 | `0`; `0` (never `-0`) |
| Not a number | NaN | `NaN` |

</frozen-after-approval>

## Code Map

- New `src/ui/format/format.ts`: `NumberFormat` (`'named' | 'scientific' | 'logarithmic'`), `FormatSettings`, `format`, `NAMES` (the 100 names), `unitName`. Reads a value through `encodeBig` (exact, normalised mantissa digits and exponent) and `isFinite` from `core/big/index.ts`; nothing else of the library.
- New `src/ui/format/index.ts` re-exports. New `src/ui/format/format.test.ts` (table, names, truncation) and `src/ui/format/format.property.test.ts` (fast-check).
- Not changed: `src/core/**`, `src/data/**`, the shell. The shell prints no `Big` today (`ExportSave`, `ImportSave` show dates and place names).
- Docs: architecture "As built (Story 7.5)" beside the `ui/format` line, epics.md 7.5, `deferred-work.md`, `sprint-status.yaml`.

## Tasks & Acceptance

**Execution:**
- [x] Tests first, own `test:` commit, red for the right reason (assertions, not a missing module).
- [x] `src/ui/format/format.ts`, `index.ts`.
- [x] Docs, deferred-work, spec and sprint status to `review`.

**Acceptance Criteria:**
- Given a `Big` and Named, when formatted, then values run million to centillion, `aa` to `zz`, `Aa` to `Zz`, then scientific.
- Given Scientific and 1.23e45, then `1.23e45`. Given Logarithmic, then `e` and the log to two decimals (`e45.09` for a value whose log is 45.09 to 45.10).
- Given the boundary values, then a table test covers each for every format.
- Given the format functions, then they are pure, in `ui/format/`, and import nothing from the DOM, the platform, the clock or `Intl` (a test reads the source and fails on those words).
- Given any value, then the text never reads above the value (property test). From 1e6 it reads below by less than 1% (Named, Scientific) or 0.01 of a log (Logarithmic); below 1e6 by less than 0.01 in absolute terms (so 0.019 reads `0.01`).

## Implementation Notes

- Built as specced in `src/ui/format/format.ts` (`format`, `NAMES`, `unitName`, `NumberFormat`, `FormatSettings`) and `index.ts`. The test commit carried a throwing stub so the table failed on assertions; the implementation commit replaced it.
- Truncation is on the digit string from `encodeBig`. Logarithmic's float log10 can land above a hundredth boundary (review finding: 61 of 891 probed mantissas), so the cut subtracts 1e-9 hundredths before `Math.floor`; the text then never reads above the true log, and reads one hundredth low for a value within 1e-11 above a boundary (`1.0232929922807543e45` reads `e45.00`, true 45.01000000000000717; about 297 doubles).
- Review patches: a `Big` past the library's exponent limit no longer throws: overflow (not representable) reads `NaN`, a nonzero underflow reads `0`, and only `RangeError` is caught; a saturated Infinity is the same value as the largest finite `Big` (`1e9000000000000000`) and its text is pinned and owner-to-confirm; an unknown `numberFormat` at runtime reads as Named (Story 7.6 will read it from storage); the Named names 21 to 99 are checked against an independent Conway-Wechsler build in the test; the purity test also reads `index.ts` and strips trailing comments.
- The shell and debug panel print no `Big`, so nothing is wired. Story 7.6 supplies the setting, Epic 10 the screens (deferred-work entries `owner: story 7.6` and `owner: epic 10`).
- The purity test reads `format.ts` with comment lines removed, so a comment may name what the file avoids.
- Mutation checks run (each failed the suite): log rounding, three decimals, ceil for the group, no upper-case letters, `-0`, a `Date` call.
- Names are Conway-Wechsler with three dictionary spellings; the owner-to-confirm list is in Design Notes and in `deferred-work.md` (`owner: owner decision`).

## Spec Change Log

- 2026-12-22 (resolve and fix): no change to the frozen block. Its Intent says Named "uses full lowercase words" but `Aa` to `Zz` are not lowercase words; epics.md Story 7.5 carries the OD4 wording and the Approach follows OD4 (a), so this is recorded, not renegotiated. Owner-to-confirm in the PR.

## Review Triage Log

Three independent reviewers ran (Blind Hunter, Edge Case Hunter, Verification Gap; general-purpose, sonnet, effort high). Verdicts are mine.

| # | Finding (source) | Verdict | Route and evidence |
|---|---|---|---|
| 1 | An overflowed `Big` makes `encodeBig` throw `RangeError` (BH, EC) | medium | patch: probe confirmed `mul(1e9e15, 1e9e15)` threw; now `NaN`, test added |
| 2 | An unknown `numberFormat` throws `TypeError` from 1e6 (BH, EC, VG) | medium | patch: `Object.hasOwn` fallback to Named; test with `bogus`, `constructor`, `toString`, `undefined` |
| 3 | Float log can read one hundredth above the true log (EC, BH) | high | patch: exact check in Python showed `2.1877616239495525` has log 0.33999 where the float says 34.0; epsilon plus clamp, table row; mutant without it fails |
| 4 | `log10` could return 1.0 for a mantissa under 10, giving `e6.100` (BH, EC) | false | the largest mantissa below 10 (9.999999999999998) gives 0.9999999999999999 here; the cut floors to 99 |
| 5 | Only 36 of 100 names pinned (BH, VG) | medium | patch: test builds 21 to 99 independently; two typo mutants now fail (VG's four survivors included) |
| 6 | Code Map says `suffixFor` (BH, EC) | low | patch: `unitName` |
| 7 | AC "never below by 1%" is false below 1e6 (EC) | medium | patch: AC reworded; the matrix rows already showed it (0.125 reads 0.12) |
| 8 | Infinity prints `1e9000000000000000`; no test (BH, EC, VG) | low | reopened by the second review: the saturated value equals the largest finite `Big`, so no NaN rule can separate them; the text is pinned by a test and listed owner-to-confirm |
| 9 | Purity test: trailing comments, multi-line imports, `index.ts`, `globalThis` (BH) | low | patch: all four |
| 10 | Negative property stops at 1e400 (BH) | low | patch: to 1e4500 |
| 11 | epics.md says "full lowercase words" but `Aa` to `Zz` are not (BH) | low | patch: wording |
| 12 | Barrel `index.ts` untested (VG) | low | patch: a test reads the barrel |
| 13 | Accessibility of `1.23e45` read aloud has no check (BH) | low | defer: already `owner: epic 10`; a PR checklist line records it |
| 14 | Logs: Spec Change Log empty; mutations not reproducible; Verification lists e2e (BH) | low | reject: no loopback happened; e2e is required by the owner for src/ui |
| 15 | A `make unit` run failed the logarithmic order property: "expected 4500 to be less than or equal to 4499.99" (mine, after widening exponents to 4500) | test fault, not a format bug | the test sorted by the float log; `4499 + log10(9.999999999999998)` and `4500 + log10(1)` are both 4500 in a double, so the pair was ordered the wrong way round. Reproduced with those two inputs; the test now orders by exponent then mantissa; 8 reruns pass. Recorded because the counterexample was a real one |

Second review (four reviewers: Blind Hunter, Edge Case Hunter, Verification Gap, Acceptance Auditor): no acceptance criterion violated; 23 findings, 15 patched in the resolve-and-fix commit (float-product and purity mutants now fail; underflow reads `0`; suffix boundaries n=1 to 100 tested through `format` against an independent name build; exact digit-string oracle; near-boundary rows; comment and doc fixes), 2 dismissed with a note (the unknown-format test name, `fromString('0.57')` reads `0.56` because the library stores it just under), the rest information.

## Design Notes

Names: the Conway–Wechsler system (J. H. Conway and A. Wechsler, as tabulated at https://en.wikipedia.org/wiki/Names_of_large_numbers, section "Systematic numbers") joins a unit prefix and a tens stem (un, duo, tres, quattuor, quinqua, ses, septen, octo, noven; deci, viginti, triginta, ... nonaginta) and ends in `-illion`; n=1 to 9 are million to nonillion, n=10 decillion, n=100 centillion. Three names follow the common dictionary spelling instead: 15 `quindecillion` (not quinquadecillion), 16 `sexdecillion` (not sedecillion), 19 `novemdecillion` (not novendecillion). The full list is `NAMES` in `format.ts`. The index n sits at 1e(3n+3).

`encodeBig` gives `<mantissa>e<exponent>` with the shortest round-trip mantissa, so truncating its decimal string is exact. Mantissa digits are shifted by a whole number of places, never multiplied.

Owner-to-confirm assumptions: trailing zeros are dropped above 1e6 as well as below in Named and Scientific (`1 million`, not `1.00 million`) but Logarithmic always shows two decimals (`e6.00`), as the criterion says; negatives print `-` before the magnitude's text and the Logarithmic format shows the log of the magnitude; a tiny nonzero value reads `0`; `NaN` reads `NaN`; the suffix list above; `sexdecillion` and the two other dictionary spellings.

## Verification

**Commands:**
- `scripts/toolchain-check.sh`, `make lint unit`, `npm run test:e2e` -- expected: pass.
