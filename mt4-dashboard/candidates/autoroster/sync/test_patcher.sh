#!/bin/bash
# The on-site patcher must reproduce the generated copies byte for byte from the two original sync scripts. usage: test_patcher.sh <pwsh> <autoroster dir> <tools dir with the originals>
PWSH=$1; AR=$2; TOOLS=$3; T=$(mktemp -d); rc=0
for P in HOME:HOME-SyncToDrive_v36 VPS:VPS-SyncToDrive_v37; do
  prof=${P%%:*}; base=${P#*:}
  "$PWSH" -NoProfile -File "$AR/sync/Patch-SyncScript.ps1" -Source "$TOOLS/$base.ps1" -Output "$T/$base.autoroster.ps1" -SyncProfile "$prof" > "$T/$prof.log" 2>&1 || { echo "FAIL $prof: patcher exit code $?"; cat "$T/$prof.log"; rc=1; continue; }
  if cmp -s "$T/$base.autoroster.ps1" "$AR/sync/$base.autoroster.ps1"; then echo "PASS $prof: the patched copy is byte-identical to the generated copy ($(sha256sum "$T/$base.autoroster.ps1" | cut -c1-16))"; else echo "FAIL $prof: the patched copy differs from the generated copy"; rc=1; fi
done
rm -rf "$T"; [ $rc = 0 ] && echo "patcher OK"; exit $rc
