# Epic orchestrator prompt

Paste this into a fresh Claude Code session started with `ssh agent SausageClickerIdle`, after
"Checkout and pull main, then do the following". Replace `X` with the epic number, or leave it: the
orchestrator then takes the next epic still in backlog in `sprint-status.yaml` and asks you to confirm.

Revised after Epic 6 (2026-12-22) and after the token audit of the Epic 10 week (2026-12-28). The
changes are listed at the end.

Before the first run with this version, set the compaction window once (agents cannot edit
`.claude/settings.json`): add `"env": { "CLAUDE_CODE_AUTO_COMPACT_WINDOW": "200000" }` to it. Subagents
inherit the window, so long build and fix agents compact at 200k tokens instead of growing past 300k.

```text
Orchestrate Epic X end to end with fresh-context subagents, one story at a time, then run the
post-epic phase once I have merged the PRs. I am handing control to the agents: be as autonomous
as possible and only stop for the conditions under "When to stop". You have my explicit permission
to spawn subagents.

## Before you start
1. `git checkout main && git pull`.
2. If X is not a number, take the first epic still in backlog in
   `_bmad-output/implementation-artifacts/sprint-status.yaml`, and include that choice in the
   up-front owner decisions (step 8).
3. Read AGENTS.md, CLAUDE.md, `_bmad-output/planning-artifacts/epics.md` (Epic X) and
   `sprint-status.yaml`. List the Epic X stories in order, with dependencies. Skip stories already
   `done` or merged.
4. Check `gh pr list --state all --limit 30` so you know which PRs are open, merged or stacked.
5. Do not run the retrospective or any other post-epic step until the post-epic phase.
6. For each story, decide which story checks apply (see "Story checks") and name them in its build
   and fix prompts.
7. Progress files (local only): add `.orchestrator/` to `.git/info/exclude`, then create or read:
   - `.orchestrator/epic-X.md`: each story's stage, branch, PR, base, open queries and owner
     answers; the post-epic step reached; restarts per agent; incidents; and the number of
     top-level entries in `deferred-work.md` when the epic started (`grep -c '^- '`).
   - `.orchestrator/common.md`: the shared brief every subagent reads first: repo and owner,
     agent settings, owner decisions for this epic, story checks with exact commands, change rules
     and sandbox quirks. Every subagent prompt tells the agent to read it and says it is binding.
   - `.orchestrator/reports/`: one file per handover, written by you:
     `<story>-build.md` (the build agent's owner-to-confirm items and assumptions, verbatim) and
     `<story>-review.md` (the review findings and questions, verbatim, plus any ORCHESTRATOR
     GUIDANCE you add at the end). The fix agent's prompt points at these files rather than
     pasting them.
   Update `epic-X.md` after every agent finishes. If it already exists, this is a restart: resume
   from the first story not yet at PR-ready, or from the recorded post-epic step.
8. Owner decisions up front: scan the Epic X stories and the planning documents they cite. Ask
   them all in one message, each with a recommended answer, and wait before story 1. Look for:
   - decisions only I can make (placeholder values, retune limits, readings the documents leave
     open);
   - acceptance criteria that depend on a later story or epic (a harness profile built later, a
     save that does not exist yet), with a recommended split;
   - anything needing a CI or workflow change (a scheduled job, a new check), with a recommendation
     to propose it in the PR rather than stop.
   Before proposing a placeholder value, search the GDD, seed and architecture for one; if they
   already set it, recommend that value and cite it. Record the answers in both progress files and
   pass the relevant ones to each agent.
9. Check the compaction window: `echo "${CLAUDE_CODE_AUTO_COMPACT_WINDOW:-unset}"`. If it is not
   `200000`, say so in the first status and carry on; agents then compact at the model's default.

## Agent settings (put this in every subagent prompt, or in common.md)
- Every agent is created on Sonnet: Agent tool `subagent_type: "general-purpose"`,
  `model: "sonnet"`.
- Effort, passed as the Agent tool's `effort` parameter on every launch (an agent launched without
  it inherits its parent's level):
  - `high` for the BUILD agent and the RETRO agent;
  - `medium` for every reviewer: the REVIEW agent, the four bmad-code-review reviewers and
    bmad-build's review subagents (the BUILD agent launches these at `medium` too);
  - `medium` for the RESOLVE & FIX agent, the VERIFY agent and any agent they launch.
  Keep an agent's model and effort for its whole run: changing either mid-run discards its prompt
  cache.
- If the Agent tool rejects a setting, carry on with what it accepts and say so in the report.
  Orchestrator: tell me in the first status.
- Waiting: wait for subagents through their completion notifications, and for CI with
  `gh pr checks <pr> --watch` in the foreground. Never poll: no `until`/`sleep`/`pgrep` loops, no
  repeated `gh pr checks` or `gh run list` without `--watch`, no `ps` checks and no reads of other
  agents' output files while waiting. Each poll re-sends the agent's whole context. Stop every
  background process you start, and delete scratch copies under /tmp (mutation copies, PR body
  files) before you finish.
- Reading: every file an agent reads is re-read on each of its later requests, so read only what
  you need. Find the place with `grep -n`, then read that range (Read with offset and limit, or
  `sed -n 'a,bp'`); read a whole file only when you need all of it, and read it again only if it
  changed. Subagents read common.md, not this prompt.
- Long check output: for a check that passes, keep only the summary. Run it as
  `set -o pipefail; <command> 2>&1 | tail -n 100` so the exit status still reports a failure, and on
  a failure read the failing section in full. Never filter output in a way that hides the first
  error.
- Compaction: a long agent may compact its context. Keep state in the files (story spec, progress
  file, reports, PR), not only in the conversation. After a compaction, re-read common.md and the
  story spec before the next step.
- Mutation experiments by reviewers: a budget of about 20 mutants or 10 minutes, in a throwaway
  copy under /tmp that is deleted afterwards.
- Reports: 40 lines at most, no diffs or logs; cite file:line and the symbol name (line numbers
  drift). The review agent's findings list may run longer, each finding within 3 lines.

## Pipeline per story (strictly sequential, one subagent at a time)
Every subagent starts with a clean context, so each prompt is self-contained: repo path, story
key, branch names, PR numbers, the story checks, the change rules, the agent settings and the
sandbox quirks (or a pointer to common.md that says it is binding). Pass state through branch
names, PR numbers and the report files.

After each agent finishes, the orchestrator checks for stray processes
(`ps -eo pid,etime,cmd | grep -E "until|sleep|gh pr checks|vitest"`) and stops any the agent left.

**A. BUILD agent**
- Reads AGENTS.md, CLAUDE.md and common.md, then invokes the Skill `bmad-build` FIRST, with the
  intent "implement Story X.Y from epics.md", and follows it from the start (not after building),
  updating the story spec and sprint-status.yaml as it directs.
- Human checkpoints: the agent chooses the recommended/default option. It stops only if genuinely
  blocked. It does not invent requirements; where the epic is silent it takes the simplest reading
  and records it as owner-to-confirm.
- Reads the `deferred-work.md` entries owned by its story first (`grep -n 'owner: story X.Y'`) and
  closes each with a `resolved:` line or re-owns it with a reason.
- Branch `agent/story/<story-key>`. The first unmerged story branches from latest `main`. The next
  story branches from the previous story's branch if that PR is not merged yet (I approve this
  stacking exception), or from `origin/main` if it merged.
- If the previous story's PR was squash-merged while this branch was stacked on it: merge
  `origin/main` into this branch, resolve conflicts in favour of `main` for the previous story's
  changes, then check `git diff origin/main...HEAD --stat` lists only this story's files and report
  any file it cannot account for. A merge-commit merge needs nothing: GitHub retargets the stacked
  PR to `main` by itself.
- Tests first (ATDD): commit the failing tests in their own `test:` commit before the code, so the
  red-first order is visible in history. Never skip, weaken or stub a test.
- Reports any acceptance criterion whose scenario never actually occurs in the harness or tests
  (met only vacuously), as an owner-to-confirm item.
- Before pushing, runs the story checks. Conventional Commits, each ending with
  `Co-Authored-By: <the model you are actually running as, e.g. Claude Sonnet 5.5> <noreply@anthropic.com>`.
- Pushes and opens a DRAFT PR from `.github/pull_request_template.md` with every section filled,
  plus a **Review guide**: what to look at first, risky areas, local commands, and for
  balance-affecting stories the harness summary before (on the PR's base) and after. If the golden
  report changes, the PR states exactly what moved (which profiles and seeds, the largest stage-time
  change, changed decision counts, and whether any target, stage status or verdict changed), not
  "last-digit drift". The body says if the PR is stacked, and ends with
  `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.
