#!/usr/bin/env bash
# Black-box coverage gate: line coverage of components/ and lib/ reached by the
# Playwright tests in tests/blackbox, which drive the production build in
# Chromium. Usage: coverage-gate.sh [threshold-percent]
# Runs the whole suite, so a passing gate means every test passed.
set -euo pipefail

THRESHOLD="${1:-${COVERAGE_THRESHOLD:-96}}"
ROOT="$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
cd "$ROOT"

rm -rf coverage/blackbox
node_modules/.bin/playwright test

SUMMARY="coverage/blackbox/coverage-summary.json"
PERCENT="$(node -e 'console.log(require(require("path").resolve(process.argv[1])).total.lines.pct)' "$SUMMARY")"
if ! [[ "$PERCENT" =~ ^[0-9]+(\.[0-9]+)?$ ]]; then
    echo "ERROR: couldn't read line coverage (got '${PERCENT}')." >&2
    exit 2
fi
echo
echo "Black-box line coverage of components/ + lib/: ${PERCENT}% (gate ${THRESHOLD}%)"

if awk -v p="$PERCENT" -v t="$THRESHOLD" 'BEGIN { exit !(p + 0 >= t + 0) }'; then
    echo "PASS"
else
    echo "FAIL: add black-box tests. The per-file table above lists the uncovered lines."
    exit 1
fi
