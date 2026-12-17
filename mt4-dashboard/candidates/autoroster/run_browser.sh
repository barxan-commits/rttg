#!/bin/bash
# Browser tests of the automatic-roster candidate (headless Chromium through Playwright). Synthetic data only, plus two optional real-generation checks.
# usage: PLAYWRIGHT_PATH=<playwright package folder or index.mjs> [BROWSER_PATH=<browser program>] ./run_browser.sh <page.html> [results dir] [real generation 1 (oldest)] [real generation 2] [real generation 3 ...]
# One browser job at a time (a real generation needs about 10 GB of memory in the browser). On Windows run the same commands from PowerShell: every script takes plain paths and builds its own file URLs.
set -u
HERE=$(cd "$(dirname "$0")" && pwd)
PAGE=${1:?usage: run_browser.sh <page.html> [results dir] [older generation] [newer generation]}
OUT=${2:-$HERE/results}; GENS=("${@:3}")
mkdir -p "$OUT"; status=0
run() { local name=$1; shift; echo "== $name"; if "$@" > "$OUT/$name.log" 2>&1; then echo "$(grep -c '^PASS' "$OUT/$name.log") PASS, $(grep -c '^FAIL' "$OUT/$name.log") FAIL"; else echo "FAILED (see $OUT/$name.log)"; tail -n 3 "$OUT/$name.log"; status=1; fi; }
run page_audit node "$HERE/tests/page/page_audit.mjs" "$PAGE" "$OUT/page_audit_work" "$OUT/page_audit.json"
run sync_clock node "$HERE/tools/check_sync_clock.mjs" "$PAGE" "$HERE/tests/fixtures/sync_clock_fixture.txt"
run sync_clock_switch_off node "$HERE/tools/check_sync_clock.mjs" "$PAGE" "$HERE/tests/fixtures/sync_clock_fixture.txt" --switch-off
if [ ${#GENS[@]} -ge 2 ]; then NEWER=${GENS[${#GENS[@]}-1]}
  run real_generations node "$HERE/tests/page/real_generations.mjs" "$PAGE" "$OUT/real_generations.json" "${GENS[@]}"
  run history_on node "$HERE/tools/check_history_immutable.mjs" "$PAGE" "$NEWER" "$OUT/history_on.json"
  run history_off node "$HERE/tools/check_history_immutable.mjs" "$PAGE" "$NEWER" "$OUT/history_off.json" --switch-off
  run history_compare node "$HERE/tools/compare_history.mjs" "$OUT/history_on.json" "$OUT/history_off.json"
fi
exit $status