- Waits for CI with `gh pr checks <pr> --watch` and fixes failures, reading them with
  `gh run view <run-id> --log-failed`.
- Does not mark the PR ready and does not merge.
- Reports: STATUS, BRANCH, base, PR, CI result, story checks and results, what changed, AC to
  test, whether bmad-build's review subagents ran, follow-ups, owner-to-confirm items.

**B. REVIEW agent** (new clean agent)
- Checks out the PR branch and reviews only the diff against the PR's base. It changes nothing in
  the repo, pushes nothing and posts nothing.
- Invokes the Skill `bmad-code-review` and actually launches the four independent reviewer
  subagents (Blind Hunter, Edge Case Hunter, Verification Gap, Acceptance Auditor), not solo, and
  states in its report whether they ran.
- The prompt names the story's risky areas, and passes these extra categories to ALL FOUR
  reviewers: comments that restate the code instead of recording a decision, trap or non-obvious
  constraint (triage as patch); UK spellings in code; and acceptance criteria met only vacuously.
- Reports a numbered findings list with severity, file:line and symbol, the concrete fix and a
  triage category (patch / defer with an allowed owner / dismiss), specific enough for another
  agent to apply without re-reviewing; then a separate numbered list of questions it could not
  settle.
- If its final message does not contain the findings, ask it to resend them with SendMessage.
- Orchestrator: write the findings verbatim to `reports/<story>-review.md`. Where you can settle a
  question from the documents or an owner decision, add it as ORCHESTRATOR GUIDANCE at the end.
  If a reviewer misread something (for example line numbers taken as counts), correct it there.

