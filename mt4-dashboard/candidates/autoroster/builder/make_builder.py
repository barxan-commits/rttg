#!/usr/bin/env python3
"""Adds the roster sidecar step and the open-selection records to the staged builder (d7e33ec0...). Additive: 34 added lines, and two existing lines of the C# open-snapshot reader get extra statements appended on the same line; nothing is removed.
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
OPEN_PS = L(
 "# AutoRoster (private staging): the open snapshot the build SELECTED for every account, flat accounts included (a valid #END with zero rows is an explicit zero, not a missing file).",
 "# Only with the roster switch, and only when this builder has the open-snapshot selection (the staged builder); nothing else in the output changes.",
 "if ($rosterBlock) {",
 "  try {",
 "    $selField = [Mt4DashV2.Builder].GetField('OpenSelected')",
 "    if ($selField) {",
 "      $selRecs = @($selField.GetValue($null) | ForEach-Object { [ordered]@{ account = $_[0]; machine = $_[1]; terminal = $_[2]; file = $_[3]; collector = $_[4]; runId = $_[5]; written = $_[6]; rows = [int]$_[7]; trailer = ($_[8] -eq '1'); status = $(if ([int]$_[7] -eq 0) { 'flat' } else { 'positions' }) } })",
 "      if ($selRecs.Count) { $manifest['open'] = [ordered]@{ schema = 'mt4.open.selection.v1'; accounts = $selRecs.Count; flat = @($selRecs | Where-Object { $_.status -eq 'flat' }).Count; records = $selRecs } }",
 "    }",
 "  } catch { $manifest['open'] = [ordered]@{ schema = 'mt4.open.selection.v1'; error = 'open selection records failed: ' + $_.Exception.Message } }",
 "}")
JSON_ANCHOR = '$json = $manifest | ConvertTo-Json -Depth 4' + nl
JSON_NEW = L('if ($rosterBlock) { $manifest[\'roster\'] = $rosterBlock }') + OPEN_PS + JSON_ANCHOR
for old in (PARAM_OLD, BLOCK_ANCHOR, JSON_ANCHOR):
    assert text.count(old) == 1, old
text = text.replace(PARAM_OLD, PARAM_NEW).replace(BLOCK_ANCHOR, BLOCK + BLOCK_ANCHOR).replace(JSON_ANCHOR, JSON_NEW)
# the open-snapshot selection records (C#): only where the builder has the selection of the staged builder; a builder without it is left alone
CS_EDITS = [
 (L('      internal string Account, FileName;', '      internal DateTime At;', '      internal bool HasTrailer;'),
  L('      internal string Account, FileName;', '      internal string Run = "", Tag = "", Machine = "", Terminal = "";   // AutoRoster: what the manifest says about the selected snapshot', '      internal DateTime At;', '      internal bool HasTrailer;')),
 ('      snap.Account = id.Groups[1].Value; snap.FileName = name;' + nl,
  '      snap.Account = id.Groups[1].Value; snap.FileName = name; snap.Tag = tag;' + nl +
  '      { Match nm = Regex.Match(name, @"^([^_]+)_(.+)_" + snap.Account + @"(?:_QuantV[0-9]+)?_open_now\\.csv$", RegexOptions.IgnoreCase); if (nm.Success) { snap.Machine = nm.Groups[1].Value; snap.Terminal = nm.Groups[2].Value; } }' + nl),
 ('            snap.HasTrailer = true;' + nl, '            snap.HasTrailer = true; snap.Run = r[4];' + nl),
 ('    public static List<string[]> SelectOpen(string[] files) {' + nl,
  '    // AutoRoster: one record per account for the snapshot the build selected (flat accounts included): account, machine, terminal, file, collector tag, run id, written, rows, trailer 1/0' + nl +
  '    public static List<string[]> OpenSelected = new List<string[]>();' + nl +
  '    public static List<string[]> SelectOpen(string[] files) {' + nl + '      OpenSelected.Clear();' + nl),
 ('        all.AddRange(s.Rows);' + nl,
  '        all.AddRange(s.Rows);' + nl +
  '        OpenSelected.Add(new string[] { s.Account, s.Machine, s.Terminal, s.FileName, s.Tag, s.Run, s.At.ToString("yyyy.MM.dd HH:mm:ss", CultureInfo.InvariantCulture), s.Rows.Count.ToString(CultureInfo.InvariantCulture), s.HasTrailer ? "1" : "0" });' + nl),
]
applied = 0
if all(text.count(o) == 1 for o, _ in CS_EDITS):
    for o, n in CS_EDITS: text = text.replace(o, n)
    applied = len(CS_EDITS)
print('open selection records:', 'added to the C# open section (%d edits)' % applied if applied else 'not applicable to this builder base (no open-snapshot selection)')
data = (b'\xef\xbb\xbf' if bom else b'') + text.encode('utf-8')
open(out, 'wb').write(data)
print(out, hashlib.sha256(data).hexdigest(), len(data))
