@AGENTS.md

## Claude Code

- Skills: `maintain` (Dependabot PRs and toolchain upgrades) and `handoff` in
  `.claude/skills/`; BMAD
  and Test Architect skills are installed by `scripts/bootstrap.sh`, which a
  SessionStart hook runs when they are missing. If it reports an install,
  restart the session so the skills load.
- You act through a GitHub App. Push only `agent/**` branches; never merge,
  approve, tag, or push to `main`, and never look for another route to them.
  `.claude/settings.json` and `.claude/hooks/guard_main.py` block the known
  routes and GitHub rulesets enforce the rest; a block is a policy decision,
  so report it rather than working around it.
- Work serially. Spawn subagents only where a BMAD review step requires an
  independent reviewer, or when asked.
- To wait for subagents, rely on their completion notifications. Never poll
  their output files with `until`/`sleep` loops, and stop any background
  process you start before you finish: in Epic 6 two review agents left such
  loops running for about 10 hours after their work was done.
- Wait for CI with `gh pr checks <pr> --watch`, and for any other long command,
  in the foreground. The Bash tool moves a command still running after about
  180 s into the background by itself; when it does, wait for that command's
  completion notification and do not start a second copy. Never start a wait
  in the background yourself, and never wait with `Monitor`, `tail -f`,
  `timeout` or `sleep`/`until` loops: Epic 9 agents did, twice.
- Read `AGENTS.md` again before marking a PR ready.
