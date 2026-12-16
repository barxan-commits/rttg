#!/bin/bash
# Runs every test of the automatic-roster candidate that needs no browser. Usage: PWSH=/path/to/pwsh [ZIP_DIR=/path/to/extracted/reference/package] ./run_all.sh [results dir]
# Nothing outside the scratch folders created below is read or written; the sources are synthetic.
set -u
HERE=$(cd "$(dirname "$0")" && pwd)
PWSH=${PWSH:-pwsh}
OUT=${1:-$HERE/results}
TMP=$(mktemp -d)
mkdir -p "$OUT"
status=0
run() { local name=$1; shift; echo "== $name"; if "$@" > "$OUT/$name.log" 2>&1; then tail -n 1 "$OUT/$name.log"; else echo "FAILED (see $OUT/$name.log)"; tail -n 3 "$OUT/$name.log"; status=1; fi; }
run engine node "$HERE/engine/test_engine.mjs"
run exporter "$PWSH" -NoProfile -File "$HERE/producer/Test-SavedRoster.ps1"
run sync_hook "$PWSH" -NoProfile -File "$HERE/sync/Test-SyncHook.ps1"
run sidecar "$PWSH" -NoProfile -File "$HERE/builder/Test-RosterSidecar.ps1" -KeepOutput "$TMP/dash"
run pipeline node "$HERE/engine/test_pipeline.mjs" "$TMP/dash" "$PWSH" "$HERE/builder/Roster-Sidecar.ps1" "$TMP"
if [ -n "${ZIP_DIR:-}" ]; then run challenge_reference_consumer node "$HERE/challenge/challenge_codex.mjs" "$ZIP_DIR"; fi
rm -rf "$TMP"
exit $status
