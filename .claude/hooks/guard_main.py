#!/usr/bin/env python3
"""Keep the agent on agent/** branches: no pushes elsewhere, no merges, approvals, tags or statuses.

Exit 2 is the only code Claude Code treats as a block. Deny rules in
settings.json are prefix matches; this catches compound commands and MCP tools.
GitHub rulesets are the enforcement; this gives a fast, clear refusal first.
"""
import json
import os
import re
import subprocess
import sys

AGENT_PREFIX = "agent/"
FORBIDDEN_FLAGS = {"-f", "--force", "--force-with-lease", "--mirror", "--delete", "-d",
                   "--tags", "--all", "--follow-tags"}


def block(reason):
    print(f"Blocked: {reason} Push agent/** branches and open a PR; the owner merges.",
          file=sys.stderr)
    sys.exit(2)


def current_branch():
    try:
        return subprocess.run(
            ["git", "rev-parse", "--abbrev-ref", "HEAD"],
            cwd=os.environ.get("CLAUDE_PROJECT_DIR", "."),
            capture_output=True, text=True, timeout=5,
        ).stdout.strip()
    except (OSError, subprocess.SubprocessError):
        return ""


def destination(refspec):
    dst = refspec.rsplit(":", 1)[-1] if ":" in refspec else refspec
    if dst == "HEAD":
        dst = current_branch()
    return dst.removeprefix("+").removeprefix("refs/heads/")


def check_push(args):
    if any(a in FORBIDDEN_FLAGS for a in args):
        block("force, delete, mirror and tag pushes are not allowed.")
    refs = [a for a in args if not a.startswith("-")]
    # refs[0] is the remote; with no refspec git pushes the current branch.
    targets = [destination(r) for r in refs[1:]] or [current_branch()]
    for dst in targets:
        if dst.startswith("refs/tags/"):
            block("pushing tags.")
        if not dst.startswith(AGENT_PREFIX):
            block(f"push to '{dst}'.")


def check_bash(command):
    for segment in re.split(r"&&|\|\||;|\||\n", command):
        words = segment.split()
        if words[:2] == ["git", "push"]:
            check_push(words[2:])
        joined = " ".join(words)
        if re.search(r"\bgh\s+pr\s+merge\b", joined):
            block("merging PRs.")
        if re.search(r"\bgh\s+pr\s+review\b.*--approve", joined):
            block("approving PRs.")
        if re.search(r"\bgh\s+api\b.*(/merge\b|/statuses/|/check-runs\b)", joined):
            block("merging, or posting statuses or check runs, through the API.")


def check_mcp(tool, args):
    name = tool.lower()
    if "merge" in name:
        block(f"{tool} merges.")
    if ("status" in name or "check_run" in name) and any(v in name for v in ("create", "set", "update")):
        block(f"{tool} posts statuses or check runs; only GitHub Actions does that.")
    if "review" in name and str(args.get("event", "")).upper() == "APPROVE":
        block(f"{tool} approves PRs.")
    if "tag" in name and any(v in name for v in ("create", "push")):
        block(f"{tool} creates tags.")
    writes = ("push", "create_or_update_file", "delete_file", "update_ref", "create_commit", "create_branch")
    if any(w in name for w in writes):
        branch = destination(str(args.get("branch") or args.get("ref") or "")).removeprefix("heads/")
        if branch and not branch.startswith(AGENT_PREFIX):
            block(f"{tool} writes to '{branch}'.")


def main():
    event = json.load(sys.stdin)
    tool = event.get("tool_name", "")
    args = event.get("tool_input") or {}
    if tool == "Bash":
        check_bash(args.get("command", ""))
    elif tool.startswith("mcp__"):
        check_mcp(tool, args)
    sys.exit(0)


if __name__ == "__main__":
    main()