**C. RESOLVE & FIX agent** (new clean agent)
Reads `reports/<story>-build.md` and `reports/<story>-review.md` in full.
- Checks out the PR branch.
- Resolves queries first, looking for the answer in this order: `docs/design/sausage-clicker-seed.md`,
  `gdd.md`, the architecture document, `epics.md` and the story, then AGENTS.md and CLAUDE.md
  (planning documents are in `_bmad-output/planning-artifacts/`), plus the owner decisions.
  - Answered, and the answer changes behaviour: a patch item.
  - Answered, and it confirms what was built: no code change; record it as resolved.
  - Not answerable from the documents: owner-to-confirm, with a recommended answer and what the
    code currently does. Say for each recommendation whether accepting it changes code now, changes
    code in a named later story, or keeps the code as it is.
  - Never invent a requirement, and never settle a query with a reading the documents contradict.
- Applies the patch items, test-first, and commits them.
- Mutation-checks each new test against the committed state (commit first). Before breaking
  anything, writes the file path to `.orchestrator/mutation.lock`. Then: break the behaviour, run
  the test, confirm it fails, restore with `git checkout -- <file>`, confirm `git diff --exit-code`,
  delete the lock. Never commit or push while a mutation is in place.
- Records defer items in `deferred-work.md`, each with an allowed `owner:` line (a story, epic,
  phase, `owner decision` or `unassigned`) and the full `source_spec` path, and as follow-ups in
  the PR body.
- Posts one PR comment that @-mentions the owner (first `@` name in `.github/CODEOWNERS`): the
  owner-to-confirm questions with recommended answer and current behaviour, then the resolved
  queries with document references.
- Makes the status commit (spec `status` and `sprint-status.yaml` key to `done`), then waits for CI
  to pass ON THAT COMMIT before marking the PR ready.
- Runs the story checks, pushes and waits for CI. Commits follow the build agent's rule.
- Re-reads AGENTS.md and checks every section of the PR template is complete. Writes the body to a
  fresh `mktemp` file, PATCHes it, then re-reads the PR body to confirm it is the right one.
