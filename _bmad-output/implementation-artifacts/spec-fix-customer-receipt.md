---
title: 'State the Cash a customer actually paid'
type: 'bugfix'
created: '2027-01-01'
status: 'in-progress'
baseline_commit: '9878348e7071d9dbde0d99e4dc3928c2b08153bd'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/.orchestrator/common.md'
  - '{project-root}/docs/standards/accessibility-web.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem.** The third-party report describes a 25th-customer receipt of £4,159.91 for a grant of £4,119.525. The shell prices the reward at the higher income that Regular Custom unlocks after the grant. [Issue #148](https://github.com/Ziggiyzoo/SausageClickerIdle/issues/148)

**Approach.** Under OD4 the free Bulk order serve and the Bulk order Sausage Catch claim report the actual transaction's `cashEarned` delta. The receipt is the visible text of the Customer region's polite status, which also announces it (G1, FR40, FR41, UX-DR5, WCAG 4.1.3). See AC1–AC4.

## Boundaries & Constraints

- Subtract the lifetime Cash total immediately before the core action from the first published state of that successful action. Runtime catch-up and pending steps precede the measurement. Use `Big` subtraction and the existing spoken number-format setting and truncation. The same amount reaches the visible receipt and announcement. See AC1–AC4.
- Keep core payouts, achievement rules, cooldowns and the outbox intact (AC1–AC3 and changed-file check). Scope is the Bulk order receipt. Food critic boost copy and customer refusal, expiry and focus behaviour retain their existing tests (AC5). Score validation stays at the existing ASVS 2.2.1 boundary in `claimCustomerGame`, covered by `src/core/customers/big-rewards.test.ts`.
- `SCHEMA_VERSION` stays 4. Receipt rendering changes only transient app state and neither the save payload nor the supported saved values change. Verify by changed-file check. The golden balance report stays unchanged under OD1. The fresh-report comparison in `tests/make/ci-files.test.ts` checks this. Stop and report if it moves.
- Welcome-back formats the recorded `bonus`. Before-you-go announces a future boost and the later summary formats recorded `boostCashEarned`. Neither has the customer repricing bug. They are outside OD4, with their existing coverage in `src/app/offline-offers-controller.test.ts`.

</frozen-after-approval>

## Code Map

- `src/app/customer-controller.ts` has `taken`, `onTake`, `claim`, `served` and `bigServed`. Its store subscriber sees the new snapshot synchronously and checks `customersServed` so expiry never looks paid. Retain the synchronous success path to avoid replacing a paid claim with a departure message or closing the host prematurely.
- `src/runtime/runtime.ts:110` (`dispatch`) catches up and finishes pending time, calls `onCheckpoint` listeners with `beforeAction`, applies the action, then forces publication. Read the checkpoint's live state via `getSaveInput().state`. The pre-dispatch `getSnapshot().state` can lag. The post-action subscriber reads the new `getSnapshot().state`. `src/core/state/types.ts:157` declares `cashEarned` as `Big`.
- `src/core/customers/customers.ts:137` (`pay`) credits Cash from pre-action income for both routes. `src/core/state/apply.ts` (`serveCustomer`, `claimCustomerGame`) checks wins and applies achievements on the result. `src/data/achievements.ts` defines Regular Custom at 25 and the Cash earned family starts at £1m.
- `src/app/main.ts:279` (`cashFor`) currently multiplies the post-action rate. The shell already passes the runtime as the controller's store and owns `formatSpoken`. `src/ui/Customer.tsx:41` renders the receipt through `LiveRegion` as visible `role="status"` text. `src/app/offline-offers-controller.ts` (`claim`, `summaryLines`) uses the recorded offline amounts.

## Tasks & Acceptance

