#!/bin/sh
# Fails if a production build contains the debug panel's sentinel (architecture 10, ASVS 13.4.2).
# With a folder argument it only scans that folder (the fixture tests use this); without one it
# builds with `--mode production` into a temporary folder first, so dist/ is untouched.
set -eu

SENTINEL='__SC_DEBUG_PANEL__'

if [ "$#" -ge 1 ]; then
  dir=$1
else
  dir=$(mktemp -d)
  trap 'rm -rf "$dir"' EXIT
  npx vite build --mode production --outDir "$dir" --emptyOutDir --logLevel warn
fi

# An absent folder or one with no script would otherwise pass with nothing scanned.
if [ ! -d "$dir" ] || [ -z "$(find "$dir" -type f -name '*.js' | head -n 1)" ]; then
  echo "check-release-bundle: no built scripts in $dir" >&2
  exit 1
fi

# grep exits 1 for no match and 2 for an error; an error must not read as a clean bundle.
rc=0
hits=$(grep -rlF "$SENTINEL" "$dir") || rc=$?
if [ "$rc" -gt 1 ]; then
  echo "check-release-bundle: grep failed (exit $rc)" >&2
  exit 1
fi
if [ -n "$hits" ]; then
  echo "check-release-bundle: $SENTINEL found in the production build:" >&2
  echo "$hits" >&2
  exit 1
fi
echo "check-release-bundle: ok"
