#requires -Version 5.1
<#
Patch-SyncScript.ps1 - writes a PATCHED COPY of a HOME or VPS sync script (never in place) that adds, and only adds:
  * UTC time stamps next to the local ones in the status files the dashboard reads (so two PCs can be compared without guessing a time-zone offset),
  * a LABEL GUARD: when the collector files of an account exist in GPT_REPORTS but the label of the account map selects none of them (a label that is not the one the collector writes into its file names),
    the status says "LABEL MISMATCH - NO FILES COPIED" instead of staying silent. The mask itself is not changed and nothing is copied by guessing,
  * the AutoRoster hook call, which does nothing until $RosterHookEnabled is set to $true.
Every edit is an exact, once-only insertion. An anchor that is not found, or found more than once, is reported and that edit is NOT applied: the deployed script may differ from the repository copy it was written
against (check the report before installing anything). The five edits of the label guard are applied together or not at all. Nothing is removed or changed; the result is parsed with the PowerShell parser before it is written.

  -Check          only report which anchors match; writes nothing
  -Output         where the patched copy is written (must not be the source file)
  -ExpectSha256   the SHA-256 the source file must have (for example the hash printed by Get-FileHash on the deployed script): any other file is refused and nothing is written
  -ReportPath     also write the report (source hash, which known baseline it matches, every anchor and its count, the hash of the output) as JSON
Exit code 0 = every edit applied and the copy parses; 2 = some optional edit was not applied (the copy is still written when the hook edit applied and it parses); 3 = nothing written.
Known baselines (the repository copies): HOME v3.6 and VPS v3.7. A source that matches neither is not an error, but the anchors are then the only guard: read the report.
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Source,
    [string]$Output = '',
    [Parameter(Mandatory)][ValidateSet('HOME', 'VPS')][string]$SyncProfile,
    [string]$ExpectSha256 = '',
    [string]$ReportPath = '',
    [switch]$Check
)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
if (-not (Test-Path -LiteralPath $Source -PathType Leaf)) { throw "Source not found: $Source" }
if (-not $Check) {
    if (-not $Output) { throw 'Give -Output (a new file) or use -Check.' }
    if ([IO.Path]::GetFullPath($Output) -ceq [IO.Path]::GetFullPath($Source)) { throw 'The patched copy must be a different file from the source.' }
}
if ($ExpectSha256 -and $ExpectSha256 -notmatch '^[0-9a-fA-F]{64}$') { throw '-ExpectSha256 must be 64 hexadecimal characters.' }
$raw = [IO.File]::ReadAllBytes($Source)
function Get-Sha([byte[]]$Bytes) { $h = [Security.Cryptography.SHA256]::Create(); try { return ([BitConverter]::ToString($h.ComputeHash($Bytes)).Replace('-', '').ToLowerInvariant()) } finally { $h.Dispose() } }
$srcSha = Get-Sha $raw
$baselines = [ordered]@{ HOME = '52bcbc9c6ff36cd29574915a018834ed4dbe95df4a49d1e6547bb939388cc360'; VPS = '63fefdc85bc7f9438664bb25afea1dff2643736198be16651535069cd1d332be' }
$matches = @($baselines.Keys | Where-Object { $baselines[$_] -eq $srcSha })
$baselineText = if ($matches.Count) { "byte-identical to the repository $($matches[0]) baseline" } else { 'DIFFERENT from both repository baselines (HOME v3.6 ' + $baselines.HOME.Substring(0, 12) + ', VPS v3.7 ' + $baselines.VPS.Substring(0, 12) + '): the deployed script was edited or is another version; the anchors below are the only guard' }
Write-Output ("source sha256 {0} ({1} bytes): {2}" -f $srcSha, $raw.Length, $baselineText)
if ($matches.Count -and $matches[0] -ne $SyncProfile) { Write-Output "WARNING: the source is the $($matches[0]) script but -SyncProfile $SyncProfile was given." }
$report = [ordered]@{ source = $Source; sourceSha256 = $srcSha; sourceBytes = $raw.Length; knownBaseline = $(if ($matches.Count) { $matches[0] } else { '' }); profile = $SyncProfile; edits = @(); output = ''; outputSha256 = ''; exit = 0 }
function Write-Report([int]$Code) { $report.exit = $Code; if ($ReportPath) { [IO.File]::WriteAllText($ReportPath, ($report | ConvertTo-Json -Depth 6), (New-Object Text.UTF8Encoding($false))) } }
if ($ExpectSha256 -and $ExpectSha256.ToLowerInvariant() -ne $srcSha) { Write-Output "The source has sha256 $srcSha, not the expected $($ExpectSha256.ToLowerInvariant()): no file was written."; Write-Report 3; exit 3 }
$bom = ($raw.Length -ge 3 -and $raw[0] -eq 0xEF -and $raw[1] -eq 0xBB -and $raw[2] -eq 0xBF)
$utf8 = New-Object Text.UTF8Encoding($false, $true)
$text = if ($bom) { $utf8.GetString($raw, 3, $raw.Length - 3) } else { $utf8.GetString($raw) }
$nl = if ($text.Contains("`r`n")) { "`r`n" } else { "`n" }
function L([string[]]$Lines) { return (($Lines -join $nl) + $nl) }
$UTC = "'yyyy-MM-ddTHH:mm:ssZ',[Globalization.CultureInfo]::InvariantCulture"

