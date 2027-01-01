# Fix pipeline speed changes: trial record

This is a record of a trial, not a rule. The owner approved speed changes S1 to S5 on 2027-01-01
for the fixes to the 2026-12-31 issue reports (#152, #143 and #144 part 1), and asked for them to
be written down so they can be reviewed for adoption in later epics. S6 is deferred until the next
epic. The pipeline itself is the one in `epic-orchestrator-prompt.md` (PLAN, TASK packets, FINISH,
one REVIEW with four reviewers, RESOLVE-FIX-CLOSE); the trial changed only how long each stage
waits and how much it runs locally.

The owner's words, in conversation: "I would like you to implement 1 through 5. ... We can look at
option 6 later, so do note it down as well, but label it as deferred until the next epic." The
owner then clarified that fixes that do not overlap may run in parallel.

## Baseline: why a small fix took about 2 hours

Measured on #150 (PR #163, a small UI fix), before the trial:

| Stage | Time | Where the time went |
|---|---|---|
| PLAN | 29 min | about 10 min of it waiting for CI on a commit that only added the spec |
| TASK 1 to 3 | 8, 11 and 11 min | a full `make lint unit` (4 to 5 min) before each push |
| FINISH | 38 min | full unit tests twice, the full e2e suite, `make integration` twice (`main` moved, so it merged and re-ran), then a CI wait |
| REVIEW (four reviewers) | 4 min | |
| RESOLVE-FIX-CLOSE | about 30 min | the fixes, then two more CI waits |

Per fix, that was:
- 30 to 40 min waiting for CI: three rounds, with `test-windows` the slowest job at 10 to 14 min;
- 30 to 40 min of repeated local full-suite runs;
- 3 to 5 min of cold start for each of the seven stages.

The quality steps (review, mutation checks) were not the bottleneck.

## Changes tried

| ID | Change | Quality guard kept |
|---|---|---|
| S1 | PLAN pushes the spec and does not wait for CI. | CI still has to pass on later commits and on the status commit. |
| S2 | FINISH pushes and does not wait for CI. REVIEW starts at once, while CI runs. RESOLVE-FIX-CLOSE first reads the CI result on the FINISH head and fixes any failure. | The PR is marked ready only with CI green on the status commit. At most 3 CI fix attempts. |
| S3 | Fewer, larger TASK packets for small fixes: one or two instead of three. | Tests first, with red shown before each fix. Mutation checks unchanged. |
| S4 | FINISH and CLOSE run the toolchain check, `make lint unit` and the Playwright files that cover the change. The full e2e suite and `make integration` are left to CI. | The AGENTS.md before-push rule (toolchain check, `make lint unit`) is unchanged, and CI runs everything. A balance-affecting fix (#143) still runs the harness, `sim:nightly` and `make integration` locally. |
| S5 | Fixes whose code does not overlap run at the same time, each in its own git worktree beside the main checkout. Fixes that overlap stay sequential; a fix that must follow another is stacked on its branch and merges it, never rebases. | Heavy local commands take one machine-wide lock (`flock /tmp/sausage-heavy.lock`): the VM has 3 GB of RAM and Playwright needs port 4173 (`--strictPort`). Each worktree has its own mutation lock. |

S5 overrides the CLAUDE.md line "Work serially" for these fixes only, at the owner's request. The
orchestrator's working brief (kept outside the repository) carried the rules into every prompt.

### Overlap decisions

- #152 (offline settlement, the welcome-back channel, the return UI) shares no code with #143 or
  #150, so it ran in parallel with both.
- #143 (Night Shift pricing, the Upgrades tab) and #144 part 1 (Buy button states) both touch
  `UpgradesTab.tsx`. #144 part 1 was stacked on #143's branch: its PR targets `main` and must merge
  after #165.
- The triage docs PR (#167) edits `deferred-work.md`, which every fix also edits, so it runs last.

Shared documents (`deferred-work.md`, `decision-log.md`, `game-architecture.md`) still conflicted
in text. Those conflicts were resolved by merging `origin/main`, keeping both sides.

## Results

Stage times are wall clock, from the orchestrator's progress file.

| Fix | PR | PLAN | TASK | FINISH | REVIEW | RESOLVE-FIX-CLOSE | CI fix attempts | Start to ready |
|---|---|---|---|---|---|---|---|---|
| #150 (baseline) | #163 | 29 min | 8 + 11 + 11 min | 38 min | 4 min | about 30 min | | about 2 h 10 min |
| #152 | #164 | 4 min | 6 + 20 min | 8 min | 5 min | 37 min | 0 | about 1 h 30 min |
| #143 (balance) | #165 | 4 min | 10 + 15 min | 8 min | 5 min | 61 min | 1 | about 1 h 45 min |
| #144 part 1 | #166 | 2.4 min | 38 min (one packet, restarted) | 10 min | 3.5 min | 29 min | 0 | about 1 h 35 min, including the wait for #143 |

What the trial showed:
- PLAN and FINISH fell from 29 and 38 min to 2 to 10 min each. S1, S2 and S4 account for almost
  all of it.
- S5 doubled throughput: #152 and #143 ran at the same time and were both ready within 1 h 45 min,
  against about 2 h for the single baseline fix. With the lock in place, no agent reported a port
  clash or an out-of-memory failure.
- RESOLVE-FIX-CLOSE is now the long stage (29 to 61 min). It holds the CI waits that S2 moved out
  of FINISH, plus any CI fix. `test-windows` is still the long pole of each wait, which is why S6
  matters.
- One failure surfaced late because of S2: #165's `test-windows` job failed on a test-order
  dependence in `tab-panels.test.ts`, found only in RESOLVE. It cost one fix attempt and one more
  CI run. S4 would not have caught it locally either, because the Linux run passed.
- The review found no blocker in any of the three fixes. Mutation checks were unchanged.

## Usage-limit rules the owner set during the trial

These are about account allowances, not speed, but they change how the orchestrator schedules work,
so they belong with this record. `epic-orchestrator-prompt.md` currently says to stop with "Usage
limit reached" on any usage limit.

1. If GPT has less than 5% of either allowance left, Sonnet (high effort) stands in for GPT roles.
2. Never launch GPT on an expected reset time. Before switching back, send GPT a one-line test
   prompt and read the fresh limits; switch only if both windows show 5% or more left, and only
   at a stage boundary. (One run was launched on an expected reset that had not happened yet. It
   stopped at GPT's limit after about 4 min, and a stand-in continued from its commits. No work was
   lost, but it could have been.)
3. At 5% left of any Claude allowance (5-hour or weekly), every running agent commits and pushes,
   and nothing new starts. Work resumes only after the reset is confirmed: the usage snapshot was
   taken after the old reset time and shows more than 5% left.
4. Once Claude's weekly allowance is at 20% left or less, no new Sonnet stand-in starts for a GPT
   role. GPT-role work waits for a confirmed GPT reset. REVIEW agents are Sonnet by design and are
   not stand-ins.

## Proposed for the next epic

- Adopt S1 to S4 in `epic-orchestrator-prompt.md` for stories as well as fixes.
- Adopt S5 for stories only when the epic's stories touch disjoint code. Epic stories often build
  on each other, so most stay sequential.
- Replace the "stop on a usage limit" paragraph with the four usage rules above.

## Deferred until the next epic

- **S6 (deferred until the next epic):** speed up CI's `test-windows` job, the long pole at 10 to
  14 min. Options:
  - run only `make lint unit` on Windows;
  - cache the Playwright browser download.

  Both Windows-only failures so far (#142 and #165) were in unit tests, so Windows unit coverage
  matters more than Windows integration. Only the owner can change `.github/workflows/`.
