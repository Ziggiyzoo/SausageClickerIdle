#!/usr/bin/env bash
# Installs the pinned BMAD, Test Architect and (for games) Game Dev Studio into this checkout. Nothing it installs is committed (.gitignore);
# only _bmad/custom/ overrides are. Claude Code runs it with --if-needed at session start.
#   bootstrap.sh              install (or reinstall) now
#   bootstrap.sh --if-needed  install only when missing or a different version; silent otherwise
set -euo pipefail

repo_root=$(git rev-parse --show-toplevel)
cd "$repo_root"

# Pins live in toolchain.env with the other release lines, so the catalogue's fanout upgrades them too.
BMAD_VERSION=$(scripts/toolchain-check.sh --get BMAD)
# TEA is installed from its own repo; without a pin the installer picks whatever tag it resolves on the day.
TEA_TAG=$(scripts/toolchain-check.sh --get BMAD_TEA)
[[ -n $BMAD_VERSION && -n $TEA_TAG ]] || { echo "bootstrap: toolchain.env needs BMAD and BMAD_TEA lines" >&2; exit 1; }
# Game Dev Studio only for games: enable-game.sh in claude-base-repo adds the line.
GDS_TAG=$(scripts/toolchain-check.sh --get BMAD_GDS)
modules="bmm,tea" pins=(--pin "tea=${TEA_TAG}")
stamp="_bmad/.installed"
want="bmad-method@$BMAD_VERSION tea@$TEA_TAG"
if [[ -n $GDS_TAG ]]; then
  modules+=",gds" pins+=(--pin "gds=${GDS_TAG}") want+=" gds@$GDS_TAG"
fi

if [[ ${1:-} == --if-needed && -f $stamp && $(cat "$stamp") == "$want" ]]; then
  exit 0
fi

for tool in node npx python3 uv git; do
  command -v "$tool" >/dev/null || { echo "bootstrap: '$tool' is required" >&2; exit 1; }
done

# The sandbox runs the product's tests locally, so its Node must be the product's line.
scripts/toolchain-check.sh --sandbox

echo "bootstrap: installing $want (not committed; see .gitignore)"
# On an existing install, --yes only quick-updates the modules already there, ignoring the module list and pins.
# Everything removed here is installer output (gitignored); _bmad/custom/ and _bmad-output/ are kept.
if [[ -d _bmad ]]; then find _bmad -mindepth 1 -maxdepth 1 ! -name custom -exec rm -rf {} +; fi
rm -rf .claude/skills/bmad-* .claude/skills/gds-*
before=$(git status --porcelain --untracked-files=all)
npx --yes "bmad-method@${BMAD_VERSION}" install \
  --yes \
  --directory "$repo_root" \
  --modules "$modules" \
  --tools claude-code \
  "${pins[@]}" \
  --user-name "$(git config user.name || echo Owner)" >/dev/null

# BMAD silently falls back to defaults when uv cannot resolve overrides; fail loudly instead.
uv run _bmad/scripts/resolve_customization.py --skill .claude/skills/bmad-prd \
  --project-root . --key workflow | grep -q 'docs/standards/planning.md' \
  || { echo "bootstrap: BMAD overrides in _bmad/custom/ are not being applied" >&2; exit 1; }
if [[ -n $GDS_TAG ]]; then
  uv run _bmad/scripts/resolve_customization.py --skill .claude/skills/gds-gdd \
    --project-root . --key workflow | grep -q 'docs/standards/planning.md' \
    || { echo "bootstrap: Game Dev Studio overrides in _bmad/custom/ are not being applied" >&2; exit 1; }
fi

# Anything the installer wrote outside the ignored paths would end up committed by accident.
stray=$(comm -13 <(sort <<<"$before") <(git status --porcelain --untracked-files=all | sort))
[[ -z $stray ]] || printf 'bootstrap: installer also changed these; check before committing:\n%s\n' "$stray" >&2

mkdir -p _bmad && echo "$want" >"$stamp"
echo "bootstrap: done. If the BMAD skills (bmad-help and others) are not listed, restart the session."
