#!/bin/bash
# The four-surface release check of ONE page on ONE generation (Feed / Faders table, Roster cards, Compare panel, saved Excel incl. ticket membership of every route, collected through the page's own code),
# then the table against the independent ledger of that generation. One browser job at a time (a real generation needs several GB in the browser). Linux / macOS / WSL / Git Bash; on Windows run the two commands inside it from PowerShell.
# usage:  PLAYWRIGHT_PATH=<folder of the playwright package or its index.mjs> run_four_surface.sh <out dir> <page.html> <generation dir> <on|off> <ledger2.json> [roster json]
#   <generation dir>  holds connector_listing.json and files/ (a frozen real generation, or a replay variant made by make_gen_roster.py)
#   on | off          the automatic-roster switch of the page under test (off: tools/switch_off.js is injected before the page starts)
#   <ledger2.json>    python3 -I ../../../tools/verify/ledger2.py <generation dir>/files <roster json> <ledger2.json>   (computed from the raw files by code that shares nothing with the page)
#   [roster json]     the roster the checker expects "configured" routes from: ../../../tools/verify/roster_src.json (default, the embedded research roster) or the output of overlay_roster_src.py (research roster + the dated evidence)
HERE=$(cd "$(dirname "$0")" && pwd); V="$HERE/../../../tools/verify"
OUT=${1:?out dir}; PAGE=${2:?page.html}; GEN=${3:?generation dir}; SW=${4:?on|off}; LEDGER=${5:?ledger2.json}; ROSTER=${6:-$V/roster_src.json}
export STAGE_PAGING=${STAGE_PAGING:-recorded}
[ "$SW" = off ] && export STAGE_INIT_SCRIPT="$HERE/switch_off.js"
rm -rf "$OUT"; mkdir -p "$OUT"
timeout 2400 node "$V/staging_release.mjs" "$PAGE" "$GEN" "$OUT" "" "" "" > "$OUT/collect.log" 2>&1 || { echo "collection failed (see $OUT/collect.log)"; exit 1; }
python3 -I "$V/release_table.py" "$OUT" "$LEDGER" "$ROSTER" > "$OUT/table.log" 2>&1; rc=$?
head -12 "$OUT/table.log"; exit $rc