- When CI is green: marks the PR ready and requests the owner's review, verifies both through the
  API, never merges.
- Reports: a queries table (source, query, answer, reference, action), patches, deferred entries,
  mutation checks, story checks, CI result, PR state, and queries resolved vs escalated.
- Orchestrator: after it finishes, check the PR body has every template section
  (`gh pr view <n> --json body`), and check `gh pr checks <n>`.

## Story checks (in common.md and every build and fix prompt)
Use the commands in AGENTS.md "Project commands"; at the time of writing:
- Always: `scripts/toolchain-check.sh` and `make lint unit`.
- UI stories (anything under `src/ui`, `src/debug` or `src/app`, or user-visible behaviour): also
  `npm run test:e2e` (there is no `make e2e`).
- Balance-affecting stories (core economy logic, formulas, balance config): also the harness,
  `npm run sim -- --phase 1 --profile idle,active,baseline,activeHeld --seeds 1-5` (no harness make
  target; package.json already ends the script with `run`, so never `npm run sim -- run ...`), the
  nightly offline profiles `npm run sim:nightly`, and `make integration` (the Epic DoD gate).
- If a required check has no target or script yet, say so in the report. Never skip one silently.
- Never loosen harness targets or tolerances, properties, or end-to-end assertions to get a pass.
  That is weakening a check: stop and report it.

## Change rules (in common.md and every build and fix prompt)
- At most 3 CI fix attempts per agent. After the third failure, stop and report.
- A test that fails and then passes on a rerun is flaky: record it as a follow-up for TEA test
  review. Never rerun until green. EXCEPTION: a property or randomised test that fails is a real
  counterexample until proven otherwise. Capture the inputs or seed from the failure output,
  record them in `deferred-work.md`, and tell the orchestrator; it is a bug to fix, not a flake.
- Do not add or upgrade dependencies, or change the lockfile, unless the story requires it. Any new
  dependency is owner-to-confirm, with the reason and the alternatives.
