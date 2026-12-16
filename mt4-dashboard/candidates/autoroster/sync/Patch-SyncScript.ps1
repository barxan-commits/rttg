#requires -Version 5.1
<#
Patch-SyncScript.ps1 - writes a PATCHED COPY of a HOME or VPS sync script (never in place) that adds, and only adds:
  * UTC time stamps next to the local ones in the status files the dashboard reads (so two PCs can be compared without guessing a time-zone offset),
  * the AutoRoster hook call, which does nothing until $RosterHookEnabled is set to $true.
Every edit is an exact, once-only insertion. An anchor that is not found, or found more than once, is reported and that edit is NOT applied: the deployed script may differ from the repository copy it was written
against (check the report before installing anything). Nothing is removed or changed; the result is parsed with the PowerShell parser before it is written.

  -Check      only report which anchors match; writes nothing
  -Output     where the patched copy is written (must not be the source file)
Exit code 0 = every edit applied and the copy parses; 2 = some edit was not applied (the copy is still written when the hook edit applied and it parses); 3 = nothing written.
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Source,
    [string]$Output = '',
    [Parameter(Mandatory)][ValidateSet('HOME', 'VPS')][string]$SyncProfile,
    [switch]$Check
)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
if (-not (Test-Path -LiteralPath $Source -PathType Leaf)) { throw "Source not found: $Source" }
if (-not $Check) {
    if (-not $Output) { throw 'Give -Output (a new file) or use -Check.' }
    if ([IO.Path]::GetFullPath($Output) -ceq [IO.Path]::GetFullPath($Source)) { throw 'The patched copy must be a different file from the source.' }
}
$raw = [IO.File]::ReadAllBytes($Source)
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
$edits = @(
    [pscustomobject]@{ Name = 'switch variable after the version line (required for the hook)'; Required = $true; Old = $ver; New = ($ver + $switch) },
    [pscustomobject]@{ Name = 'UTC and profile lines in the "source not discovered" report'; Required = $false
        Old = (L @('            "Run started: $($runStart.ToString(''yyyy-MM-dd HH:mm:ss''))",', '            ''STATUS: SOURCE NOT DISCOVERED'','))
        New = (L @('            "Run started: $($runStart.ToString(''yyyy-MM-dd HH:mm:ss''))",', ('            "Run started UTC: $($runStart.ToUniversalTime().ToString(' + $UTC + '))",'), '            "Sync profile: $MachineLabel",', '            ''STATUS: SOURCE NOT DISCOVERED'',')) },
    [pscustomobject]@{ Name = 'UTC lines in each terminal report'; Required = $false
        Old = (L @('        "Run started: $($runStart.ToString(''yyyy-MM-dd HH:mm:ss''))",', '        "Run finished: $((Get-Date).ToString(''yyyy-MM-dd HH:mm:ss''))",'))
        New = (L @('        "Run started: $($runStart.ToString(''yyyy-MM-dd HH:mm:ss''))",', ('        "Run started UTC: $($runStart.ToUniversalTime().ToString(' + $UTC + '))",'), '        "Run finished: $((Get-Date).ToString(''yyyy-MM-dd HH:mm:ss''))",', ('        "Run finished UTC: $((Get-Date).ToUniversalTime().ToString(' + $UTC + '))",'))) },
    [pscustomobject]@{ Name = 'UTC line in the PC summary'; Required = $false
        Old = (L @('    "Run: $((Get-Date).ToString(''yyyy-MM-dd HH:mm:ss''))",', '    "Project: $projectRoot",'))
        New = (L @('    "Run: $((Get-Date).ToString(''yyyy-MM-dd HH:mm:ss''))",', ('    "Run UTC: $((Get-Date).ToUniversalTime().ToString(' + $UTC + '))",'), '    "Project: $projectRoot",')) },
    [pscustomobject]@{ Name = 'UTC line in the identity map'; Required = $false; Old = $mapOld; New = $mapNew },
    [pscustomobject]@{ Name = 'the hook call before the heartbeat (required for the hook)'; Required = $true
        Old = (L @('# Project-wide heartbeat / identity map for remote diagnosis.')); New = ($hook + $nl + (L @('# Project-wide heartbeat / identity map for remote diagnosis.'))) }
)
$applied = 0; $problems = 0; $requiredMissing = $false
foreach ($e in $edits) {
    $n = 0; $i = 0
    while (($i = $text.IndexOf($e.Old, $i, [StringComparison]::Ordinal)) -ge 0) { $n++; $i += $e.Old.Length }
    if ($n -eq 1) {
        if (-not $Check) { $text = $text.Replace($e.Old, $e.New) }
        $applied++; Write-Output ("  ok       {0}" -f $e.Name)
    } else {
        $problems++; if ($e.Required) { $requiredMissing = $true }
        Write-Output ("  NOT DONE {0}: anchor found {1} time(s){2}" -f $e.Name, $n, $(if ($e.Required) { ' (REQUIRED for the hook)' } else { ' (optional: the dashboard then labels that PC clock as having no UTC offset)' }))
    }
}
if ($Check) { Write-Output ("check only: {0} of {1} edits would apply" -f $applied, $edits.Count); if ($requiredMissing) { exit 3 } elseif ($problems) { exit 2 } else { exit 0 } }
if ($requiredMissing) { Write-Output 'A required anchor is missing: no file was written. Insert the hook by hand (see INSTALL.md) or ask for a patch against this version.'; exit 3 }
$errs = $null; $tokens = $null
[void][Management.Automation.Language.Parser]::ParseInput($text, [ref]$tokens, [ref]$errs)
if ($errs -and $errs.Count) { Write-Output ('The patched text does not parse: ' + $errs[0].Message + ' - no file was written.'); exit 3 }
$out = (New-Object Text.UTF8Encoding($false)).GetBytes($text)
if ($bom) { $out = [byte[]](@(0xEF, 0xBB, 0xBF) + $out) }
[IO.File]::WriteAllBytes($Output, $out)
$sha = [Security.Cryptography.SHA256]::Create()
try { Write-Output ("wrote {0} ({1} bytes, sha256 {2}); source sha256 {3}" -f $Output, $out.Length, ([BitConverter]::ToString($sha.ComputeHash($out)).Replace('-', '').ToLowerInvariant()), ([BitConverter]::ToString($sha.ComputeHash($raw)).Replace('-', '').ToLowerInvariant())) } finally { $sha.Dispose() }
if ($problems) { exit 2 } else { exit 0 }
