# Proposed workflow changes

The agent cannot push under `.github/`. The owner copies these into place:

| File here | Replaces |
|---|---|
| `ci.yaml` | `.github/workflows/ci.yaml` |
| `dependabot.yml` | `.github/dependabot.yml` (enables npm; removes the unused pip and docker blocks) |

Also needed on the host, not in the repo workflows: security headers (architecture §15, V3).
After the CI change merges, tell the agent to remove `PYTHON`, `POSTGRESQL` and `DEBIAN` from `toolchain.env`.
Delete this directory once applied.
