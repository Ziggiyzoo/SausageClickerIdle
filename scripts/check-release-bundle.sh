#!/bin/sh
# Fails if a production build contains a debug marker (architecture 10, ASVS 13.4.2): one lives in
# the panel module, one in the runtime's debug hooks, so both halves are proven tree-shaken.
# With a folder argument it only scans that folder (the fixture tests use this); without one it
# builds with `--mode production` into a temporary folder first, so dist/ is untouched.
set -eu

MARKERS='__SC_DEBUG_PANEL__ __SC_DEBUG_HOOKS__'

if [ "$#" -ge 1 ]; then
  dir=$1
else
  dir=$(mktemp -d)
  trap 'rm -rf "$dir"' EXIT INT TERM HUP
  # --no-install: a missing vite must fail, not download an unpinned one.
  npx --no-install vite build --mode production --outDir "$dir" --emptyOutDir --logLevel warn
fi

# An absent folder or one with no script would otherwise pass with nothing scanned.
if [ ! -d "$dir" ] || [ -z "$(find -L "$dir" -type f \( -name '*.js' -o -name '*.mjs' \) | head -n 1)" ]; then
  echo "check-release-bundle: no built scripts in $dir" >&2
  exit 1
fi

# grep exits 1 for no match and 2 for an error; an error must not read as a clean bundle.
# -R follows symlinks, like find -L above.
status=0
for marker in $MARKERS; do
  rc=0
  hits=$(grep -RlF "$marker" "$dir") || rc=$?
  if [ "$rc" -gt 1 ]; then
    echo "check-release-bundle: grep failed (exit $rc)" >&2
    exit 1
  fi
  if [ -n "$hits" ]; then
    echo "check-release-bundle: $marker found in the production build:" >&2
    echo "$hits" >&2
    status=1
  fi
done
[ "$status" -eq 0 ] || exit 1
echo "check-release-bundle: ok"
