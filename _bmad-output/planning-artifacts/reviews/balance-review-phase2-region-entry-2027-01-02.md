# Balance review: Phase 2 regions 2 and 3 stall ratio (Story 11.2, PR #174)

Date 2027-01-02. Measured on branch `agent/story/11-2-phase-2-harness-run-and-the-regions-2-and-3-targets` (head `abcedbd`), in a detached worktree, because `main` has no Phase 2 harness. No file under `src/`, no target, band, golden report or config file was changed in the repository. Nothing was posted or committed.

## Question

What change makes the Phase 2 regions 2 and 3 targets pass at nominal (no `pass (tolerance)`) over seeds 1 to 20, while keeping the Phase 1 results and the nightly bands? The orchestrator's hypothesis was that the rival base at a region's first location (`RIVAL_REGION_BASE * RIVAL_REGION_STEP^region * RIVAL_LOCATION_STEP^location`, 0-based) is too low, so 2.1 is won on arrival.

**Answer in short.** The hypothesis is only partly right, and `RIVAL_REGION_STEP` cannot fix the gate by itself. The zero-second wins come from the Float in the Till franchise gift (Move on gives cash worth 60 s x effect x level of the previous location's income). That cash buys region 1 items, with milestone multipliers, at once. It happens at 2.3 and 3.3 on `idle` as well as at region entry. Reducing the Float gift in regions 2 and 3 passes every Phase 2 target at nominal on 60 of 60 runs and leaves Phase 1 byte-identical.

## Knobs and owner (D34)

| Knob | Where | Shipped | Owner |
| --- | --- | --- | --- |
| `RIVAL_REGION_STEP` | `src/data/balance.ts:95` | 14 | owner (D34). No effect on region 1 (exponent 0) |
| `RIVAL_LOCATION_STEP` | `src/data/balance.ts:96` | 2.45 | owner (D34); retuned in Story 9.5 for region 1, so not swept |
| Float in the Till `effect`, `baseCost`, `costGrowth` | `src/data/franchise.ts:13` (index 2) | 1, 40, 2 | owner. The file header says OD1 allows base costs and growths only; effects are the GDD's (`gdd.md:312`, "+1 minute of previous income per level") |
| Float scale for regions 2 and later | does not exist; code option, `src/core/state/moveon.ts` | none | owner decision, and a new named `BalanceConfig` key |
| Items 5 to 8 base cost and output | `src/data/items.ts` | see file | OD4 allowed; five probes in the spec already failed |

## Commands run

All in `/tmp/balance-phase2` (detached at `abcedbd`, `npm ci`), seeds 1 to 20 unless stated, each heavy command under `flock /tmp/sausage-heavy.lock`. Phase 2: `npm run sim -- --phase 2 --profile idle,active,baseline --seeds 1-20 [--set ...] --out <f> --md <f>`. Phase 1: `npm run sim -- --phase 1 --profile idle,active,baseline,activeHeld --seeds 1-20 [--set ...] --out <f>`. Offline: `npm run sim -- --phase 1 --profile mixed,longAbsence --seeds 1-5 [--set ...] --out <f>`. Compared with `node src/sim/cli.ts compare`. The gate verdict was read as `scripts/integration.mjs` does: every target's `status` in the `--out` JSON, and `pass (tolerance)` counted as a failure. The as-is Phase 2 run was repeated and the two JSON files were byte-identical.

| Option | `--set` | Config hash |
| --- | --- | --- |
| as-is | none | `fc47904978bbea3b` |
| Region step 30 | `RIVAL_REGION_STEP=30` | `5903d7101fd28fd1` |
| Region step 36 | `RIVAL_REGION_STEP=36` | `757cf1b108311673` |
| Region step 75 | `RIVAL_REGION_STEP=75` | `b4c088897102125a` |
| Region step 147 (region 2 entry at the 1.4 ceiling) | `RIVAL_REGION_STEP=147` | `2b6ab4e71e568078` |
| Region step 300 | `RIVAL_REGION_STEP=300` | `0568c968b78b4cdf` |
| Float effect 0.25 / 0.2 / 0.15 | `franchise.2.effect=...` | `5b2f330f60dde8b9` / `ed64ebbbe77c55ea` / `9ee50cc667891ea8` |
| Float effect 0.1 | `franchise.2.effect=0.1` | `918748674e430045` |
| Float effect 0.05 | `franchise.2.effect=0.05` | `d5795a4876b94343` |
| Float base cost 150 / 400 / 1000 | `franchise.2.baseCost=...` | not recorded (1000 passes) |
| Step 36 + effect 0.25 | both | `f4b73b81adef5311` |
| Step 20/24/30 + effect 0.25; step 20 + effect 0.15 | both | four hashes, in the harness files |
| Code option, Float gift x0.1 on a Move on into region 2 or later | throwaway `FLOATK=0.1` in `/tmp/balance-phase2-code`, `moveon.ts` one line, never committed | `fc47904978bbea3b` (unchanged, because the factor was not in the config) |

The review lenses also ran effects 0.12 and 0.13 (idle, 20/20 pass) and mixed Phase 2 runs.

## The mechanism

Evidence for each step, from the runs above and from the code.

1. `createMoveOn` clears items but gives `START_CASH + floatSeconds x incomeBeforeEvents` of the location left (`moveon.ts`, `franchise.ts:52`). All reached regions' items stay buyable (`apply.ts:126`), with milestone multipliers.
2. Dividend income is a percentage of the current location's item income (`dividend.ts`), so it is zero at arrival. It is not what wins the location.
3. With the gift, an income is bought at time 0. It beats the next rival when the gift's payback is short against the ratio of the next base to the left rival: roughly `seconds / payback >= RIVAL_LOCATION_STEP / (1 + 9 f)`, where `f` is the fraction of the rival's growth the player let pass. A win late in a location (`f` near 1) therefore wins the next one at once. This is the same trap the `franchise.ts` header records for region 1 ("a minute of previous income won location 3 on arrival").
4. Hypothesis test. Raising `RIVAL_REGION_STEP` to 30 and 36 leaves `idle` 2.1 at 0 s on 20 of 20 seeds and 2.3, 3.1, 3.3 as well; at 147 and 300 the entry is no longer a 0 s win, but other locations (2.3 at 147, 2.2, 2.4, 3.2, 3.4 at 300) still are. Those steps also push the region 3 dividend share to 0.50 to 0.52 and fail `dividend-band`, and at 300 `location-attainable`. So the base at region entry is a real contributor (the entry at 2.1 does go from 0 s to 1,556 s at step 147), but it is not the cause of the wins inside a region, and no value of the step passes.
5. Confirmation by intervention. Reducing only the Float gift turns every 0 s stage into a normal one (`idle` 2.1: 0 s to 756 s median).

## Numbers

### As-is on this branch (seeds 1 to 20)

| Profile | stall-ratio | location-attainable | dividend-band | no-stall |
| --- | --- | --- | --- | --- |
| idle | fail 20 | pass 20 | pass 20 | pass 20 |
| active | fail 20 | n/a | pass 20 | pass 20 |
| baseline | fail 20 | n/a | pass 20 | pass 20 |

`idle` stage medians (s): 2.1 0, 2.2 1,047, 2.3 0, 2.4 1,683, 3.1 0, 3.2 1,208, 3.3 0, 3.4 1,543. `active`: 2.1 605, 2.2 341, 2.3 361, 2.4 1.6, 3.1 476, 3.2 2.0. `active` and `baseline` reports are identical. Seeds with 3.1 at 0 s on `active`: 7 of 20. Region medians and worst seeds are in the next table.

### Phase 2 verdicts, seeds 1 to 20 (idle / active; baseline equals active in every run)

| Option | idle stall | active stall | dividend-band | location-attainable (idle) | Nominal everywhere |
| --- | --- | --- | --- | --- | --- |
| as-is | fail 20 | fail 20 | pass | pass | no |
| step 30 | fail 20 | fail 20 | tolerance 60 | pass | no |
| step 36 | fail 20 | fail 20 | tolerance 60 | pass | no |
| step 75 | fail 20 | fail 20 | fail 60 | pass | no |
| step 147 | fail 20 | fail 20 | fail 60 | tolerance 17, fail 3 | no |
| step 300 | fail 20 | fail 20 | fail 60 | fail 20 | no |
| effect 0.25 | fail 20 | fail 20 | pass | pass | no |
| effect 0.2 | fail 20 | pass 20 | pass | pass | no |
| effect 0.15 | fail 15, pass 5 | pass 20 | pass | pass | no |
| **effect 0.1** | pass 20 | pass 20 | pass | pass | **yes** |
| effect 0.05 | pass 20 | pass 20 | pass | pass | yes |
| base cost 150 / 400 | fail 20 / fail 20 | fail 16 / fail 1 | pass | pass | no |
| base cost 1000 | pass 20 | pass 20 | pass | pass | yes |
| step 36 + effect 0.25 | pass 20 | pass 20 | tolerance 60 | pass | no |
| step 20 + effect 0.25 | fail 1 | pass | tolerance 1 | pass | no |
| step 24 + effect 0.25 | fail 20 | n/a | tolerance 20 | pass | no |
| step 30 + effect 0.25; step 20 + effect 0.15 | pass | pass | tolerance 20 each | pass | no |
| **code option, Float x0.1 from region 2** | pass 20 | pass 20 | pass | pass | **yes** |

Every combination with a larger region step passes the stall ratio at best and leaves the dividend share at 0.41 to 0.44 (tolerance). A larger region step raises the region 3 share because the old dividend lines weigh more against a slower new region.

### Passing options against as-is (medians over seeds 1 to 20; worst seed in brackets)

| Measure | as-is | effect 0.1 | effect 0.05 | base cost 1000 | code option x0.1 |
| --- | --- | --- | --- | --- | --- |
| idle stall-ratio max (nominal 3) | unbounded | 1.66 | 1.52 | 1.22 | 1.63 |
| active stall-ratio max | unbounded | 2.30 | 1.64 | 1.54 | 2.30 |
| idle region 2 (s) | 2,734 (2,784) | 4,629 (4,665) | 5,142 (5,226) | 8,257 (8,300) | 4,618 (4,685) |
| idle region 3 (s) | 2,747 (2,789) | 4,614 (4,672) | 5,205 (5,324) | 7,561 (7,682) | 4,624 (4,697) |
| active region 2 (s) | 1,468 (2,011) | 2,777 (2,885) | 2,924 (3,038) | 3,441 (3,612) | 2,777 (2,885) |
| active region 3 (s) | 1,702 (1,861) | 3,201 (3,392) | 3,531 (3,652) | 5,031 (5,149) | 3,201 (3,392) |
| idle slowest location (s, cap 5,400) | 1,711 | 1,533 | 1,751 | 2,552 | 1,534 |
| idle unlock (s) | 14,603 (14,725) | 18,833 (18,931) | 20,016 (20,263) | 26,159 (26,345) | 18,363 (18,464) |
| active unlock (s) | 6,870 (7,597) | 9,708 (9,940) | 10,200 (10,552) | 12,179 (12,505) | 9,708 (9,940) |
| dividend share region 2 / region 3 (idle) | 0.27 / 0.38 | 0.30 / 0.39 | about 0.30 / 0.40 | 0.29 / see files | 0.30 / 0.394 |

Region 3 dividend share under effect 0.1 and the code option is 0.390 to 0.395, against a nominal 0.4: a margin of 0.005 to 0.010. The harness row shows only the region 2 reading, so the margin is hidden in the report. Under effect 0.05 it reaches 0.396.

### Phase 1 and nightly (seeds 1 to 20 for Phase 1, seeds 1 to 5 for offline)

| Option | Phase 1 verdict | Phase 1 results moved? | mixed and longAbsence bands |
| --- | --- | --- | --- |
| RIVAL_REGION_STEP 30 (and any step) | pass | No. `compare` shows only the config hash changed, since region 1 has exponent 0 | pass, identical |
| effect 0.1 | pass, all targets nominal | Yes. `idle` region 1 median 9,143 to 9,620 s (+5%); `activeHeld` 4,289 to 5,042 s; `active`, `baseline` unchanged (3,777 s). Golden report moves | pass, identical to as-is |
| effect 0.05 | pass | `idle` 9,713 s; `activeHeld` 5,058 s | pass |
| base cost 1000 | pass | `idle` 10,365 s (+13%); `activeHeld` 5,210 s | pass, identical |
| **code option x0.1** | pass | **No.** `compare` shows no changed row, and the config hash is the same | pass, identical to as-is |

The nightly profiles (`--phase 1`) stop in region 1 and never make a Move on into region 2. Identical results therefore show only that they cannot see this change, not that offline play is safe. Rival event cost was not re-run: no option touches events, counters or rates.

### Report-only `mixed`, Phase 2, seeds 1 to 5 (measured for the code option)

| Seed | as-is wall clock to the final region (s) | code option (s) |
| --- | --- | --- |
| 1 | 90,588 | 150,000 |
| 2 | 90,592 | 121,123 |
| 3 | 90,627 | 150,000 |
| 4 | 90,626 | 121,133 |
| 5 | 90,566 | 121,166 |

These stay inside the PRD's 86,400 to 172,800 s span (one lens quoted it for M5 and D50; I have not re-read the PRD) but move by whole 8-hour absence cycles, up to +59,000 s. Several `mixed` locations still fall to 0 to 2 s with the code option (3.1 on seed 1 and 3.3 on seed 3 for example), because `mixed` holds a higher Float level. Those readings are report-only in Story 11.2 and are not gated.

### Saved values and `SCHEMA_VERSION` (AGENTS.md, architecture 9.3)

- Region step: a config value only. No saved field changes. No bump.
- Float `effect` or the code factor: changes what a saved Float level pays, not what a save may hold. No payload field, cap or `maxLevel` moves. No bump, no migration. Existing saves with Float levels lose 90% of the gift from region 2 on. The spec and PR must state this.
- Float `baseCost` raised: a raised cost is listed in AGENTS.md as needing a statement. Saved levels stay valid. I judge no bump, but the owner should confirm, since existing saves hold Float levels at the old price.

## Findings kept and dismissed

Review step: `bmad-review` with `lenses=balance,adversarial`. Two lens subagents ran (model sonnet, effort high): a balance lens and an adversarial lens, both independently and both to completion. Their output is summarised below, with grades. The third-party claims were checked against my data where stated.

Kept (with evidence grade):

- The fix sits on a cliff in Float seconds, not in effect alone. Stall-ratio idle pass counts: effect 0.05, 0.1, 0.12, 0.13 all 20 of 20; 0.15 5 of 20; 0.2, 0.25 0 of 20. Confirmed. Bots hold Float level 2 to 4 at region entry; level 6 or more is Hypothesized to bring the 0 s wins back (`mixed` holds level 6 and still shows 0 to 2 s wins at effect 0.1; confirmed by the balance lens). The owner should treat 0.1 as a value with about one Float level of headroom. Guard: a bound by destination, for example `min(float, k x destination arrival income)`, would remove the cliff. It was not built or measured.
- The fix is a change to a GDD value and OD1 only covers costs and growths (`franchise.ts` header). Confirmed. The cost-only option (base cost 1000) passes and stays inside OD1, but prices Float out of the whole run, slows `idle` unlock by +79%, and moves Phase 1 region 1 by +13%.
- The code option hides a factor outside the config (the config hash does not change) and leaves the UI and GDD text ("+1 minute per level") wrong for regions 2 and 3. Confirmed by inspection. If chosen, the factor becomes a named `BalanceConfig` key with a schema, fixture and hash change, a test of the scaled gift, and the copy is updated.
- The code option keeps Phase 1 byte-identical. Effect 0.1 moves Phase 1 and the golden report. Confirmed. The `activeHeld` mean moves from a bimodal 3.8k or 4.9k s to 4.9k to 5.1k s; a median compare shows +30% on the fast seeds (corrected from my first summary, which used the mean).
- The nightly bands cannot see Float in region 2. Confirmed (Phase 1 stops in region 1). The `mixed` Phase 2 run above is the only offline evidence, and it shows large wall-clock growth.
- `activeHeld`, dimension 2 (twist targets), and seeds 21 and above were not run under Phase 2. The harness has no Phase 2 target group for `activeHeld`. Hypothesized risk: Brand Recognition raises Shares earned and so the Float level at entry. Not measured.
- Region 3 dividend share is 0.390 to 0.396 against 0.4. Confirmed. Any later story that adds income or moves a rival knob can push it to tolerance, which is a gate failure.
- Pacing cost. Idle region 2 +69%, region 3 +68%; active region 2 +89%, region 3 +88%; unlock idle +26% to +29%, active +41% (code option against as-is). Confirmed. The owner should confirm this is the intended pace.
- No target detects a 0 s win directly; a 0 s stage followed by a normal one is caught only through the unbounded ratio. Confirmed in the code of `stallRatio`. Follow-up, not part of this change (a floor test over Phase 2 location durations).
- Three corrections to my input summary, applied above: effect 0.25 also fails on `active`; steps 30 and 36 give a tolerance dividend share, not a plain fail; the unlock medians are 14,606 and 6,890 s in the lens's calculation against 14,603 and 6,870 s in mine (the difference is rounding of which stage is read as last; the order of magnitude is the same).

Dismissed:

- "The 19x mechanism is asserted without a trace" (adversarial). Partly accepted: the intervention (Float reduced, 0 s wins vanish) is the evidence, and I did not trace one arrival's cash and bought income. I have marked the mechanism Deduced and confirmed by intervention, not traced.
- "The idle bot values Float by the config effect, so the code option confounds bot policy" (adversarial, `policy.ts`). Not verified; I did not read the policy. Listed as an open check for the build, not a finding I can grade. The effect 0.1 option re-values Float in the bot and gives the same pass, which limits the confound.
- "Idle seeds are one trajectory" (adversarial). Accepted as a caveat. The 0.15 run splits 15 to 5 over seeds, which shows seed spread does matter at the cliff.
- "SCHEMA_VERSION unstated" (adversarial). Accepted and answered above.
- "Effect and code option are not equivalent" (balance). Accepted, and it drives the recommendation.

## Options

1. **Leave as is.** Gate fails on all 60 runs, spec AC3 stays blocked. No change to saves or Phase 1.
2. **`RIVAL_REGION_STEP` only (30 to 300).** Passes no run. Fixes region entry at 147 and above, but in-region 0 s wins stay, the dividend band fails at 75 and above, and `location-attainable` fails at 300. Not recommended. No saved values change; no bump.
3. **Float effect 0.1 (or 0.05), config only.** Passes everything at nominal. Moves Phase 1 (`idle` +5%, `activeHeld` +17% by mean) and the golden report, and is a change to a GDD value beyond OD1. Changes what a saved Float level pays; no bump.
4. **Float base cost 1000, inside OD1.** Passes with the widest stall margin (idle 1.22, active 1.54), but prices Float out of every run, moves Phase 1 (`idle` +13%), and makes region 2 and 3 pacing much slower (idle unlock +79%, active +77%). The cost threshold is between 400 (fails) and 1000 (passes) and was not narrowed. A raised cost: state the `SCHEMA_VERSION` decision (I judge no bump).
5. **Code option: Float gift scaled by a named constant (0.1) on a Move on into region 2 or later.** Passes everything at nominal, leaves Phase 1, the golden report and the nightly bands untouched, and leaves region 1's Float design alone. Costs: a new config key, UI and GDD copy, a cliff with about one Float level of headroom, and a slower Phase 2 (idle unlock 18,363 s, active 9,708 s). No saved field changes; no bump.
6. **Combine a larger region step with a smaller Float effect.** Passes the stall ratio but leaves the dividend band at tolerance (0.41 to 0.44) on every combination tried. Not acceptable without loosening the band, so not recommended.

No option above passes by loosening a target, tolerance or band.

## Recommendation and route

**Recommend option 5**: scale the Float in the Till gift on a Move on into region 2 or later by a named balance constant of 0.1 (effect-equivalent 6 s per level), leaving region 1 as shipped. It passes all Phase 2 targets at nominal on 60 of 60 runs (idle stall ratio at most 1.63, active at most 2.30, against a nominal 3), and Phase 1 and the mixed and longAbsence bands are unchanged.

**Route: `gds-gdd`** (it changes a GDD value, "+1 minute per level", and pacing), then `bmad-correct-course` for the Story 11.2 scope, since AC3 was frozen with OD4 allowing items 5 to 8 only. The fix is a new story or a spec change, not a fold-in to 11.2's harness work. Whether it needs an owner decision: yes, D34 (the knob), the GDD value, and OD1's scope.

Fallback if the owner will not add a code path: option 3 at effect 0.05 or 0.1, accepting that Phase 1 and the golden report move and must be regenerated and listed in the PR with before and after values.

## What the owner must decide

1. Whether Float in the Till may be weakened in regions 2 and later (GDD value "+1 minute per level"), and by how much (0.1 is the recommended value; 0.15 already fails on `idle`).
2. Whether the change is a code path with a named constant (option 5, Phase 1 unchanged) or a plain effect change (option 3, Phase 1 moves), and whether OD1's limit on effect changes is waived.
3. Whether a bound by destination (float capped against the destination's arrival income) should replace the fixed factor, to remove the cliff at Float level 6 or more. Not built or measured here.
4. Whether the slower Phase 2 is acceptable: idle region 2 and 3 about +68%, active about +88%, unlock +26% idle and +41% active, and `mixed` up to +59,000 s.
5. What to do for `mixed`, `activeHeld`, dimension 2 and seeds 21 and above, none of which was gated here, and for `mixed` 0 to 2 s wins that remain with the code option.
6. The `SCHEMA_VERSION` statement: none of the options adds, removes or retypes a saved field; existing saves with Float levels lose value from region 2 on. Confirm that no migration or refund is wanted.
7. Whether to add a direct guard for 0 s location wins (a floor test, or a target), and a visible region 3 dividend margin in the report (0.390 to 0.396 against 0.4). Both are follow-ups, not part of this change.
8. Any D35 tolerance passes: none are recommended here, and none of the recommended option's results use one.
