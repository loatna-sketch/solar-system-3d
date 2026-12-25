#!/usr/bin/env bash
# Deterministic checks for local runs, automated runs and CI (ADR 0001).
# Prints one line per step; for a failed step only the last lines of its output.
# Exit code 0 when every step passed, 1 otherwise. Expects node_modules (npm ci).
set -uo pipefail

cd "$(dirname "$0")/../.."
MAX_LINES=${CHECKS_MAX_LINES:-60}
LOG_DIR=$(mktemp -d)
trap 'rm -rf "$LOG_DIR"' EXIT
failed=0

step() {
  local name=$1
  shift
  local log="$LOG_DIR/$name.log"
  if "$@" >"$log" 2>&1; then
    echo "ok   $name"
  else
    echo "FAIL $name"
    tail -n "$MAX_LINES" "$log" | sed 's/^/     /'
    failed=1
    return 1
  fi
}

[ -d node_modules ] || step install npm ci || exit 1
step gate-tests python3 -m unittest discover -s tools/automation -q
step lint npm run lint
step test npm test
step build npm run build
step dist python3 tools/automation/check_dist.py

exit $failed
