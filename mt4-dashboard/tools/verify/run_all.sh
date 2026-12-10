#!/bin/bash
# usage: run_all.sh <feed_dir> <page.html> <roster_json> <work_dir>
# Runs the whole verification suite against one build and prints a one-line verdict per step; exit code 1 when any asserting step failed.
#   release harness  : independent ledger vs Feed / Roster cards / Compare / saved Excel for every route, 4 cases (all data, two cutoffs, a period)
#   ranking          : rank_collect.mjs + rank_check.py  (every named sort, the T15 pair, Excel read-back, threshold filters, Compare rows)
#   cross-account    : cross_collect.mjs + cross_compare_check.py  (Compare of routes of two accounts on their common window, window derived from the files)
#   refresh          : refresh_test.mjs  (interrupted / failed refreshes keep the last verified generation with its original source; Drive and offline folder)
#   regressions      : replay / acceptance routes / open sibling / fader analysis / variants / cutoff / loader / baskets / audit / equity / smoke
# The cutoff / period of the release cases are those of the frozen five-account set used for the release report; change them for another data set.
FEED=$1; PAGE=$2; ROSTER=$3; WORK=$4
V=$(cd "$(dirname "$0")" && pwd)
if [ -z "$PLAYWRIGHT_PATH" ] && [ -f /opt/node22/lib/node_modules/playwright/index.mjs ]; then export PLAYWRIGHT_PATH=/opt/node22/lib/node_modules/playwright/index.mjs; fi   # otherwise `playwright` must be resolvable by node
mkdir -p "$WORK"; cd "$WORK" || exit 2
RC=0; step() { printf '%-58s %s\n' "$1" "$2"; }
run_case() {   # name cutDate cutTime fromDate ledgerCut ledgerFrom
  local name="$1" cutd="$2" cutt="$3" from="$4" cut="$5" fromL="$6"; mkdir -p "$name"
  python3 -I "$V/ledger2.py" "$FEED" "$ROSTER" "$name/ledger2.json" "$cut" "$fromL" >/dev/null || { step "release: $name" "LEDGER FAILED"; RC=1; return; }
  timeout 590 node "$V/release_collect.mjs" "$FEED" "$PAGE" "$name" "$cutd" "$cutt" "$from" >"$name/collect.log" 2>&1 || { step "release: $name" "COLLECT FAILED"; RC=1; return; }
  python3 -I "$V/release_table.py" "$name" "$name/ledger2.json" "$ROSTER" >"$name/table.log" 2>&1; local rc=$?
  step "release: $name" "$(head -1 "$name/table.log")"; [ $rc -ne 0 ] && RC=1
}
run_case rel_base "" "" "" "" ""
run_case rel_cut_21_11 2026-12-09 21:11:00 "" "2026.12.09 21:11:00" ""
run_case rel_cut_23_41 2026-12-09 23:41:00 "" "2026.12.09 23:41:00" ""
run_case rel_from_dec01 "" "" 2026-12-01 "" "2026.12.01 00:00:00"
# ranking
python3 -I "$V/ledger2.py" "$FEED" "$ROSTER" rank_ledger.json "" "" >/dev/null
if timeout 590 node "$V/rank_collect.mjs" "$FEED" "$PAGE" rank_run rank_ledger.json >rank_collect.log 2>&1 && python3 -I "$V/rank_check.py" rank_run rank_ledger.json >rank_check.log 2>&1; then step "ranking (8 sorts, T15 pair, Excel, filters)" "$(tail -1 rank_check.log)"; else step "ranking (8 sorts, T15 pair, Excel, filters)" "FAILED: $(tail -3 rank_check.log | tr '\n' ' ')"; RC=1; fi
# cross-account Compare on the common window of the two accounts
if timeout 300 node "$V/cross_collect.mjs" "$FEED" "$PAGE" cross_run >cross_collect.log 2>&1 && python3 -I "$V/cross_compare_check.py" cross_run "$FEED" "$ROSTER" >cross_check.log 2>&1; then step "cross-account Compare (common window)" "$(tail -1 cross_check.log)"; else step "cross-account Compare (common window)" "FAILED: $(grep FAIL cross_check.log | head -2 | cut -c1-200 | tr '\n' ' ')"; RC=1; fi
# refresh
if timeout 500 node "$V/refresh_test.mjs" "$FEED" "$PAGE" >refresh_test.log 2>&1; then step "refresh (Drive + folder, retained generation)" "$(tail -1 refresh_test.log)"; else step "refresh (Drive + folder, retained generation)" "FAILED: $(grep -c FAIL refresh_test.log) failures, see refresh_test.log"; RC=1; fi
# regressions (these print their observations; the page-error flag is the pass/fail here, the observations are compared in the report)
for s in replay_new routes_new open_sibling fa_check variants_sort cutoff_t33; do
  timeout 300 node "$V/dash_eval.mjs" "$FEED" "$PAGE" "$V/$s.js" >"reg_$s.json" 2>&1; if grep -q "PAGE ERRORS" "reg_$s.json" || [ ! -s "reg_$s.json" ]; then step "regression: $s" "PAGE ERRORS / no output"; RC=1; else step "regression: $s" "ran, $(wc -c <"reg_$s.json") bytes of observations (reg_$s.json)"; fi
done
timeout 600 node "$V/loader_test.mjs" "$FEED" "$PAGE" >reg_loader.json 2>&1; step "regression: loader (exploratory scenarios)" "$(grep -c 'PAGE ERRORS' reg_loader.json) page errors; see reg_loader.json"
timeout 300 node "$V/dash_eval.mjs" "$FEED" "$PAGE" "$V/basket_test.js" "48761286_2026-12|48753031_2026-12" >reg_basket.json 2>&1; step "regression: baskets" "$(grep -E 'partialAtMiddle|wholeEqualsFull|cashEqualsSelectedNet' reg_basket.json | tr -d ' \n')"
timeout 300 node "$V/dash_eval.mjs" "$FEED" "$PAGE" "$V/audit_test.js" >reg_audit.json 2>&1; step "regression: audit cache" "$(grep -E 'staleAfterSame|keysDiffer' reg_audit.json | tr -d ' \n')"
timeout 300 node "$V/equity_test.mjs" "$PAGE" >reg_equity.json 2>&1; step "regression: equity drawdown" "$(grep -E 'maxDD|lowerBound' reg_equity.json | tr -d ' \n')"
timeout 400 node "$V/smoke_tabs.mjs" "$FEED" "$PAGE" >smoke.log 2>&1; if tail -1 smoke.log | grep -q "problems: 0 page errors total: 0"; then step "smoke: every tab" "$(tail -1 smoke.log)"; else step "smoke: every tab" "FAILED: $(tail -1 smoke.log)"; RC=1; fi
echo "DONE rc=$RC"; exit $RC
