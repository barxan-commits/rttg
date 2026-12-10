#!/bin/bash
# usage: staging_run_release.sh <page.html> <gen_dir> <out_root> <roster_json> <case>...     cases: base | cut | from | narrow
# Independent ledger + the four-surface collection on a REAL generation read through the page's own Drive loader + release_table.py, one case after the other
# (a page load of a 688k-trade generation needs several GB, so the cases run sequentially). One line per step is appended to <out_root>/progress.log.
PAGE=$1; GEN=$2; OUT=$3; ROSTER=$4; shift 4
V=$(cd "$(dirname "$0")" && pwd)
if [ -z "$PLAYWRIGHT_PATH" ] && [ -f /opt/node22/lib/node_modules/playwright/index.mjs ]; then export PLAYWRIGHT_PATH=/opt/node22/lib/node_modules/playwright/index.mjs; fi
for CASE in "$@"; do
  case $CASE in
    base)   CD=""; CT=""; FR=""; LC=""; LF="";;
    cut)    CD="2026-12-09"; CT="21:11:00"; FR=""; LC="2026.12.09 21:11:00"; LF="";;      # masters that close after the cutoff leave their copies "awaiting master close"
    from)   CD=""; CT=""; FR="2026-12-01"; LC=""; LF="2026.12.01 00:00:00";;
    narrow) CD=""; CT=""; FR="2026-12-09"; LC=""; LF="2026.12.09 00:00:00";;            # most routes have no order in the window: idle rows
    *) echo "unknown case $CASE" >&2; continue;;
  esac
  mkdir -p "$OUT/$CASE"
  echo "$(date -u +%H:%M:%S) $CASE ledger start" >> "$OUT/progress.log"
  python3 -I $V/ledger2.py "$GEN/files" "$ROSTER" "$OUT/$CASE/ledger2.json" "$LC" "$LF" > "$OUT/$CASE/ledger.log" 2>&1 || { echo "$(date -u +%H:%M:%S) $CASE LEDGER FAILED" >> "$OUT/progress.log"; continue; }
  timeout 1500 node $V/staging_release.mjs "$PAGE" "$GEN" "$OUT/$CASE" "$CD" "$CT" "$FR" > "$OUT/$CASE/collect.log" 2>&1 || { echo "$(date -u +%H:%M:%S) $CASE COLLECT FAILED (see collect.log)" >> "$OUT/progress.log"; continue; }
  python3 -I $V/release_table.py "$OUT/$CASE" "$OUT/$CASE/ledger2.json" "$ROSTER" > "$OUT/$CASE/table.log" 2>&1; RC=$?
  echo "$(date -u +%H:%M:%S) $CASE table rc=$RC: $(head -1 "$OUT/$CASE/table.log")" >> "$OUT/progress.log"
done
echo "$(date -u +%H:%M:%S) ALL DONE" >> "$OUT/progress.log"