1. [x] `src/app/customer-controller.test.ts` — add the real-core, memory-runtime test `reports the grant when the 25th free serve lifts income` first. Observe the receipt mismatch on the old code. Add `reports the grant when a claim crosses £1m lifetime Cash` and `reports only the grant without a milestone`, parameterised over free and claim for the control. Advance the memory clock without a frame in the control and prove that passive Cash precedes the action. Use the real checkpoint as the test oracle and seed any prior unlocks before the action. **AC1–AC3**.
2. [x] `tests/e2e/play.spec.ts` — replace the post-serve oracle in `expectBulkFigure` with an independent pre-action grant expectation. Keep the existing no-milestone and customer-family fixtures and assert the full visible status text in both. Isolate the click from a rate boundary, retain the family test's income-rise check, and see the corrected family assertion fail before the fix. **AC4**.
3. [x] `src/app/customer-controller.ts`, `src/app/main.ts` and the controller test fixture — update the shared dependency contract together. Match the pending reward action at `beforeAction`, capture its live `cashEarned` and served count, and pass the resulting `Big` delta from the published success state to the receipt formatter. Clean up the transient record in `finally` and dispose the checkpoint subscription with the store subscription. Replace `cashFor(seconds)` with direct amount formatting in the shell. Adapt the existing test doubles and extend the disposal check to the new subscription. Run the tests in tasks 1–2 and the existing customer cases. **AC1–AC5**.
4. [x] `_bmad-output/planning-artifacts/game-architecture.md` — update Story 10.2 under §7.3 to describe the Cash delta for both routes. Verify the prose against the implementation and AC1–AC4.
5. [x] `_bmad-output/implementation-artifacts/deferred-work.md` — add a `resolved:` line naming this fix's PR to "A Bulk order's announced Cash is the income per second after the serve…". Verify the entry against AC1–AC2 and the PR number. **AC1–AC2**.

**Acceptance criteria**

- **AC1.** Given a Bulk order and 24 customers already served, when the player takes the free reward and unlocks Regular Custom, then the receipt states the formatted transaction delta while income rises. Test task 1's 25th-serve case.
- **AC2.** Given an open Bulk order game whose claim takes lifetime Cash from below £1m to the first Cash earned family tier, when the host claims a valid score, then the receipt states the formatted transaction delta with the existing band, score and duration. The tier lifts income and the claim starts the existing cooldown. Test task 1's £1m claim case, asserting both the precise receipt and the core results.
- **AC3.** Given each reward route with no milestone and passive Cash due at dispatch, when the player takes or claims the reward, then the receipt contains only that grant. The existing grant and income match the no-milestone expectation and only the claim starts the cooldown. Test task 1's two control rows. Compute the receipt oracle with `Big` from the checkpoint and published state, and check the configured pre-action grant independently at ordinary fixture magnitudes.
- **AC4.** Given the browser's Customer region, when a free Bulk order pays, then its visible polite status carries exactly the formatted amount and existing duration. Test the existing no-milestone and corrected family-unlock cases in task 2. The existing `a finished Sausage Catch claims the bigger reward, announced politely, and starts the cooldown` in `tests/e2e/customers.spec.ts` covers the game-to-status and focus wiring alongside AC2's exact claim text.
- **AC5.** Given an expired or refused reward, when dispatch finishes, then the existing expiry or refusal message is shown. Given a replaced controller, when the runtime next notifies, then the old controller has stopped listening. Use the existing expiry, rejected-claim and Food critic focus tests and extend `removes its store subscription, so a replaced controller no longer redraws` for disposal.

## Implementation Notes

- In Packet 1, temporarily reading `getSnapshot().state` at the checkpoint caused both AC3 receipts to include £3.03 of passive Cash and fail. Restoring `getSaveInput().state` made both pass.

## Spec Change Log

- 2027-01-01, independent findings 1 and 2. The receipt still measures the successful dispatch with `Big` subtraction. Plain subtraction can introduce display noise and lose pence when a small grant is added to a large lifetime total. Stabilise the delta to ten significant digits before the existing truncating formatter. When the lifetime total is over five orders of magnitude above the delta and spendable Cash is smaller, use the delta from that other field credited by the same action. When both totals have already lost the same digits, the shell can only show the precision retained by the core state. The literal £100,000 and £1 trillion cases in `customer-controller.test.ts` exercise both corrections.
- 2027-01-01, owner to confirm. If the served count rises and the matching checkpoint is absent, use the snapshot at the start of `take`. A paid customer otherwise appears to have left unpaid. This defensive fallback can include passive Cash due in that dispatch. `announces a paid serve even when no checkpoint fires` and `ignores a checkpoint for a different action instance mid-take` pin the fallback and checkpoint identity guard.

## Review Triage Log

