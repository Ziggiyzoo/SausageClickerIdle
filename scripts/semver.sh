# shellcheck shell=bash
# Sourced. Anything that isn't numeric x[.y[.z]] is "unknown" so it never auto-merges.
# A shared suffix is ignored (Docker tags: 26.13.0-trixie-slim -> 26.14.0-trixie-slim); a differing one is unknown.
semver_type() {
  local re='^([0-9]+)(\.([0-9]+))?(\.([0-9]+))?(-.+)?$' f1 f2 fs t1 t2 ts
  [[ ${1#v} =~ $re ]] || { echo unknown; return; }
  f1=$((10#${BASH_REMATCH[1]})) f2=$((10#${BASH_REMATCH[3]:-0})) fs=${BASH_REMATCH[6]}
  [[ ${2#v} =~ $re ]] || { echo unknown; return; }
  t1=$((10#${BASH_REMATCH[1]})) t2=$((10#${BASH_REMATCH[3]:-0})) ts=${BASH_REMATCH[6]}
  [[ $fs == "$ts" ]] || { echo unknown; return; }
  if ((f1 != t1)); then echo major
  elif ((f1 == 0 && f2 != t2)); then echo major # 0.x minors may break (semver spec item 4)
  elif ((f2 != t2)); then echo minor
  else echo patch; fi
}

# "from A to B" pairs in Dependabot text; trailing punctuation and backticks trimmed.
version_pairs() {
  grep -oE 'from `?v?[0-9][0-9A-Za-z.+-]*[0-9A-Za-z]`? to `?v?[0-9][0-9A-Za-z.+-]*[0-9A-Za-z]' |
    tr -d '`' | awk '{ print $2, $4 }'
}
