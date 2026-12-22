---
title: 'Story 7.5: Number formatting'
type: 'feature'
created: '2026-12-22'
baseline_commit: '64e6acd11e01f060ee0fd557f854780d2fbe755b'
status: 'in-review'
route: 'dispatch'
review_loop_iteration: 0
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

- New `src/ui/format/format.ts`: `NumberFormat` (`'named' | 'scientific' | 'logarithmic'`), `FormatSettings`, `format`, `NAMES` (the 100 names), `suffixFor`. Reads a value through `encodeBig` (exact, normalised mantissa digits and exponent) and `isFinite` from `core/big/index.ts`; nothing else of the library.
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
- Given any value, then the text never reads above the value (property test), and never below it by more than 1% (Named, Scientific) or one hundredth of a power of ten (Logarithmic).

## Implementation Notes

- Built as specced in `src/ui/format/format.ts` (`format`, `NAMES`, `unitName`, `NumberFormat`, `FormatSettings`) and `index.ts`. The test commit carried a throwing stub so the table failed on assertions; the implementation commit replaced it.
- Truncation is on the digit string from `encodeBig`; `Math.floor` on the mantissa's log10 is the only float step (Logarithmic), and a mantissa within one ulp of a hundredth boundary could read one hundredth high. Accepted: the log is an approximation of a quantity the player cannot afford-check by.
- The shell and debug panel print no `Big`, so nothing is wired. Story 7.6 supplies the setting, Epic 10 the screens (deferred-work entries `owner: story 7.6` and `owner: epic 10`).
- The purity test reads `format.ts` with comment lines removed, so a comment may name what the file avoids.
- Mutation checks run (each failed the suite): log rounding, three decimals, ceil for the group, no upper-case letters, `-0`, a `Date` call.
- Names are Conway-Wechsler with three dictionary spellings; the owner-to-confirm list is in Design Notes and in `deferred-work.md` (`owner: owner decision`).

## Spec Change Log

## Review Triage Log

## Design Notes

Names: the Conway–Wechsler system (J. H. Conway and A. Wechsler, as tabulated at https://en.wikipedia.org/wiki/Names_of_large_numbers, section "Systematic numbers") joins a unit prefix and a tens stem (un, duo, tres, quattuor, quinqua, ses, septen, octo, noven; deci, viginti, triginta, ... nonaginta) and ends in `-illion`; n=1 to 9 are million to nonillion, n=10 decillion, n=100 centillion. Three names follow the common dictionary spelling instead: 15 `quindecillion` (not quinquadecillion), 16 `sexdecillion` (not sedecillion), 19 `novemdecillion` (not novendecillion). The full list is `NAMES` in `format.ts`. The index n sits at 1e(3n+3).

`encodeBig` gives `<mantissa>e<exponent>` with the shortest round-trip mantissa, so truncating its decimal string is exact. Mantissa digits are shifted by a whole number of places, never multiplied.

Owner-to-confirm assumptions: trailing zeros are dropped above 1e6 as well as below in Named and Scientific (`1 million`, not `1.00 million`) but Logarithmic always shows two decimals (`e6.00`), as the criterion says; negatives print `-` before the magnitude's text and the Logarithmic format shows the log of the magnitude; a tiny nonzero value reads `0`; `NaN` reads `NaN`; the suffix list above; `sexdecillion` and the two other dictionary spellings.

## Verification

**Commands:**
- `scripts/toolchain-check.sh`, `make lint unit`, `npm run test:e2e` -- expected: pass.
