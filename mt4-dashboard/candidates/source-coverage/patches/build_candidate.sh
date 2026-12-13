#!/bin/bash
# usage: build_candidate.sh <base index.html (build d)> <output index.html>
# Applies the patches in order to the exact base file; every edit must match exactly once or the build stops.
set -e
D=$(cd "$(dirname "$0")" && pwd)
BASE=$1; OUT=$2
[ "$(sha256sum "$BASE" | cut -d' ' -f1)" = "fc8a864dce44ecc71f0ffbc4e9e90277152de4d98d26bc579848f0a684d5f83e" ] || { echo "the base is not build d (fc8a864d...)"; exit 1; }
cp "$BASE" "$OUT"
for p in "$D"/p0*.py; do python3 -I "$p" "$OUT" | head -1; done
echo "candidate: $(sha256sum "$OUT" | cut -d' ' -f1)  $(stat -c %s "$OUT") bytes"