$hook = L @(
    '# ---- AutoRoster (private staging; OFF unless $RosterHookEnabled is $true): read-only scan of the SAVED profile of the installations listed in ----',
    '# ---- ROSTER_ENROLLED.txt. It publishes sanitized snapshots under <terminal>\Roster and never changes MT4, a schedule or the files above. ----',
    '$rosterLine = ''''',
    'if ($RosterHookEnabled) {',
    '    try {',
    '        $rosterHook = Join-Path $PSScriptRoot ''Roster-SyncHook.ps1''',
    '        if (Test-Path -LiteralPath $rosterHook) { . $rosterHook; $rosterLine = Invoke-RosterHook -Active $active -AccountMap $AccountMap -ProjectRoot $projectRoot -Profile $MachineLabel -HookRoot $PSScriptRoot }',
    '        else { $rosterLine = ''roster hook: Roster-SyncHook.ps1 not found next to this script'' }',
    '    } catch { $rosterLine = ''roster hook error (the sync was not affected): '' + $_.Exception.Message }',
    '    Write-Output $rosterLine',
    '}') + $nl
$switch = L @(
    '# AutoRoster (private staging): when $true the sync also scans the saved profile of the enrolled installations (Roster-SyncHook.ps1, Export-SavedRoster.ps1,',
    '# ROSTER_ENROLLED.txt next to this script). $false = this script behaves exactly like the version it was copied from, apart from the UTC lines in its status files.',
    '$RosterHookEnabled = $false')
$ver = if ($SyncProfile -eq 'HOME') { L @('$SyncVersion        = ''MT4-T-AUTOID-3.6-HOME-QUANT''') } else { L @('$SyncVersion        = ''MT4-T-AUTOID-3.7-VPS-QUANT''') }
$mapOld = L @($(if ($SyncProfile -eq 'HOME') { '$mapLines = @(''MT4_Terminals AUTO-ID map (HOME profile only)'', "Updated=$((Get-Date).ToString(''yyyy-MM-dd HH:mm:ss''))", '''')' } else { '$mapLines = @(''MT4_Terminals AUTO-ID map (VPS profile only)'', "Updated=$((Get-Date).ToString(''yyyy-MM-dd HH:mm:ss''))", '''')' }))
$mapNew = $mapOld + (L @('$mapLines = @($mapLines[0], $mapLines[1], "UpdatedUtc=$((Get-Date).ToUniversalTime().ToString(' + $UTC + '))", $mapLines[2])'))
$quantLoop = L @('        foreach ($f in (Get-ChildItem -LiteralPath $quantPath -File -ErrorAction SilentlyContinue |', '                         Where-Object { $_.Name -like $quantPattern -and $_.Extension -ne ''.tmp'' })) {', '            $results += Copy-Verified $f.FullName (Join-Path (Join-Path $destRoot ''Reports'') $f.Name)', '        }')
$guard = L @(
    '        # AutoRoster (private staging): files of this account exist in GPT_REPORTS but the label of the account map selects none of them (the label must be the one the collector writes into its file names).',
    '        # Nothing is copied by guessing and the mask is not widened: the status says so and the dashboard shows the account as not syncing.',
    '        $labelSeen = @(Get-ChildItem -LiteralPath $quantPath -File -ErrorAction SilentlyContinue | Where-Object { $_.Name -like "*_${acct}_Quant*" -and $_.Extension -ne ''.tmp'' })',
    '        if ($labelSeen.Count -gt 0 -and @($labelSeen | Where-Object { $_.Name -like $quantPattern }).Count -eq 0) { $labelMismatch = "LABEL MISMATCH: $($labelSeen.Count) collector file(s) of account $acct exist in GPT_REPORTS but none matches the label ''$logical'' (mask $quantPattern); first: $($labelSeen[0].Name). Nothing was copied for this account." }')
