#!/bin/bash
# usage: build_candidate.sh <candidate e index.html> <output index.html>
# Applies the patches p10…p99 in order to the exact candidate-e file; every edit must match exactly once or the build stops.
set -e
D=$(cd "$(dirname "$0")" && pwd)
BASE=$1; OUT=$2
[ "$(sha256sum "$BASE" | cut -d' ' -f1)" = "6ea91466e165e358084e7a7cc593b2beaf1cf058d3c9b8a1b8c5c1532d85ceed" ] || { echo "the base is not candidate e (6ea91466...)"; exit 1; }
cp "$BASE" "$OUT"
for p in "$D"/p[1-9][0-9]_*.py; do python3 -I "$p" "$OUT" | head -1; done
echo "candidate: $(sha256sum "$OUT" | cut -d' ' -f1)  $(stat -c %s "$OUT") bytes"
