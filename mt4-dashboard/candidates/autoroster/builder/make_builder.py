#!/usr/bin/env python3
"""Adds the roster sidecar step to the staged builder (d7e33ec0...). Additive only: three insertions, nothing removed or changed.
Usage: make_builder.py <Build-DashboardData.staged.ps1> <output> [--any-base]
--any-base (tests only) skips the hash check so that the SAME additive lines can be applied to the deployed builder, which runs end to end on Linux with the synthetic tree."""
import sys, hashlib
src, out = sys.argv[1], sys.argv[2]
raw = open(src, 'rb').read()
BASE = 'd7e33ec0498149e18b325e03447d4e163ff3bb03e6966c5d60648151805a2afb'
assert '--any-base' in sys.argv or hashlib.sha256(raw).hexdigest() == BASE, 'unexpected base builder: ' + hashlib.sha256(raw).hexdigest()
nl = '\r\n' if b'\r\n' in raw else '\n'
bom = raw.startswith(b'\xef\xbb\xbf')
text = (raw[3:] if bom else raw).decode('utf-8')
def L(*lines): return nl.join(lines) + nl
PARAM_OLD = '  [switch]$Force,' + nl
PARAM_NEW = PARAM_OLD + L(
 '  # AutoRoster (private staging): also write the saved-roster sidecar (mt4dash_roster_index.json + roster_<sha256>.json). Off by default: the output is then unchanged.',
 '  [switch]$RosterSidecar,')
BLOCK_ANCHOR = '$manifest = [ordered]@{' + nl
BLOCK = L(
 '# AutoRoster (private staging): the saved-roster sidecar. Off unless -RosterSidecar or a ROSTER_SIDECAR_ON.txt next to this script, so the output is otherwise unchanged.',
 '# Data first (roster_<sha256>.json, mt4dash_roster_index.json); the manifest below stays last. A failure here is reported in the manifest and never fails the build.',
 '$rosterBlock = $null',
 'if ($RosterSidecar -or ($here -and (Test-Path -LiteralPath (Join-Path $here \'ROSTER_SIDECAR_ON.txt\')))) {',
 '  $rosterNow = $started.ToUniversalTime().ToString(\'yyyy-MM-ddTHH:mm:ssZ\')',
 '  try {',
 '    $rosterScript = if ($here) { Join-Path $here \'Roster-Sidecar.ps1\' } else { \'\' }',
 '    if ($rosterScript -and (Test-Path -LiteralPath $rosterScript)) { . $rosterScript; $rosterBlock = Build-RosterSidecar -ProjectRoot $ProjectRoot -OutDir $OutDir -EnrollFile (Join-Path $here \'ROSTER_ENROLLED.txt\') -Started $started }',
 '    else { $rosterBlock = [ordered]@{ schema = \'mt4.roster.manifest.v1\'; error = \'Roster-Sidecar.ps1 not found next to the builder\'; generatedUtc = $rosterNow } }',
 '  } catch { $rosterBlock = [ordered]@{ schema = \'mt4.roster.manifest.v1\'; error = \'roster sidecar failed: \' + $_.Exception.Message; generatedUtc = $rosterNow } }',
 '  Add-Timing \'roster\'',
 '}')
JSON_ANCHOR = '$json = $manifest | ConvertTo-Json -Depth 4' + nl
JSON_NEW = L('if ($rosterBlock) { $manifest[\'roster\'] = $rosterBlock }') + JSON_ANCHOR
for old in (PARAM_OLD, BLOCK_ANCHOR, JSON_ANCHOR):
    assert text.count(old) == 1, old
text = text.replace(PARAM_OLD, PARAM_NEW).replace(BLOCK_ANCHOR, BLOCK + BLOCK_ANCHOR).replace(JSON_ANCHOR, JSON_NEW)
data = (b'\xef\xbb\xbf' if bom else b'') + text.encode('utf-8')
open(out, 'wb').write(data)
print(out, hashlib.sha256(data).hexdigest(), len(data))
