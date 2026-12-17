#!/bin/bash
# Browser tests of the automatic-roster candidate (headless Chromium through Playwright). Synthetic data only, plus two optional real-generation checks.
# usage: PLAYWRIGHT_PATH=<playwright package folder or index.mjs> [BROWSER_PATH=<browser program>] [BASE_PAGE=<v161-f index.html, for the differential>] ./run_browser.sh <page.html> [results dir] [real generation 1 (oldest)] [real generation 2] [real generation 3 ...]
# One browser job at a time (a real generation needs about 10 GB of memory in the browser). On Windows run the same commands from PowerShell: every script takes plain paths and builds its own file URLs.
set -u
HERE=$(cd "$(dirname "$0")" && pwd)
PAGE=${1:?usage: run_browser.sh <page.html> [results dir] [older generation] [newer generation]}
OUT=${2:-$HERE/results}; GENS=("${@:3}")
mkdir -p "$OUT"; status=0
run() { local name=$1; shift; echo "== $name"; if "$@" > "$OUT/$name.log" 2>&1; then echo "$(grep -c '^PASS' "$OUT/$name.log") PASS, $(grep -c '^FAIL' "$OUT/$name.log") FAIL"; else echo "FAILED (see $OUT/$name.log)"; tail -n 3 "$OUT/$name.log"; status=1; fi; }
run page_audit node "$HERE/tests/page/page_audit.mjs" "$PAGE" "$OUT/page_audit_work" "$OUT/page_audit.json"
run tabs_selftest node "$HERE/tests/page/tabs_selftest.mjs" "$PAGE" "$OUT/tabs_selftest_work"
run sync_clock node "$HERE/tools/check_sync_clock.mjs" "$PAGE" "$HERE/tests/fixtures/sync_clock_fixture.txt"
run sync_clock_switch_off node "$HERE/tools/check_sync_clock.mjs" "$PAGE" "$HERE/tests/fixtures/sync_clock_fixture.txt" --switch-off
if [ ${#GENS[@]} -ge 2 ]; then NEWER=${GENS[${#GENS[@]}-1]}
  # a replay generation whose manifest pins another index than the one in the folder would make every "switch on" run look like "switch off": refuse it before anything runs
  for g in "${GENS[@]}"; do python3 -I "$HERE/tools/check_replay_gen.py" "$g" > "$OUT/replay_gen_$(basename "$g").log" 2>&1 || { echo "FAILED: $g is not a consistent generation (see $OUT/replay_gen_$(basename "$g").log)"; status=1; }; done
  run real_generations node "$HERE/tests/page/real_generations.mjs" "$PAGE" "$OUT/real_generations.json" "${GENS[@]}"
  run history_on node "$HERE/tools/check_history_immutable.mjs" "$PAGE" "$NEWER" "$OUT/history_on.json"
  run history_off node "$HERE/tools/check_history_immutable.mjs" "$PAGE" "$NEWER" "$OUT/history_off.json" --switch-off
  run history_compare node "$HERE/tools/compare_history.mjs" "$OUT/history_on.json" "$OUT/history_off.json"
  # headline numbers, the four charts and every grouping tab (all modes, eight filter selections) against a ticket ledger built from the raw files; the state probe prints activity, coverage, floating P/L, unresolved and held-stream figures separately
  run tabs_on node "$HERE/tools/tabs_collect.mjs" "$PAGE" "$NEWER" "$OUT/tabs_on.json"
  run tabs_on_check python3 -I "$HERE/tools/tabs_check.py" "$OUT/tabs_on.json" "$NEWER/files"
  run tabs_off node "$HERE/tools/tabs_collect.mjs" "$PAGE" "$NEWER" "$OUT/tabs_off.json" --switch-off
  run tabs_off_check python3 -I "$HERE/tools/tabs_check.py" "$OUT/tabs_off.json" "$NEWER/files"
  if [ -n "${BASE_PAGE:-}" ]; then
    run tabs_base node "$HERE/tools/tabs_collect.mjs" "$BASE_PAGE" "$NEWER" "$OUT/tabs_base.json"
    run tabs_diff_on python3 -I "$HERE/tools/tabs_check.py" --diff "$OUT/tabs_base.json" "$OUT/tabs_on.json" v161-f this-page-on
    run tabs_diff_off python3 -I "$HERE/tools/tabs_check.py" --diff "$OUT/tabs_base.json" "$OUT/tabs_off.json" v161-f this-page-off
  fi
  run state_probe_on node "$HERE/tools/probe_state.mjs" "$PAGE" "$NEWER" "$OUT/state_on.json"
  run state_probe_off node "$HERE/tools/probe_state.mjs" "$PAGE" "$NEWER" "$OUT/state_off.json" --switch-off
fi
exit $status
