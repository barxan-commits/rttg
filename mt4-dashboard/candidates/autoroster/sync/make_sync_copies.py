#!/usr/bin/env python3
"""Build the isolated, additive copies of the HOME v3.6 and VPS v3.7 sync scripts: UTC stamps in the status files and the AutoRoster hook (off by default).
Usage: make_sync_copies.py <tools dir with the originals> <output dir>.  Every edit is an exact, once-only insertion; nothing is removed or changed."""
import sys, hashlib, os
src, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
HOOK = (
"# ---- AutoRoster (private staging; OFF unless $RosterHookEnabled is $true): read-only scan of the SAVED profile of the installations listed in ----\r\n"
"# ---- ROSTER_ENROLLED.txt. It publishes sanitized snapshots under <terminal>\\Roster and never changes MT4, a schedule or the files above. ----\r\n"
"$rosterLine = ''\r\n"
"if ($RosterHookEnabled) {\r\n"
"    try {\r\n"
"        $rosterHook = Join-Path $PSScriptRoot 'Roster-SyncHook.ps1'\r\n"
"        if (Test-Path -LiteralPath $rosterHook) { . $rosterHook; $rosterLine = Invoke-RosterHook -Active $active -AccountMap $AccountMap -ProjectRoot $projectRoot -Profile $MachineLabel -HookRoot $PSScriptRoot }\r\n"
"        else { $rosterLine = 'roster hook: Roster-SyncHook.ps1 not found next to this script' }\r\n"
"    } catch { $rosterLine = 'roster hook error (the sync was not affected): ' + $_.Exception.Message }\r\n"
"    Write-Output $rosterLine\r\n"
"}\r\n\r\n")
SWITCH = (
"# AutoRoster (private staging): when $true the sync also scans the saved profile of the enrolled installations (Roster-SyncHook.ps1, Export-SavedRoster.ps1,\r\n"
"# ROSTER_ENROLLED.txt next to this script). $false = this script behaves exactly like the version it was copied from, apart from the UTC lines in its status files.\r\n"
"$RosterHookEnabled = $false\r\n")
GUARD = (
"        # AutoRoster (private staging): files of this account exist in GPT_REPORTS but the label of the account map selects none of them (the label must be the one the collector writes into its file names).\r\n"
"        # Nothing is copied by guessing and the mask is not widened: the status says so and the dashboard shows the account as not syncing.\r\n"
"        $labelSeen = @(Get-ChildItem -LiteralPath $quantPath -File -ErrorAction SilentlyContinue | Where-Object { $_.Name -like \"*_${acct}_Quant*\" -and $_.Extension -ne '.tmp' })\r\n"
"        if ($labelSeen.Count -gt 0 -and @($labelSeen | Where-Object { $_.Name -like $quantPattern }).Count -eq 0) { $labelMismatch = \"LABEL MISMATCH: $($labelSeen.Count) collector file(s) of account $acct exist in GPT_REPORTS but none matches the label '$logical' (mask $quantPattern); first: $($labelSeen[0].Name). Nothing was copied for this account.\" }\r\n")
UTC = "'yyyy-MM-ddTHH:mm:ssZ',[Globalization.CultureInfo]::InvariantCulture"
def edits(profile):
    ver = {'HOME': "$SyncVersion        = 'MT4-T-AUTOID-3.6-HOME-QUANT'\r\n", 'VPS': "$SyncVersion        = 'MT4-T-AUTOID-3.7-VPS-QUANT'\r\n"}[profile]
    mapold = {'HOME': "$mapLines = @('MT4_Terminals AUTO-ID map (HOME profile only)', \"Updated=$((Get-Date).ToString('yyyy-MM-dd HH:mm:ss'))\", '')\r\n",
              'VPS': "$mapLines = @('MT4_Terminals AUTO-ID map (VPS profile only)', \"Updated=$((Get-Date).ToString('yyyy-MM-dd HH:mm:ss'))\", '')\r\n"}[profile]
    mapnew = mapold + "$mapLines = @($mapLines[0], $mapLines[1], \"UpdatedUtc=$((Get-Date).ToUniversalTime().ToString(%s))\", $mapLines[2])\r\n" % UTC
    guard_block = (
        "        foreach ($f in (Get-ChildItem -LiteralPath $quantPath -File -ErrorAction SilentlyContinue |\r\n"
        "                         Where-Object { $_.Name -like $quantPattern -and $_.Extension -ne '.tmp' })) {\r\n"
        "            $results += Copy-Verified $f.FullName (Join-Path (Join-Path $destRoot 'Reports') $f.Name)\r\n"
        "        }\r\n")
    return [
        (ver, ver + SWITCH),
        ("    $results = @()\r\n    $script:cutLogs = @()\r\n", "    $results = @()\r\n    $script:cutLogs = @()\r\n    $labelMismatch = ''\r\n"),
        (guard_block, guard_block + GUARD),
        ("    $collectorProblem = $false\r\n", "    $collectorProblem = $false\r\n    if ($labelMismatch) { $lines += $labelMismatch; $collectorProblem = $true }\r\n"),
        ("    $lines += if ($bad.Count -ne 0)   {'STATUS: COPY SIZE MISMATCH'}\r\n", "    $lines += if ($labelMismatch)      {'STATUS: LABEL MISMATCH - NO FILES COPIED'}\r\n              elseif ($bad.Count -ne 0)   {'STATUS: COPY SIZE MISMATCH'}\r\n"),
        ("    $allStatus += \"$logical account=$acct hash=$($active[$acct].Hash) copied=$(@($results).Count) mismatches=$($bad.Count)\"\r\n",
         "    $allStatus += \"$logical account=$acct hash=$($active[$acct].Hash) copied=$(@($results).Count) mismatches=$($bad.Count) labelmismatch=$(if ($labelMismatch) { 1 } else { 0 })\"\r\n"),
        ("            \"Run started: $($runStart.ToString('yyyy-MM-dd HH:mm:ss'))\",\r\n            'STATUS: SOURCE NOT DISCOVERED',",
         "            \"Run started: $($runStart.ToString('yyyy-MM-dd HH:mm:ss'))\",\r\n            \"Run started UTC: $($runStart.ToUniversalTime().ToString(%s))\",\r\n            \"Sync profile: $MachineLabel\",\r\n            'STATUS: SOURCE NOT DISCOVERED'," % UTC),
        ("        \"Run started: $($runStart.ToString('yyyy-MM-dd HH:mm:ss'))\",\r\n        \"Run finished: $((Get-Date).ToString('yyyy-MM-dd HH:mm:ss'))\",\r\n",
         "        \"Run started: $($runStart.ToString('yyyy-MM-dd HH:mm:ss'))\",\r\n        \"Run started UTC: $($runStart.ToUniversalTime().ToString(%s))\",\r\n        \"Run finished: $((Get-Date).ToString('yyyy-MM-dd HH:mm:ss'))\",\r\n        \"Run finished UTC: $((Get-Date).ToUniversalTime().ToString(%s))\",\r\n" % (UTC, UTC)),
        ("    \"Run: $((Get-Date).ToString('yyyy-MM-dd HH:mm:ss'))\",\r\n    \"Project: $projectRoot\",\r\n",
         "    \"Run: $((Get-Date).ToString('yyyy-MM-dd HH:mm:ss'))\",\r\n    \"Run UTC: $((Get-Date).ToUniversalTime().ToString(%s))\",\r\n    \"Project: $projectRoot\",\r\n" % UTC),
        (mapold, mapnew),
        ("# Project-wide heartbeat / identity map for remote diagnosis.\r\n", HOOK + "# Project-wide heartbeat / identity map for remote diagnosis.\r\n"),
    ]
for profile, name, outname in (('HOME', 'HOME-SyncToDrive_v36.ps1', 'HOME-SyncToDrive_v36.autoroster.ps1'), ('VPS', 'VPS-SyncToDrive_v37.ps1', 'VPS-SyncToDrive_v37.autoroster.ps1')):
    raw = open(os.path.join(src, name), 'rb').read()
    bom = raw.startswith(b'\xef\xbb\xbf')
    text = raw[3:].decode('utf-8') if bom else raw.decode('utf-8')
    base_sha = hashlib.sha256(raw).hexdigest()
    for old, new in edits(profile):
        assert text.count(old) == 1, (name, text.count(old), old[:70])
        text = text.replace(old, new)
    data = (b'\xef\xbb\xbf' if bom else b'') + text.encode('utf-8')
    open(os.path.join(out, outname), 'wb').write(data)
    print(outname, 'base', name, base_sha, 'new', hashlib.sha256(data).hexdigest(), len(data))
