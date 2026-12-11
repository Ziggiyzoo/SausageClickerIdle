---
name: handoff
description: Write a handoff file so an in-progress story, bug fix or Dependabot fix can continue in a fresh Claude Code session. Use when context is running low mid-task, or when the user says "hand off", "write a handoff" or "continue in a new session". Not for "what's next" questions between stories; bmad-help and sprint-status.yaml cover lifecycle state.
---

> Adapted from mattpocock/skills (MIT, © 2026 Matt Pocock). Modified to write
> into the repository and to cover only what BMAD artefacts do not capture.

Write `_bmad-output/handoff/<YYYYMMDD-HHMM>-<story-key or branch>.md`:

- **Goal**: the story, fix or PR, by path or number. Do not copy the story.
- **State**: done, half-done (files and the exact point), uncommitted
  changes, the branch, the last sandbox result.
- **Decisions**: choices made this session and why, that are not already in
  the story file or architecture doc.
- **Next step**: the first concrete action for the next session.

Reference BMAD artefacts by path; never duplicate them. Leave out tokens,
passwords and personal data. Tell the user the file path when done.
