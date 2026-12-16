#!/bin/bash
# usage: build_autoroster.sh <v161-f index.html> <output index.html>
# Applies a01…a09 to the exact v161-f file (SHA-256 44073d82…). Every edit must match exactly once or the build stops. The v161-f file is never modified.
set -e
D=$(cd "$(dirname "$0")" && pwd)
BASE=$1; OUT=$2
[ "$(sha256sum "$BASE" | cut -d' ' -f1)" = "44073d8228068ef62eef7ebb0bc5e0a5f8358c839e3e4bfd8e3ca3b41dba5359" ] || { echo "the base is not v161-f (44073d82...)"; exit 1; }
cp "$BASE" "$OUT"
for p in "$D"/a[0-9][0-9]_*.py; do python3 -I "$p" "$OUT" | head -1; done
echo "candidate: $(sha256sum "$OUT" | cut -d' ' -f1)  $(stat -c %s "$OUT") bytes"
