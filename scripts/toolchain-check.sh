#!/usr/bin/env bash
# Checks that version files agree with toolchain.env, the product's approved release lines.
#   toolchain-check.sh            check the repository (CI and before every push)
#   toolchain-check.sh --sandbox  check the local runtimes too (bootstrap)
#   toolchain-check.sh --get KEY  print one line's value (CI reads POSTGRESQL for the service image)
set -euo pipefail
root=$(git rev-parse --show-toplevel 2>/dev/null || pwd)
env_file="$root/toolchain.env"
[[ -f $env_file ]] || { echo "toolchain-check: no toolchain.env" >&2; exit 1; }

declare -A line
while IFS= read -r raw; do
  raw=${raw%%#*}
  [[ $raw =~ ^[[:space:]]*([A-Z][A-Z0-9_]*)=([^[:space:]]+) ]] && line[${BASH_REMATCH[1]}]=${BASH_REMATCH[2]}
done <"$env_file"

if [[ ${1:-} == --get ]]; then
  printf '%s\n' "${line[${2:?--get needs a key}]:-}"
  exit 0
fi

errors=0
fail() { echo "toolchain-check: $*" >&2; errors=$((errors + 1)); }
files() { find "$root" \( -name .git -o -name node_modules -o -name _bmad -o -name .venv \) -prune -o -type f -name "$1" -print; }
rel() { echo "${1#"$root"/}"; }
major_of() { local v=${1#v}; echo "${v%%[.-]*}"; }
# Docker FROM lines and compose image: lines, as "file<TAB>image:tag".
images() {
  { files 'Dockerfile*'; files 'compose*.y*ml'; files 'docker-compose*.y*ml'; } | while read -r f; do
    grep -hoiE '^[[:space:]]*(FROM[[:space:]]+(--platform=[^[:space:]]+[[:space:]]+)?|image:[[:space:]]*)["'\'']?[^[:space:]"'\'']+' "$f" |
      sed -E 's/^[[:space:]]*(FROM[[:space:]]+(--platform=[^[:space:]]+[[:space:]]+)?|image:[[:space:]]*)["'\'']?//I' |
      while read -r img; do printf '%s\t%s\n' "$(rel "$f")" "$img"; done
  done
}
image_tag() { local i=${1%%@*}; if [[ ${i##*/} == *:* ]]; then echo "${i##*:}"; fi; }
image_name() { local i=${1%%@*}; i=${i##*/}; echo "${i%%:*}"; }

declare -A debian_codename=([12]=bookworm [13]=trixie [14]=forky)

if [[ -n ${line[NODE]:-} ]]; then
  n=${line[NODE]}
  while read -r f; do
    eng=$(jq -r '.engines.node // empty' "$f" 2>/dev/null || true)
    [[ -z $eng || $eng =~ (^|[^0-9])$n($|[^0-9]) ]] || fail "$(rel "$f"): engines.node '$eng' does not name Node $n"
  done < <(files package.json)
  while read -r f; do
    [[ $(major_of "$(head -n1 "$f" | tr -d '[:space:]')") == "$n" ]] || fail "$(rel "$f"): expected Node $n"
  done < <(files .nvmrc; files .node-version)
fi

if [[ -n ${line[PYTHON]:-} ]]; then
  p=${line[PYTHON]}
  while read -r f; do
    [[ $(head -n1 "$f" | tr -d '[:space:]') == "$p"* ]] || fail "$(rel "$f"): expected Python $p"
  done < <(files .python-version)
  while read -r f; do
    req=$(grep -E '^[[:space:]]*requires-python' "$f" | head -n1 || true)
    [[ -z $req || $req == *"$p"* ]] || fail "$(rel "$f"): requires-python does not name Python $p ($req)"
  done < <(files pyproject.toml)
fi

while IFS=$'\t' read -r f img; do
  name=$(image_name "$img") tag=$(image_tag "$img")
  [[ -n $tag ]] || { [[ $name =~ ^(node|python|postgres|debian)$ ]] && fail "$f: $img has no tag; pin the release line"; continue; }
  case $name in
    node) [[ -z ${line[NODE]:-} || $(major_of "$tag") == "${line[NODE]}" ]] || fail "$f: $img is not Node ${line[NODE]}" ;;
    python) [[ -z ${line[PYTHON]:-} || $tag == "${line[PYTHON]}"* ]] || fail "$f: $img is not Python ${line[PYTHON]}" ;;
    postgres) [[ -z ${line[POSTGRESQL]:-} || $(major_of "$tag") == "${line[POSTGRESQL]}" ]] || fail "$f: $img is not PostgreSQL ${line[POSTGRESQL]}" ;;
    debian) [[ -z ${line[DEBIAN]:-} || $(major_of "$tag") == "${line[DEBIAN]}" || $tag == "${debian_codename[${line[DEBIAN]}]:-?}"* ]] ||
      fail "$f: $img is not Debian ${line[DEBIAN]}" ;;
  esac
  # The official node and python images default to the newest Debian; naming it keeps upgrades deliberate.
  if [[ -n ${line[DEBIAN]:-} && $name =~ ^(node|python)$ ]]; then
    cn=${debian_codename[${line[DEBIAN]}]:-}
    [[ -n $cn && $tag == *"$cn"* ]] || fail "$f: $img does not name Debian ${line[DEBIAN]} (${cn:-unknown codename}) in its tag"
  fi
done < <(images)

if [[ ${1:-} == --sandbox && -n ${line[NODE]:-} ]]; then
  have=$(node --version 2>/dev/null || echo none)
  [[ $(major_of "$have") == "${line[NODE]}" ]] || fail "sandbox has Node $have; toolchain.env says ${line[NODE]}"
fi

((errors == 0)) || { echo "toolchain-check: $errors problem(s). Update the files or, for an agreed exception, toolchain.env." >&2; exit 1; }
echo "toolchain-check: ok"