$resetOld = L @('    $results = @()', '    $script:cutLogs = @()')
$statusOld = L @('    $lines += if ($bad.Count -ne 0)   {''STATUS: COPY SIZE MISMATCH''}')
$summaryOld = L @('    $allStatus += "$logical account=$acct hash=$($active[$acct].Hash) copied=$(@($results).Count) mismatches=$($bad.Count)"')
$edits = @(
    [pscustomobject]@{ Name = 'switch variable after the version line (required for the hook)'; Required = $true; Group = ''; Old = $ver; New = ($ver + $switch) },
    [pscustomobject]@{ Name = 'UTC and profile lines in the "source not discovered" report'; Required = $false; Group = ''
        Old = (L @('            "Run started: $($runStart.ToString(''yyyy-MM-dd HH:mm:ss''))",', '            ''STATUS: SOURCE NOT DISCOVERED'','))
        New = (L @('            "Run started: $($runStart.ToString(''yyyy-MM-dd HH:mm:ss''))",', ('            "Run started UTC: $($runStart.ToUniversalTime().ToString(' + $UTC + '))",'), '            "Sync profile: $MachineLabel",', '            ''STATUS: SOURCE NOT DISCOVERED'',')) },
    [pscustomobject]@{ Name = 'UTC lines in each terminal report'; Required = $false; Group = ''
        Old = (L @('        "Run started: $($runStart.ToString(''yyyy-MM-dd HH:mm:ss''))",', '        "Run finished: $((Get-Date).ToString(''yyyy-MM-dd HH:mm:ss''))",'))
        New = (L @('        "Run started: $($runStart.ToString(''yyyy-MM-dd HH:mm:ss''))",', ('        "Run started UTC: $($runStart.ToUniversalTime().ToString(' + $UTC + '))",'), '        "Run finished: $((Get-Date).ToString(''yyyy-MM-dd HH:mm:ss''))",', ('        "Run finished UTC: $((Get-Date).ToUniversalTime().ToString(' + $UTC + '))",'))) },
    [pscustomobject]@{ Name = 'UTC line in the PC summary'; Required = $false; Group = ''
        Old = (L @('    "Run: $((Get-Date).ToString(''yyyy-MM-dd HH:mm:ss''))",', '    "Project: $projectRoot",'))
        New = (L @('    "Run: $((Get-Date).ToString(''yyyy-MM-dd HH:mm:ss''))",', ('    "Run UTC: $((Get-Date).ToUniversalTime().ToString(' + $UTC + '))",'), '    "Project: $projectRoot",')) },
    [pscustomobject]@{ Name = 'UTC line in the identity map'; Required = $false; Group = ''; Old = $mapOld; New = $mapNew },
    [pscustomobject]@{ Name = 'label guard 1/5: the flag is cleared for each account'; Required = $false; Group = 'label guard'; Old = $resetOld; New = ($resetOld + (L @('    $labelMismatch = '''''))) },
    [pscustomobject]@{ Name = 'label guard 2/5: files of the account exist but the mask selects none'; Required = $false; Group = 'label guard'; Old = $quantLoop; New = ($quantLoop + $guard) },
    [pscustomobject]@{ Name = 'label guard 3/5: the finding is a collector problem line'; Required = $false; Group = 'label guard'; Old = (L @('    $collectorProblem = $false')); New = (L @('    $collectorProblem = $false', '    if ($labelMismatch) { $lines += $labelMismatch; $collectorProblem = $true }')) },
    [pscustomobject]@{ Name = 'label guard 4/5: the status line names the failure'; Required = $false; Group = 'label guard'; Old = $statusOld; New = (L @('    $lines += if ($labelMismatch)      {''STATUS: LABEL MISMATCH - NO FILES COPIED''}', '              elseif ($bad.Count -ne 0)   {''STATUS: COPY SIZE MISMATCH''}')) },
    [pscustomobject]@{ Name = 'label guard 5/5: the PC summary line carries the flag'; Required = $false; Group = 'label guard'; Old = $summaryOld; New = (L @('    $allStatus += "$logical account=$acct hash=$($active[$acct].Hash) copied=$(@($results).Count) mismatches=$($bad.Count) labelmismatch=$(if ($labelMismatch) { 1 } else { 0 })"')) },
    [pscustomobject]@{ Name = 'the hook call before the heartbeat (required for the hook)'; Required = $true; Group = ''
        Old = (L @('# Project-wide heartbeat / identity map for remote diagnosis.')); New = ($hook + $nl + (L @('# Project-wide heartbeat / identity map for remote diagnosis.'))) }
)
function Get-Count([string]$Hay, [string]$Needle) { $n = 0; $i = 0; while (($i = $Hay.IndexOf($Needle, $i, [StringComparison]::Ordinal)) -ge 0) { $n++; $i += $Needle.Length }; return $n }
$counts = @{}; foreach ($e in $edits) { $counts[$e.Name] = Get-Count $text $e.Old }
$groupOk = @{}; foreach ($g in @($edits | Where-Object { $_.Group } | ForEach-Object { $_.Group } | Select-Object -Unique)) { $groupOk[$g] = (@($edits | Where-Object { $_.Group -eq $g -and $counts[$_.Name] -ne 1 }).Count -eq 0) }
$applied = 0; $problems = 0; $requiredMissing = $false
foreach ($e in $edits) {
    $n = $counts[$e.Name]; $inGroupBlocked = ($e.Group -and -not $groupOk[$e.Group])
    $ok = ($n -eq 1 -and -not $inGroupBlocked)
    $report.edits += [ordered]@{ name = $e.Name; required = $e.Required; group = $e.Group; found = $n; applied = $ok }
    if ($ok) {
        if (-not $Check) { $text = $text.Replace($e.Old, $e.New) }
        $applied++; Write-Output ("  ok       {0}" -f $e.Name)
    } else {
        $problems++; if ($e.Required) { $requiredMissing = $true }
        $why = if ($inGroupBlocked -and $n -eq 1) { 'anchor found once, but another edit of the same group did not match: none of the group is applied' } else { "anchor found $n time(s)" }
        Write-Output ("  NOT DONE {0}: {1}{2}" -f $e.Name, $why, $(if ($e.Required) { ' (REQUIRED for the hook)' } elseif ($e.Group) { ' (optional: without the label guard a wrong label still fails silently)' } else { ' (optional: the dashboard then labels that PC clock as having no UTC offset)' }))
    }
}
if ($Check) { Write-Output ("check only: {0} of {1} edits would apply" -f $applied, $edits.Count); $code = $(if ($requiredMissing) { 3 } elseif ($problems) { 2 } else { 0 }); Write-Report $code; exit $code }
if ($requiredMissing) { Write-Output 'A required anchor is missing: no file was written. Insert the hook by hand (see INSTALL.md) or ask for a patch against this version.'; Write-Report 3; exit 3 }
$errs = $null; $tokens = $null
[void][Management.Automation.Language.Parser]::ParseInput($text, [ref]$tokens, [ref]$errs)
if ($errs -and $errs.Count) { Write-Output ('The patched text does not parse: ' + $errs[0].Message + ' - no file was written.'); Write-Report 3; exit 3 }
$out = (New-Object Text.UTF8Encoding($false)).GetBytes($text)
if ($bom) { $out = [byte[]](@(0xEF, 0xBB, 0xBF) + $out) }
[IO.File]::WriteAllBytes($Output, $out)
$outSha = Get-Sha $out
$report.output = $Output; $report.outputSha256 = $outSha
Write-Output ("wrote {0} ({1} bytes, sha256 {2}); source sha256 {3}" -f $Output, $out.Length, $outSha, $srcSha)
$code = $(if ($problems) { 2 } else { 0 }); Write-Report $code; exit $code