- A workflow or CI change: never edit `.github/workflows/`. Put the COMPLETE file content (a ready
  YAML block, matching `ci.yaml`'s pinned actions and Node version lookup) under "Workflow changes
  needed" in the PR, not only a description.
- Timestamps (sprint-status `last_updated`, spec dates): take them from `date`. Never write one
  ahead of the clock.
- Before creating a PR, posting a comment or requesting a review, check whether it already exists
  (`gh pr list --head <branch>`, the PR's comments), so a restarted agent never duplicates them.

## Known sandbox quirks (keep this section in every prompt and in common.md)
- `gh pr edit` fails with a GraphQL "Projects (classic)" error. Use REST:
  `gh api -X PATCH repos/<owner>/<repo>/pulls/<n> -F body=@<file>` for the body, and
  `gh api -X POST repos/<owner>/<repo>/pulls/<n>/requested_reviewers -f 'reviewers[]=<owner>'`.
- `gh pr view --comments` fails the same way. Read comments with
  `gh api repos/<owner>/<repo>/issues/<n>/comments`.
- `gh pr ready` may fail the same way: use the GraphQL `markPullRequestReadyForReview` mutation.
  Confirm with `gh pr view <n> --json isDraft,reviewRequests`.
- Do not put `2>&1` after `git push`; the guard hook misreads it.
- Force pushes are blocked. To catch up with `main`, merge `origin/main` into the branch.
- Agents cannot edit `.github/workflows/` and must not merge, tag or push to `main`.
- /tmp is shared between agents and survives them: always write PR bodies to a fresh `mktemp`
  file. A stale `/tmp/body.md` from an earlier agent was PATCHed into a PR twice in Epic 6.
- A `pkill -f <pattern>` or `pgrep -f` loop can match its own shell. Stop processes by PID.
- `lint` bans clocks in `src/core` tests and core tests importing `src/data`; put benchmarks and
  shipped-config tests under `src/sim`.

## Between stories
After each fix agent finishes, check `gh pr view <n> --json state,baseRefName,mergeable` for the
open PRs. I may have merged some; GitHub retargets stacked PRs to `main` after a merge commit. Start
the next story from the right base. Give me a one-paragraph status after each story, including how
many queries were resolved and how many escalated to me.

## When an agent hits a token limit
Signs: the agent says it hit a context, output or token limit; its final message is cut off; or it
ends without the report its role requires. A notification saying an agent is "waiting on its own
background work" is not a limit: wait for the next notification, and if it never comes, check for
stray processes and stop the agent.

**An agent's context or output limit:** start a new clean agent of the same role, same settings and
original prompt, plus a resume block containing:
- The branch, last commit (`git log -1 --oneline`), PR number if any, and the last step reported or
  recorded in the progress file.
- Only the remaining work.
- "Start with `git status` and `git diff --stat`. If `.orchestrator/mutation.lock` exists, restore
  the file it names with `git checkout -- <file>`, confirm `git diff --exit-code` for it, and delete
  the lock. Continue from where the work stopped; do not redo finished steps."

By role: BUILD re-invokes `bmad-build` for the same story on the same branch and builds on the
existing diff. REVIEW changes nothing, so rerun it with the findings already reported. RESOLVE &
FIX, VERIFY and RETRO resume from the last completed step.

At most 2 restarts per agent per story; record each and its reason.

**A usage or rate limit** (account or API, not one agent's context): do not restart in a loop.
Record the story and stage and stop with `Usage limit reached at <story> <stage>`. I will restart
you; resume from the progress file.

**Your own context:** after a compaction or restart, re-read this prompt, common.md and the progress
file before your next action.

## When to stop
- If any agent says CI or a workflow needs changing and the owner has not agreed up front to it
  being proposed in a PR, stop at once and tell me in exactly this form:
  `CI Change <what> needed on branch <branch>`. I will make the change and merge it. Then resume.
- A story genuinely blocked on an owner-only decision, or a failure an agent cannot fix without
  weakening a test or check. Report it. Never work around a block.
- An agent reaching its CI fix-attempt limit: report the PR, the failing check and the diagnosis.
- An agent still failing after 2 restarts: report the role, story, stage and how far each got.
- A usage or rate limit, as above.

## Final report
When all stories are done, give me a table of story, PR, state and base. Under it, what I must do:
- Merge order, bottom of the stack first.
- Merge method: a merge commit for any PR with another stacked on it; squash only a PR with nothing
  stacked on it.
- Retargets.
- Any workflow file to add (the complete content, or the PR that holds it).

Then: owner-to-confirm questions grouped by PR, so I can answer them in one message (for example
"all recommended"); the follow-ups recorded in `deferred-work.md`; any story check that could not
run, and why; and anything that went differently from the plan. Last, the agent settings in force
(effort per role, the compaction window, any setting the Agent tool rejected), and the number of
review findings and CI fix attempts per story, so the effort split can be compared across epics.

Then stop. When I have merged the PRs I will reply `post-epic`.

## Post-epic phase
Starts when I reply `post-epic`, or when a new session is told to run only this phase for Epic X.
Read the progress file first and record each step in it. The agent settings, change rules, story
checks, sandbox quirks and stop conditions all apply.

**P0. Owner answers.** If I answered the PR questions (for example "all recommended"), re-read each
PR's owner comment (issues comments API) and classify every recommended answer: change code now,
change code in a named later story, or keep. Record the list in the progress file. Only "change
code now" items go on the P5 fix list; the others become notes or `deferred-work.md` owners.

**P1. Confirm merges.** `git checkout main && git pull`. Check every Epic X story PR is merged
(`gh pr view <n> --json state,mergedAt`). If any is not, list them and stop. Never merge.

**P2. VERIFY agent** (new clean agent). On a clean, up-to-date `main`; changes nothing, pushes
nothing.
- Checks `node -v` matches the pinned version, then `npm ci`.
- Runs `scripts/toolchain-check.sh`, `make lint unit`, `npm run test:e2e`, the harness and
  `npm run sim:nightly`, `make migrate seed integration` and `npm run build`.
- Starts the preview server in the background, confirms `http://localhost:4173` responds, stops it
  by PID.
- Classifies each failure: environment, consistent, or flaky (but see the property-test exception).
- Reports each check's result and each failure with its class and first error lines.

**P3. Retrospective.** Run it only if this is epic 1 or 3, the last epic of a phase
(`docs/design/sausage-clicker-phase-map.md`), or `deferred-work.md` gained 5 or more entries during
the epic. Otherwise skip it and say why.
RETRO agent (new clean agent), on branch `agent/post-epic-X` from `main`:
- Invokes the Skill `bmad-retrospective` for Epic X and stops at the written report and verdict.
- Answers its own questions from the documents, in the RESOLVE & FIX order. Owner-only questions go
  in its report.
- Changes no code. Commits the retrospective's outputs and pushes the branch. Opens no PR.
- Reports: verdict, numbered action items (3 lines each at most, each with a suggested
  disposition), owner-only questions, and the report's path.

**P4. Triage** (orchestrator). Sort every item from the VERIFY report, the retrospective's action
items, the entries `deferred-work.md` gained during the epic, and the P0 list. Write the result to
`.orchestrator/post-epic-X-fixlist.md`:

| Item | Decision |
|---|---|
| Environment failure | Report to me; no code change |
| Flaky test | Follow-up for TEA test review |
| Property-test counterexample | A bug: its own `agent/fix/` PR after P5, or on the fix list if small |
| Consistent failure | Fix list; only change a test's expectations if it contradicts `gdd.md` or the story's acceptance criteria, otherwise fix the code |
| Small fix or trivial one-liner | Fix list |
| Owner-accepted recommendation that changes code now (P0) | Fix list |
| Already covered by an upcoming story | Note the story key; no change |
| Changes the design, the architecture or upcoming epics | Do not apply. A proposal for me, naming the skill: `gds-gdd`, `gds-game-architecture` or `bmad-correct-course` |
| A process rule for agents | A proposal for me (CLAUDE.md or AGENTS.md change) |

**P5. One post-epic fix run.** Run A → B → C once on `agent/post-epic-X` (create it from `main` if
P3 was skipped), with the intent "apply post-epic fixes for Epic X" plus the numbered fix list. The
build agent also does this housekeeping:
- `sprint-status.yaml`: every merged Epic X story `done`, `epic-X: done`, the retrospective key, and
  any earlier retro items the retrospective says are now closed.
- AGENTS.md "Project commands" and the CLAUDE.md project-context block: updated if the epic changed
  the UI framework, the big-number library or script names.
- If a command named in this prompt's story checks does not exist, list the correct name.
Skip P5 if the fix list is empty and no housekeeping is needed. If P3 ran, the branch already exists
with the retrospective committed, so the build agent opens the PR rather than creating a branch.

**P6. Post-epic report.**
- Each check and its result.
- The retrospective's verdict, or why it was skipped.
- A triage table: item, source, decision, where it went.
- The post-epic PR and its state.
- Token use: if `~/token_audit.py` exists, run
  `python3 -I ~/token_audit.py --since <the first story's start, ISO> --exclude <this session's id>`
  and include its TOTAL line and the model-by-thread table. If it does not exist, say so.
- What I must do:
  - Merge the post-epic PR.
  - Then tag: `git tag epic-X-done && git push origin epic-X-done`.
  - Add any workflow file (the complete content).
  - Play the build on desktop and on my phone in portrait. List what to try, from this epic's
    features (through the debug panel until Epic 10 builds the UI).
  - Decide the proposals. Planning proposals need a session with me (AGENTS.md: planning is done
    with the owner, in conversation); say which to start first and why.
  - If this epic ends a phase: run the playtest, then use "Starting a later phase" in
    `docs/design/bmad-kickoff-prompts.md`.

If I then say "take the recommended" for the triage: run the code fixes as separate `agent/fix/`
PRs (A → B → C each), stacked on the post-epic branch if it is still open and they touch the same
files; make small docs-only process changes yourself as an `agent/docs/` PR; and list the planning
proposals for a session with me. Do not run planning skills unattended.

Do not start the next epic.
```

## What changed after Epic 6

| Issue in the Epic 6 run | Change |
|---|---|
| "Epic X" was left as a literal placeholder | Step 2 picks the next backlog epic and confirms it with the owner |
| The orchestrator proposed band score placeholders without seeing the GDD's own values | Step 8: search the GDD, seed and architecture before proposing a placeholder |
| Criteria depended on later stories (the `mixed` profile, saves) and on a missing nightly workflow | Step 8 asks about these up front, with a recommended split |
| Pasting build and review reports into every fix prompt used a lot of the orchestrator's context | `.orchestrator/common.md` and `.orchestrator/reports/` files, referenced by path |
| Review agents left `until`/`sleep` polling loops running for about 10 hours; stray watchers and /tmp copies piled up | Waiting rule, cleanup rule and an orchestrator process check after each agent (also in CLAUDE.md, PR #66) |
| A stale /tmp PR body was PATCHed into two PRs | Write bodies to `mktemp`, re-read the body, and the orchestrator checks it |
| `gh pr view --comments` failed with the Projects (classic) error | Sandbox quirk with the REST alternative |
| A fix agent marked a PR ready before CI finished on the status commit | Wait for CI on the status commit before marking ready |
| A build agent invoked `bmad-build` after building, and red-first order had to be reconstructed | Invoke `bmad-build` first; failing tests in their own commit |
| Golden report changes were described as "last-digit drift" when stage times moved 0.14 s | The PR states exactly what moved |
| Story 6.5's baseline criterion was met only vacuously and accepted twice | Build agents report vacuous criteria; reviewers check for them |
| An intermittent property-test failure was a real rounding bug, not a flake | Property-test exception to the flaky rule, and a triage row |
| "All recommended" was read too broadly: a "no code change now" recommendation went on the fix list | P0 classifies each recommended answer; fix agents say whether a recommendation changes code |
| PR #64 described the nightly workflow but did not supply it | Workflow proposals carry the complete file |
| A fix agent set `last_updated` ahead of the real clock | Timestamps come from `date` |
| The restating-comment category reached only some reviewers | Passed to all four, with UK spellings and vacuous criteria |
| Review line numbers had drifted by the time the fix agent applied them | Cite file:line and the symbol |
| Story check commands were wrong (`npm run sim -- run`, `make e2e`) | Exact commands, matching AGENTS.md "Project commands" |
| Planning proposals cannot be settled by agents | P6 and the "take the recommended" step route them to a session with the owner |

## What changed after the Epic 10 token audit

The audit covered 2026-12-21 to 2026-12-28: $679 at list price over 19,447 requests, 85% of it in
Sonnet subagents. The evidence and sources are in
`_bmad-output/planning-artifacts/research/technical-token-efficiency-of-bmad-coding-agents-2026-12-28/research.md`.

| Finding | Change |
|---|---|
| Reviewer subagents ran at `high` effort: 353 runs, 25% of spend. Thinking was 42% of output tokens and is billed whether or not it is shown | The REVIEW agent and every reviewer run at `medium`, passed on each launch. BUILD and RETRO stay at `high`. The final report records review findings and CI fix attempts per story so the change can be judged |
| 16 build and fix agents with 150 or more requests each were 25% of spend; 36% of spend was at contexts of 200k tokens or more, re-read on every call | The owner sets `CLAUDE_CODE_AUTO_COMPACT_WINDOW=200000`, and step 9 checks it. Agents keep state in files and re-read common.md and the spec after a compaction |
| Whole files read early in a long agent were re-read hundreds of times (about $0.70 each for a 10k-token file in a 631-request agent). Subagents also read this prompt in full | Reading rule: grep, read ranges, read once unless changed. Subagents read common.md only |
| Agents polled: 582 CI status checks, 461 reads of other agents' output files, 356 `ps` checks, of which about $25 were repeats | The waiting rule names these |
| Passing checks returned long output that stayed in context | Keep the tail with `pipefail`, read failures in full |
| The cost of an epic was unknown until audited | P6 runs `~/token_audit.py` for the epic when it exists |
| Advertised token-saving add-ons (Caveman, rtk, code-navigation MCP servers) save little or cost more on agentic coding in independent tests | No change: none are installed |
