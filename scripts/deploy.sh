#!/usr/bin/env bash
# Called only by deploy.yaml, inside the production environment after the owner approves.
set -euo pipefail

: "${DEPLOY_TOKEN:?DEPLOY_TOKEN is set only in the production environment}"
echo "scripts/deploy.sh: no deploy configured. Define it after the architecture phase." >&2
exit 1
