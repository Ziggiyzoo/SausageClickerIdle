#!/usr/bin/env bash
# Called only by deploy.yaml, inside the production environment after the owner approves.
# Never add tracing (set -x): it would print the token into the public Actions log.
set -euo pipefail

: "${DEPLOY_TOKEN:?DEPLOY_TOKEN is set only in the production environment}"
cd "$(dirname "$0")/.."
exec node scripts/deploy-pages.mjs