Build review: not run. Owner instruction (2026-12-31): no review during the story; the independent bmad-code-review pass is the story's review.

Independent review (2027-01-01, PR #162 at `4c6f218`): Blind Hunter, Edge Case Hunter, Verification Gap and Acceptance Auditor ran as four separate Sonnet high subagents. The Acceptance Auditor judged AC1–AC3 pass and AC4–AC5 pass with findings. The Auditor did not run tests.

| Finding | Disposition |
| --- | --- |
| 1. Lifetime Cash subtraction loses display precision. | Patched in `da55933`, tested in `27c688b` and logged before implementation in `5c8ff57`. At £1 trillion with a small balance the same credit is recovered from the spendable Cash delta. Exact figures when both counters lose digits remain an owner decision in `4a5026e`. |
| 2. Checkpoint action identity lacked coverage and missing checkpoints could turn a paid serve into a departure. | Patched in `da55933`, tested in `27c688b` and logged in `5c8ff57`. The starting snapshot fallback is owner-to-confirm. The different-action test kills the identity guard mutant. |
| 3. The milestone oracle shared the production subtraction and did not combine a milestone with passive accrual. | Patched by `27c688b`. Both receipts use literal expectations. The added 25th-serve row accrues a passive second and kills a mutant reading the published rather than the settled checkpoint state. |
| 4. The reason for the pending serve record and served-count gate was missing. | Patched with decision comments in `da55933`. |
| 5. The browser fixture comment restated the seed. | Deleted in `da55933`. |
| 6. Selecting a non-default number format has no receipt regression test. | Deferred to `owner: unassigned` in `4a5026e`. |
| 7. The independent review was missing from the triage log and the spec still had an open status. | Recorded by `docs: record the independent customer receipt review`. Status is set by the separate `docs: mark the customer receipt fix done` commit. |
| 8. The deferred resolution was missing a date, approach and named tests. | Added all three in `4a5026e`. |
| 9. Dismissed candidates. | No change to `4c6f218`. The nine-place rounding preserves the family regression and the clock is paused between the probe and serve. Re-entrant replacement of `taken` has no current path. The original Story 10.2 spec is historical and architecture §7.3 reflects the current implementation. No UK spelling in code or vacuous criterion was found. The shared claim browser case can exercise either customer type, and the controller's £1m case checks the exact Bulk order receipt. |

TASK 2 demonstrated the family assertion red by temporarily restoring the old pricing after the controller fix (`c2ef936`), before the browser test commit `4441dbd`. The old price showed £156 instead of £154.50. The independent Verification Gap mutant reproduced it. CI run 53070238050 passed all five checks on `4c6f218`, including integration's portrait-phone project.

## Design Notes

**Owner-to-confirm.** Keep the existing wording, including “worth … seconds of your income”, and the shared visible and spoken format. Only the Cash figure's source changes. The open zero-income offer and waiting decision remains with its existing owner. The unassigned offer-to-payment glue check concerns the maximum advertised reward, outside this fix. Leave the resolved customer announcements and boost revision as historical work, and the Open Late interval/payback entry with its existing balance owner. The offline spoken-format and manual screen-reader entries remain with their current owners.

**Failure paths.** Checkpoint and store listener exceptions follow the existing report-and-continue contract in `checkpoint.test.ts` and `runtime.test.ts`. A mid-step error or bad clock prevents publication and uses the existing runtime failure path, checked by `runtime.test.ts` (failed-pass publication and bad clock). Before start, stop and restart remain runtime lifecycle cases, exercised by the stopped-dispatch and restart tests in that file. Bad score input stays covered by the core tests above. Pending work clears before measurement, covered by the pending-dispatch test in `runtime.test.ts` and the settled checkpoint and passive-gap checks. A zero clock advance still allows a valid reward, exercised by the 25th-serve case.

## Verification

- Run the focused Vitest and Playwright cases red before the fix and green afterwards. Record any existing test setup or expectation changes, with before and after values and the reason, in the PR.
- Run `scripts/toolchain-check.sh` and `make lint unit` before pushing. FINISH runs `npm run test:e2e` and `make integration` and confirms the golden report. Check the WCAG 4.1.3 status and document the manual accessibility checklist in the PR.
