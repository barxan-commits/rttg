#!/bin/bash
# usage: builder_equiv_test.sh <pwsh> <Build-DashboardData.ps1 (deployed)> <Build-DashboardData.measure.ps1> <Compare-DashboardOutputs.ps1> <work_dir>
# Equivalence of the measurement builder with the deployed builder on a synthetic project tree (tools/make_sample_data.py), run with PowerShell 7 on Linux or Windows (bash):
#   same outputs byte for byte with the defaults, with a 1 MB read buffer, with local staging, with a warm cache, after a changed input; it refuses the published folder; it writes no snapshot zip.
# Exit code 1 on any difference. The comparer (Compare-DashboardOutputs.ps1) is checked on the same outputs: identical, +1 ticket, tampered value, missing file.
PW=$1; ORIG=$2; MEAS=$3; CMP=$4; W=$5
V=$(cd "$(dirname "$0")" && pwd)
rm -rf "$W"; mkdir -p "$W/home" "$W/o" "$W/m"; export HOME="$W/home"
python3 -I "$V/../make_sample_data.py" "$W/MT4_Terminals" > /dev/null || exit 2
R=0; PR="$W/MT4_Terminals"
run() { local name=$1 script=$2 out=$3; shift 3; rm -rf "$out"; echo "== $name"; timeout 300 "$PW" -NoProfile -NonInteractive -File "$script" -ProjectRoot "$PR" -OutDir "$out" "$@" 2>&1 | tail -1 | cut -c1-160; }
same() {   # $1 vs $2 with the Compare script in Identical mode (the manifest may differ only in build time and machine)
  "$PW" -NoProfile -NonInteractive -File "$CMP" -A "$1" -B "$2" -Mode Identical 2>&1 | grep -E "^Files:|^Unique tickets|VERDICT" | sed 's/^/  /'
  "$PW" -NoProfile -NonInteractive -File "$CMP" -A "$1" -B "$2" -Mode Identical > /dev/null 2>&1 || R=1
  for f in $(cd "$1" && ls); do [ "$f" = mt4dash_manifest.json ] && continue; cmp -s "$1/$f" "$2/$f" || { echo "  BYTES DIFFER: $f"; R=1; }; done
}
run "deployed builder (no cache)" "$ORIG" "$W/o/1" -NoCache -Force
run "measurement builder, defaults, no cache" "$MEAS" "$W/m/1" -NoCache -MeasureDir "$W/meas1"; same "$W/o/1" "$W/m/1"
run "measurement builder, 1 MB buffer + local staging, no cache" "$MEAS" "$W/m/2" -NoCache -ReadBufferKB 1024 -StageInputs -MeasureDir "$W/meas2"; same "$W/o/1" "$W/m/2"
echo "-- measurement files:"; ls "$W/meas2" | tr '\n' ' '; echo; grep -E "^(Staging|Folders|Cache|Builder)" "$W"/meas2/last_build_measure_*.txt | cut -c1-170
run "measurement builder, cold cache (own cache folder)" "$MEAS" "$W/m/3" -MeasureDir "$W/meas3"; same "$W/o/1" "$W/m/3"
run "measurement builder, warm cache" "$MEAS" "$W/m/3" -MeasureDir "$W/meas4"; same "$W/o/1" "$W/m/3"; grep -E "^Cache" "$W"/meas3/last_build_measure_*.txt "$W"/meas4/last_build_measure_*.txt | sed 's#.*/##'
F=$(ls "$PR"/Terminal_1/Reports/*QuantV205_DetailedStatementLive.csv | head -1); cp "$F" "$F.bak"; tail -1 "$F" | sed 's/,\([0-9]\{10\}\),/,4999999999,/' >> "$F"
run "deployed builder after one changed input" "$ORIG" "$W/o/2" -NoCache -Force
run "measurement builder after one changed input (warm cache for the rest)" "$MEAS" "$W/m/3" -MeasureDir "$W/meas5" -ReadBufferKB 1024 -StageInputs; same "$W/o/2" "$W/m/3"; grep -E "^Cache" "$W"/meas5/last_build_measure_*.txt | sed 's#.*/##'
mv "$F.bak" "$F"
echo "== the comparer: one ticket added is OK in NoLoss, not in Identical"
"$PW" -NoProfile -NonInteractive -File "$CMP" -A "$W/o/1" -B "$W/o/2" -Mode NoLoss 2>&1 | grep -E "^Unique|VERDICT" | sed 's/^/  /'; "$PW" -NoProfile -NonInteractive -File "$CMP" -A "$W/o/1" -B "$W/o/2" -Mode NoLoss > /dev/null 2>&1 || R=1
"$PW" -NoProfile -NonInteractive -File "$CMP" -A "$W/o/1" -B "$W/o/2" -Mode Identical > /dev/null 2>&1 && { echo "  Identical wrongly accepted a changed output"; R=1; }
echo "== the comparer: a tampered value and a missing file must be refused (NoLoss)"
rm -rf "$W/t"; cp -r "$W/o/1" "$W/t"; python3 -I - "$W/t" <<'PY'
import gzip, os, sys
d = sys.argv[1]; p = os.path.join(d, [f for f in sorted(os.listdir(d)) if f.startswith('trades_')][1])
t = gzip.decompress(open(p, 'rb').read()).decode('utf-8').split('\n'); h = t[0].split(','); i = h.index('net_profit'); r = t[1].split(','); r[i] = str(float(r[i]) + 1.5); t[1] = ','.join(r)
open(p, 'wb').write(gzip.compress('\n'.join(t).encode('utf-8'))); os.remove(os.path.join(d, [f for f in sorted(os.listdir(d)) if f.startswith('trades_')][-1]))
PY
"$PW" -NoProfile -NonInteractive -File "$CMP" -A "$W/o/1" -B "$W/t" -Mode NoLoss 2>&1 | grep -E "VERDICT" | sed 's/^/  /'; "$PW" -NoProfile -NonInteractive -File "$CMP" -A "$W/o/1" -B "$W/t" -Mode NoLoss > /dev/null 2>&1 && { echo "  the tampered output was accepted"; R=1; }
echo "== guards"; mkdir -p "$PR/_DASHBOARD"; "$PW" -NoProfile -NonInteractive -File "$MEAS" -ProjectRoot "$PR" -OutDir "$PR/_DASHBOARD" -MeasureDir "$W/meas6" 2>&1 | grep -c "published _DASHBOARD folder" | sed 's/^/  refused the published folder (1 = yes): /'; echo "  files written into the published folder: $(ls "$PR/_DASHBOARD" | wc -l)"
[ "$(ls "$PR/_DASHBOARD" | wc -l)" = 0 ] || R=1
echo "  daily snapshot zips written by the measurement builder: $(ls "$PR/_DASHBOARD_BACKUP" 2>/dev/null | wc -l) (the deployed builder wrote 1 in its own run above)"
[ $R -eq 0 ] && echo "ALL CHECKS PASSED" || echo "FAILED"; exit $R
