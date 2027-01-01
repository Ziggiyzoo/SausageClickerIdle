# Fix pipeline speed changes: trial record

This is a record of a trial, not a rule. The owner approved speed changes S1 to S5 on 2027-01-01
for the fixes to the 2026-12-31 issue reports (#152, #143 and #144 part 1) and the owner's follow-up
fix in #169, and asked for them to be written down so they can be reviewed for adoption in later epics. S6 is deferred until the next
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
| RESOLVE-FIX-CLOSE | 34 min | the fixes, then two more CI waits |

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

Stage times are wall clock, from the orchestrator's progress file and the launch times in its
transcript. "Start to ready" runs from the PLAN launch to the PR being marked ready with CI green.

Before the trial (GPT unless marked):

| Fix | PR | PLAN | TASK | FINISH | REVIEW | RESOLVE-FIX-CLOSE | Start to ready |
|---|---|---|---|---|---|---|---|
| #142 | #156 | 22 min | 16 + 5 min | 30 min | 5 + 7 min (two reviews) | 26 + 43 + 34 min (three rounds) | 3 h 19 min |
| #147 | #161 | 2 min (Sonnet) | 5 min (Sonnet) + 6 min | 39 min | 6 min | 35 min | 2 h 14 min, 39 min of it waiting for usage resets |
| #148 | #162 | 16 min | 8 + 11 min | 28 min | 5 min | 54 min | 2 h 04 min |
| #150 | #163 | 29 min | 8 + 11 + 11 min (the last Sonnet) | 38 min (Sonnet) | 4 min | 34 min (Sonnet) | 2 h 22 min |

#142 is left out of the averages below. Its spec was amended halfway through, it needed a second fix
round and a second review, and GPT's limit stopped one of its runs.

During the trial:

| Fix | PR | Ran on | PLAN | TASK | FINISH | REVIEW | RESOLVE-FIX-CLOSE | CI fix attempts | Start to ready |
|---|---|---|---|---|---|---|---|---|---|
| #152 | #164 | Sonnet stand-ins | 4 min | 6 + 20 min | 8 min | 5 min | 37 min | 0 | 1 h 30 min |
| #143 (balance) | #165 | Sonnet stand-ins | 4 min | 10 + 15 min | 8 min | 5 min | 61 min | 1 | 1 h 51 min |
| #144 part 1 | #166 | Sonnet, then GPT | 2.4 min | 38 min (one packet, restarted after GPT's limit) | 10 min | 3.5 min | 29 min | 0 | 1 h 35 min |
| OD10 welcome-back lines | #169 | GPT | 8 min | 7 + 12 min | 8 min | 6 min | 34 min | 1 | 1 h 21 min |

What the trial showed:
- **Time per fix fell by 20 to 30%.** The average was 2 h 13 min before (#147, #148, #150) and
  1 h 34 min in the trial (#152, #143, #144 part 1, #169), about 30% less. Without the 39 min #147
  spent waiting for usage resets, the baseline is 2 h 00 min and the saving about 20%.
- **The saving is all in PLAN and FINISH.** They took 16 to 39 min each before and 2 to 10 min
  each in the trial (S1, S2, S4). TASK and REVIEW times did not change. RESOLVE-FIX-CLOSE did not
  get shorter (26 to 54 min before, 27 to 61 min in the trial), because it now holds the CI waits
  that S2 moved out of FINISH.
- **Throughput roughly tripled while fixes ran side by side.** #147, #148 and #150 ran one after
  another and took 6 h 41 min (22:34 to 05:15), about 2 h 14 min a fix. #152, #143 and #144 part 1
  ran side by side and took 2 h 18 min (04:58 to 07:16), about 46 min a fix. That figure depends on
  Sonnet standing in for GPT, which had run out. GPT can carry only about two fixes in each 5-hour
  window (see Costs).
- **Quality held.** Each review ran four reviewers and found 12 to 20 findings (8 to 17 before the
  trial), none a blocker. Mutation checks were unchanged. Both CI failures in the trial were caught
  and fixed in RESOLVE-FIX-CLOSE, as S2 intends: a Windows-only test-order dependence in #165, and
  the flaky held-Enter e2e test in #169.
- **Once PRs were ready, the pipeline stopped being the bottleneck.** The trial PRs waited 4 to 6
  hours for review and merge. Every fix edits `deferred-work.md`, and some also edit
  `decision-log.md`, so each merge left the next PR in conflict. There were five "merge main into
  the branch" rounds (#164, #167, #165, #166, #169). Each cost 5 to 10 min of orchestrator work, a
  local `make lint unit` (about 3 min, plus `npm ci` when the lockfile had changed) and a full CI
  run of 12 to 16 min before the owner could merge.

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

## Costs

The token counts come from three sources and cannot be compared one to one:
- GPT: "tokens used", as Codex reports it at the end of each run.
- Sonnet and Opus: summed from the session transcripts.
  - "Output" is tokens written.
  - "Processed" adds every input token, including cached context read again on each turn, which is
    most of it.
  - The counts the Agent tool shows when an agent finishes (for example "59,570 tokens" in the
    progress file) are much smaller than either and do not measure cost.

| Fix | GPT tokens (Codex) | Sonnet output | Sonnet processed | What Sonnet did |
|---|---|---|---|---|
| #142 | 716,524 | 184,888 | 27.5 M | two reviews, CLOSE stand-in |
| #147 | 429,773 | 122,971 | 9.2 M | PLAN and TASK 1 stand-ins, review |
| #148 | 652,419 | 65,671 | 3.8 M | review only |
| #150 | 262,880 | 140,565 | 23.8 M | TASK 3, FINISH and RESOLVE stand-ins, review |
| #152 | none | 228,760 | 30.4 M | every stage |
| #143 | none | 200,537 | 25.8 M | every stage |
| #144 part 1 | 368,895 (61,355 of it in the run GPT's limit stopped) | 111,873 | 10.0 M | PLAN and TASK 1 stand-ins, review |
| #169 | 660,241 | 101,646 | 6.4 M | review only |

The issue triage took two Sonnet agents (28,742 output, 2.6 M processed). Totals for the whole
piece of work, 2026-12-31 19:07 to 2027-01-01 13:45:

| Model | Role | Output | Processed |
|---|---|---|---|
| GPT | PLAN, TASK, FINISH, RESOLVE-FIX-CLOSE | 3,095,525 in total (Codex count) | |
| Sonnet | REVIEW, triage, stand-ins | 1,185,649 | 139.5 M |
| Opus | orchestrator | 455,643 | 67.4 M |

What this means:
- **A fix that runs on Sonnet throughout costs five to seven times as much Claude allowance as one
  that needs Sonnet only for review.** A review-only fix took 4 to 6 M processed Sonnet tokens; a
  fix with Sonnet in every role took 25 to 30 M. About two thirds of all the Sonnet tokens (92 M of
  139.5 M) went on stand-ins.
- **GPT's 5-hour window holds about two fixes.** One fix on GPT takes about 650,000 Codex tokens,
  and the window ran out after about 1.35 M (23:00 to 03:41). More than two fixes in a 5-hour
  window means Sonnet stand-ins.
- **Running in parallel did not make orchestration cheaper; it only spent it faster.** The
  orchestrator cost about the same per fix with or without parallel work: 6.5 to 7.5 M processed
  tokens.

## Usage allowances during the work

Selected readings, taken before launches (percent used):

| Time (UTC) | Claude 5 h | Claude week | GPT 5 h | GPT week | What was happening |
|---|---|---|---|---|---|
| 12-31 21:47 | 23 | 60 | 100 | | GPT's limit hit during #142 FIX-2 (reset 23:00) |
| 01-01 00:07 | 4 | 64 | | | #147 back on GPT |
| 03:41 | | | 96 | | below 5% left: Sonnet stands in until the 05:48 reset |
| 06:04 | | 73 | | | three Sonnet stand-ins running in parallel |
| 06:47 | 60 | 74 | 14 | 18 | GPT back after a confirmed reset |
| 07:58 | 63 | 75 | 23 | 19 | trial PRs all ready |
| 12:23 | 14 | 77 | 42 | 28 | #169 running on GPT |
| 13:15 | 16 | 77 | | | |

What the readings showed:
- **GPT's 5-hour window ran out twice.** At 21:49 the limit stopped a run partway through a stage.
  Its commits were already pushed, but the PR description step was left undone. At 03:41 it was
  caught at a stage boundary, and Sonnet took over.
- **One run was lost to launching GPT on an expected reset time.** GPT was started at 05:47 with 4%
  left, on a reset that had not happened, and stopped after about 4 min and 61,355 tokens. After the
  test-prompt rule (rule 2), every switch back to GPT held.
- **Claude's 5-hour window never came near the 95% pause.** The highest reading was 63%.
- **Stand-ins are what use up Claude's week.** It went from 64% to 73% used between 00:07 and 06:04,
  while Sonnet did GPT's work on four fixes. Over the next seven hours, with GPT back and three of
  those hours idle, it moved only 73% to 77%. At 77% it is 3 points short of the 80% line where new
  stand-ins stop.
- **Limits cost about 43 minutes of waiting in all.** #147 sat idle for 39 min waiting for both
  resets, and the early launch cost about 4 min. The stand-ins removed every other wait, at a cost
  in Claude allowance.
- **Codex runs failed in git worktrees.** A Codex run started in a worktree failed at once:
  `--output-last-message` is resolved from the repository root, and a worktree's `.git` is a file.
  An absolute path fixes it.

## Context compactions

The orchestrator's conversation (Opus, 200,000-token window) compacted automatically 8 times
between 2026-12-31 19:07 and 2027-01-01 13:45, each at about 167,000 to 169,000 tokens:

| Period | Compactions | Rate |
|---|---|---|
| Triage and the fixes before the trial (19:07 to 04:58) | 4 (20:35, 21:59, 01:58, 04:57) | one per 2 h 28 min |
| Parallel trial (04:58 to 07:58) | 2 (05:45, 06:53) | one per 1 h 30 min |
| #169 and the merge rounds (11:20 to 13:45) | 2 (11:33, 13:02) | one per 1 h 12 min |

Three subagents compacted once each, all in long Sonnet stand-in stages: #142 CLOSE (34 min),
#152 RESOLVE (37 min) and #143 RESOLVE (61 min).

- **Each compaction loses detail.** It replaces the conversation with a summary; after one, a
  timestamp was guessed and had to be corrected.
- **The state on disk kept the work on track:** the progress file, the reports and prompts for each
  fix, and the PRs themselves.
- **Parallel work and merge rounds compacted about twice as often.** Every agent's notifications,
  CI results and merges pass through one context.

## Decisions (owner, 2027-01-01)

The owner reviewed this record and the proposals below on 2027-01-01. What was adopted is now in
`epic-orchestrator-prompt.md`, whose "What changed on 2027-01-01" table lists each change. Epic 11
is the test run; the thresholds are reviewed after it.

| Item | Decision | Where |
|---|---|---|
| S1, S2 | Adopted for stories and fixes. | Pipeline A1 and A3; RESOLVE reads CI on the FINISH head first (C1). |
| S3 | Not adopted. TASK times did not change in the trial, and larger packets make larger runs. Replaced by S3b. | A, "Task packets" |
| S3b | Adopted, to be measured in Epic 11: smaller run briefs instead of larger packets. See "S3b: smaller run briefs" below. | "Role files", the GPT run rules, A1, A3, C1, P6 |
| S4 | Adopted. Balance-affecting work still runs the harness, `sim:nightly` and `make integration` locally. | "Story checks" |
| S5 | Not adopted for development: one story and one run at a time. GPT's allowance carried about two fixes per 5-hour window either way, and parallel work doubled compactions and caused merge rounds on `deferred-work.md`. Confirmed later that day: it stays off, and the owner expects to keep it off. | Pipeline, "No parallel development" |
| S5, read-only work | Allowed: issue triage, investigations, and design and balance reviews may run at the same time as each other and as a fix, at most 3 Claude agents at once, heavy commands under the flock. This is not S5: none of it builds code. | `.claude/skills/issue-resolution/SKILL.md` |
| S5, issue fixes | Off, like development: one fix at a time, one run at a time. (The first version of this table allowed two at once at the owner's request; the owner withdrew that later that day.) | `.claude/skills/issue-resolution/SKILL.md` |
| S6 | Still deferred; a workflow change only the owner can make. | below |
| Usage rules | Replaced by five rules with launch thresholds: GPT needs 15% of its 5-hour window left for PLAN, FINISH, RESOLVE, CLOSE or a combined C run, 7% for TASK or FIX, and 5% of its week. No new Claude agent with less than 15% of the 5-hour window left; wind down at 5% left of it or at 95% of the week used. No new stand-ins from 80% of Claude's week. A wait for a reset is one CronCreate wake-up, not a poll. | "Usage allowances" |
| Questions during a run | Every agent takes the recommended answer and builds it in the same PR; merging accepts it. Exceptions: workflow changes, anything that weakens a check, and design, architecture or upcoming-epic changes, which become proposals for an owner session. | "Decisions taken as recommended" |
| Run log | One row per run: time, tokens per model, usage before and after, outcome. | "Run log" |

## S3b: smaller run briefs

The owner chose S3b over S3 on 2027-01-01, to be measured in Epic 11. It changes what each GPT run
reads, not how the work is split. Where the trial's GPT tokens went, from the Codex session files
("tokens used" is new input plus output):
- Every run read the rules files in full, some twice: AGENTS.md, which Codex had already put in its
  context; CLAUDE.md; Claude's sandbox policy, `/etc/claude-code/CLAUDE.md`; `src/AGENTS.md`; and
  all 21,825 bytes of common.md. Of those, 11,837 bytes were owner decisions about every fix in the
  batch. Each run made 2 to 6 such reads.
- PLAN and FINISH listed the whole bmad-build render and read most of it, including review prompts
  they do not use. bmad-build's persistent facts load all of `docs/standards/testing.md`, and
  32,534 of its 39,501 bytes describe what the Phase 1 integration gate asserts.
- One FINISH (#147) searched the web for the OWASP ASVS text.
- FINISH reads the story's whole diff. When the golden report moves, that diff grows about
  eightfold: from 54,000 characters to 410,000 in fix 4b6ec41.

Reading instructions took a quarter to a third of each fix's GPT tokens: in #169 about 133,000 for
the rules files and 85,000 for the render, of 660,241; in #148 about 76,000 and 80,000, of 652,419.

What changed, in `epic-orchestrator-prompt.md`:
- common.md holds only what every run needs, and a decision about one story goes in its run
  prompts. One role file per run kind holds the rest: `role-plan.md`, `role-task.md` (TASK and
  FIX), `role-finish.md` and `role-resolve.md` (RESOLVE and CLOSE).
- GPT runs do not re-read AGENTS.md, CLAUDE.md or the sandbox policy (CLOSE still re-reads
  AGENTS.md before marking ready). They read common.md and their role file once, and `src/AGENTS.md`
  only before changing `src/`. They do not search the web unless asked.
- PLAN and FINISH read the render by section and never list it. The integration-gate section of
  `testing.md` is read only by a story that touches the harness, its targets, the golden report or
  `make integration`.
- FINISH reads the diff without the golden report and lockfiles, and checks those by
  `git diff --stat` and the harness numbers.

Baseline for the Epic 11 comparison, GPT "tokens used" per run in the trial. The reading columns
are approximate, and a read that combined rules files with other files counts as rules.

| Run | Tokens used | Reading rules files | Reading the render |
|---|---|---|---|
| PLAN | 115,000 to 155,000 | 15,000 to 18,000 | 28,000 to 59,000 |
| TASK | 43,000 to 130,000 | 10,000 to 30,000 | none |
| FINISH | 100,000 to 204,000 | 9,000 to 32,000 | 25,000 to 28,000 |
| RESOLVE or combined C | 158,000 to 206,000 | 23,000 to 42,000 | none |
| Whole fix | about 650,000 | | |

Expected: 15 to 25% fewer GPT tokens per story, more when the golden report moves, so about 2.5
stories per 5-hour GPT window instead of 2. Epic 11's stories are not these fixes, so compare per
run kind and the count of rules-file reads, not totals. The post-epic report (P6) gives both.

## Proposed for the next epic

What the trial proposed, kept as written. The owner's decisions above replace it where they differ,
notably on S3 and S5.

- **Adopt S1 to S4 in `epic-orchestrator-prompt.md`, for stories as well as fixes.** They cut 20 to
  30% from each fix, with no loss of quality seen.
- **Adopt S5 for at most two stories at once, and only when they touch disjoint code.**
  - Epic stories often build on each other, so most stay sequential.
  - Two is what GPT's 5-hour window carries.
  - A third needs Sonnet stand-ins, which cost five to seven times a review in Claude allowance, and
    it doubles how often the orchestrator's context compacts.
- **Replace the "stop on a usage limit" paragraph with the four usage rules above**, and check both
  allowances before every launch.
- **Plan for merge rounds.** If N open PRs all edit `deferred-work.md`, merging them takes N - 1
  extra CI runs of 12 to 16 min. Either the owner merges them in the listed order in one sitting,
  with the orchestrator updating each in turn, or parallel PRs stay at two.
- **Give Codex runs in git worktrees an absolute `--output-last-message` path.**

## Deferred until the next epic

- **S6 (deferred until the next epic):** speed up CI's `test-windows` job, the long pole at 10 to
  14 min. Options:
  - run only `make lint unit` on Windows;
  - cache the Playwright browser download.

  Both Windows-only failures so far (#142 and #165) were in unit tests, so Windows unit coverage
  matters more than Windows integration. Every one of the five merge rounds waited on this job.
  Only the owner can change `.github/workflows/`.
