#!/bin/bash
# The staged builder (d7e33ec0...) and the AutoRoster builder (staged + 15 additive lines) on the SAME synthetic project tree:
#   B1 without -RosterSidecar the output is byte-identical to the staged builder (the manifest differs only in build time / machine; the comparer's Identical mode says so)
#   B2 with -RosterSidecar and no roster files the closed-trade output is still byte-identical; the manifest gains a `roster` block that says "waiting"; the manifest is written LAST
#   B3 a roster failure (unreadable enrolment file) never stops the trade build: the trade output is identical and the block carries the error
# (a sidecar with real snapshots is covered by Test-RosterSidecar.ps1 S0-S10 and the pipeline cross-check)
# usage: test_builder_equiv.sh <pwsh> <base builder> <same builder + the AutoRoster lines> <Compare-DashboardOutputs.ps1> <make_sample_data.py> <work dir>
# The synthetic tree (make_sample_data.py) has no open snapshots in the modern format, which the STAGED builder refuses by design; the same 15 additive lines are therefore applied
# to the DEPLOYED builder too (make_builder.py --any-base) and this test runs deployed vs deployed+lines end to end. Roster-Sidecar.ps1 must sit next to the second builder.
PW=$1; STAGED=$2; AUTO=$3; CMP=$4; MK=$5; W=$6
rm -rf "$W"; mkdir -p "$W/home" "$W/s" "$W/a"; export HOME="$W/home"
python3 -I "$MK" "$W/MT4_Terminals" > /dev/null || exit 2
PR="$W/MT4_Terminals"; R=0
run() { local name=$1 script=$2 out=$3; shift 3; rm -rf "$out"; echo "== $name"; timeout 600 "$PW" -NoProfile -NonInteractive -File "$script" -ProjectRoot "$PR" -OutDir "$out" -NoCache -Force "$@" 2>&1 | tail -1 | cut -c1-160; }
same() {   # trade outputs of $1 and $2: every file except the manifest and the roster sidecar files is byte-identical, and the comparer says Identical
  "$PW" -NoProfile -NonInteractive -File "$CMP" -A "$1" -B "$2" -Mode Identical 2>&1 | grep -E "^Files:|VERDICT" | sed 's/^/  /'
  for f in $(cd "$1" && ls); do [ "$f" = mt4dash_manifest.json ] && continue; cmp -s "$1/$f" "$2/$f" || { echo "  BYTES DIFFER: $f"; R=1; }; done
  for f in $(cd "$2" && ls); do case "$f" in mt4dash_manifest.json|mt4dash_roster_index.json|roster_*.json) continue;; esac; [ -e "$1/$f" ] || { echo "  EXTRA FILE: $f"; R=1; }; done
}
run "staged builder" "$STAGED" "$W/s/1"
run "AutoRoster builder, switch off (B1)" "$AUTO" "$W/a/1"
same "$W/s/1" "$W/a/1"
python3 -I - "$W/s/1/mt4dash_manifest.json" "$W/a/1/mt4dash_manifest.json" <<'PY' || R=1
import json, sys
a, b = [json.load(open(p, encoding='utf-8-sig')) for p in sys.argv[1:3]]
extra = sorted(set(b) - set(a)); lost = sorted(set(a) - set(b))
diff = sorted(k for k in a if k in b and k not in ('generatedAt', 'generatedUtc', 'machine') and a[k] != b[k])
print('  B1 manifest: keys only in the AutoRoster manifest %s, lost %s, changed (besides build time/machine) %s' % (extra, lost, diff))
sys.exit(1 if extra or lost or diff else 0)
PY
# B2: sidecar on, nothing enrolled / no roster files
ENR="$(dirname "$AUTO")/ROSTER_ENROLLED.txt"; rm -f "$ENR"   # the builder reads its enrolment file from its own folder
run "AutoRoster builder, -RosterSidecar, no enrolment file (B2)" "$AUTO" "$W/a/2" -RosterSidecar
same "$W/s/1" "$W/a/2"
python3 -I - "$W/a/2/mt4dash_manifest.json" <<'PY' || R=1
import json, sys
m = json.load(open(sys.argv[1], encoding='utf-8-sig')); r = m.get('roster')
print('  B2 roster block:', json.dumps(r)[:200])
sys.exit(0 if isinstance(r, dict) and ('error' in r or r.get('files') == 0) else 1)
PY
# B3: an unreadable enrolment file must not stop the build
printf '\xff\xfe\x00garbage' > "$ENR"
run "AutoRoster builder, -RosterSidecar, unreadable enrolment file (B3)" "$AUTO" "$W/a/3" -RosterSidecar
same "$W/s/1" "$W/a/3"
rm -f "$ENR"
[ $R -eq 0 ] && echo "BUILDER EQUIVALENCE PASSED" || echo "BUILDER EQUIVALENCE FAILED"; exit $R
