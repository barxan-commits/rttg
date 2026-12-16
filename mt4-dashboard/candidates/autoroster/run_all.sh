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
run engine_audit node "$HERE/engine/test_audit.mjs"
run recovery_validator node "$HERE/tests/recovery/test_validate_recovery.mjs"
run exporter "$PWSH" -NoProfile -File "$HERE/producer/Test-SavedRoster.ps1"
run sync_hook "$PWSH" -NoProfile -File "$HERE/sync/Test-SyncHook.ps1"
run sidecar "$PWSH" -NoProfile -File "$HERE/builder/Test-RosterSidecar.ps1" -KeepOutput "$TMP/dash"
run pipeline node "$HERE/engine/test_pipeline.mjs" "$TMP/dash" "$PWSH" "$HERE/builder/Roster-Sidecar.ps1" "$TMP"
run patcher bash "$HERE/sync/test_patcher.sh" "$PWSH" "$HERE" "$HERE/../../tools"
run label_guard "$PWSH" -NoProfile -File "$HERE/sync/Test-LabelGuard.ps1"
run open_records "$PWSH" -NoProfile -File "$HERE/builder/Test-OpenRecords.ps1"
mkdir -p "$TMP/beq/base" "$TMP/beq/roster" && cp "$HERE/../../Build-DashboardData.ps1" "$TMP/beq/base/" && python3 -I "$HERE/builder/make_builder.py" "$TMP/beq/base/Build-DashboardData.ps1" "$TMP/beq/roster/Build-DashboardData.ps1" --any-base > /dev/null && cp "$HERE/builder/Roster-Sidecar.ps1" "$TMP/beq/roster/" && run builder_equiv bash "$HERE/builder/test_builder_equiv.sh" "$PWSH" "$TMP/beq/base/Build-DashboardData.ps1" "$TMP/beq/roster/Build-DashboardData.ps1" "$HERE/../../Compare-DashboardOutputs.ps1" "$HERE/../../tools/make_sample_data.py" "$TMP/beq_work"
run page_build bash "$HERE/patches/build_autoroster.sh" "$HERE/../reliability/index.html" "$TMP/index.html"
run page_syntax node "$HERE/page/syntax_check.mjs" "$HERE/page/autoroster_page.js" "$HERE/engine/roster_engine.js"
if [ -n "${ZIP_DIR:-}" ]; then run challenge_reference_consumer node "$HERE/challenge/challenge_codex.mjs" "$ZIP_DIR"; fi
if [ -n "${ZIP_DIR:-}" ] && [ -f "$ZIP_DIR/regressions.cjs" ]; then run audit_baseline_on_candidate node "$ZIP_DIR/regressions.cjs" "$HERE/index.html" || true; fi
rm -rf "$TMP"
exit $status
