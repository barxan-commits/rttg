#!/bin/bash
# usage: bench_pairs.sh <pageA.html> <labelA> <pageB.html> <labelB> <gen_dir> <out_dir> [pairs=3] [downloadMs=0] [searchMs=0]
# Paired benchmark: A and B alternate (A1 B1 A2 B2 ...), each in its own fresh browser, one rep each, so a slow minute of the machine hits both. Then the median and the worst of the pairs per condition.
A=$1; LA=$2; B=$3; LB=$4; GEN=$5; OUT=$6; N=${7:-3}; DL=${8:-0}; SE=${9:-0}
V=$(cd "$(dirname "$0")" && pwd); mkdir -p "$OUT"
if [ -z "$PLAYWRIGHT_PATH" ] && [ -f /opt/node22/lib/node_modules/playwright/index.mjs ]; then export PLAYWRIGHT_PATH=/opt/node22/lib/node_modules/playwright/index.mjs; fi
for i in $(seq 1 $N); do
  for X in "$A|$LA" "$B|$LB"; do P=${X%%|*}; L=${X##*|}
    echo "$(date -u +%T) pair $i $L start" >> "$OUT/progress.log"
    node "$V/bench_load.mjs" "$P" "$GEN" "$OUT/${L}_r$i" "${L}_r$i" 1 $DL $SE > "$OUT/${L}_r$i.log" 2>&1
    echo "$(date -u +%T) pair $i $L done rc=$?" >> "$OUT/progress.log"
  done
done
node "$V/bench_aggregate.mjs" "$OUT" "$LA" "$LB" $N > "$OUT/summary.txt" 2>&1
echo "$(date -u +%T) ALL DONE" >> "$OUT/progress.log"
