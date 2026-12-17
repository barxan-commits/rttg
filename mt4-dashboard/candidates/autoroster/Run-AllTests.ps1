<#
.SYNOPSIS
  Runs every test of the automatic-roster candidate that needs no browser, with the PowerShell that starts this script
  (Windows PowerShell 5.1 as well as PowerShell 7), and prints one table. Nothing outside a temporary folder and -OutDir is written.

.EXAMPLE
  powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Run-AllTests.ps1
  pwsh -NoProfile -File ./Run-AllTests.ps1 -OutDir C:\temp\autoroster_results

.NOTES
  The suites are the same ones run_all.sh runs on Linux: exporter, sync hook, builder sidecar, open-snapshot records, label guard, the audit cache cases
  (tests/cache_cases_port.ps1 with its five expected values), and - when Node.js is on the PATH - the engine, the audit-engine, the recovery validator,
  the PowerShell-to-page pipeline and the page syntax check. The patcher byte-identity test is a bash script (sync/test_patcher.sh) and is not run here.
  Browser suites (tests/page, tools/*.mjs) need Playwright and a Chromium: see TESTS.md for their commands.
  Exit code 0 = every suite that ran passed.
#>
[CmdletBinding()]
param(
    [string]$OutDir = '',
    [string]$Node = 'node',
    [switch]$SkipNode
)
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
if (-not $OutDir) { $OutDir = Join-Path (Join-Path $here 'results') 'windows' }
[void][IO.Directory]::CreateDirectory($OutDir)
$ps = (Get-Process -Id $PID).Path
$tmp = Join-Path ([IO.Path]::GetTempPath()) ('autoroster_tests_' + [guid]::NewGuid().ToString('N').Substring(0, 8))
[void][IO.Directory]::CreateDirectory($tmp)
$rows = New-Object System.Collections.ArrayList

function Invoke-Suite {
    param([string]$Name, [string]$Exe, [string[]]$ArgList)
    $log = Join-Path $OutDir ($Name + '.log')
    $sw = [Diagnostics.Stopwatch]::StartNew()
    $prev = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    $code = 99
    try { & $Exe @ArgList 2>&1 | Out-File -LiteralPath $log -Encoding utf8; $code = $LASTEXITCODE }
    catch { $code = 98; Add-Content -LiteralPath $log -Value ('RUNNER ERROR: ' + $_.Exception.Message) }
    $ErrorActionPreference = $prev
    $sw.Stop()
    $text = @(Get-Content -LiteralPath $log -ErrorAction SilentlyContinue)
    $pass = @($text | Where-Object { $_ -match '^\s*PASS\b' }).Count
    $fail = @($text | Where-Object { $_ -match '^\s*FAIL' }).Count
    $last = ''
    if ($text.Count -gt 0) { $last = [string]$text[$text.Count - 1] }
    if ($last.Length -gt 90) { $last = $last.Substring(0, 90) }
    [void]$rows.Add([pscustomobject]@{ Suite = $Name; Result = $(if ($code -eq 0) { 'PASS' } else { 'FAIL' }); ExitCode = $code; PassLines = $pass; FailLines = $fail; Seconds = [math]::Round($sw.Elapsed.TotalSeconds, 1); LastLine = $last })
}

$psArgs = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File')
Write-Host ('PowerShell ' + $PSVersionTable.PSVersion.ToString() + ' on ' + [Environment]::OSVersion.VersionString + ' (' + $ps + ')')
Write-Host ('Results: ' + $OutDir)

Invoke-Suite 'exporter'      $ps ($psArgs + @((Join-Path $here 'producer/Test-SavedRoster.ps1')))
Invoke-Suite 'sync_hook'     $ps ($psArgs + @((Join-Path $here 'sync/Test-SyncHook.ps1')))
Invoke-Suite 'sidecar'       $ps ($psArgs + @((Join-Path $here 'builder/Test-RosterSidecar.ps1'), '-KeepOutput', (Join-Path $tmp 'dash')))
Invoke-Suite 'label_guard'   $ps ($psArgs + @((Join-Path $here 'sync/Test-LabelGuard.ps1')))
Invoke-Suite 'open_records'  $ps ($psArgs + @((Join-Path $here 'builder/Test-OpenRecords.ps1')))

# the audit's cache cases (five expected values) - the script writes next to itself, so it runs from a copy
$cc = Join-Path $tmp 'tests'; [void][IO.Directory]::CreateDirectory($cc)
Copy-Item -LiteralPath (Join-Path $here 'tests/cache_cases_port.ps1') -Destination (Join-Path $cc 'cache_cases_port.ps1')
Invoke-Suite 'cache_cases'   $ps ($psArgs + @((Join-Path $cc 'cache_cases_port.ps1'), '-Candidate', $here))
$ccJson = Join-Path $cc 'cache_cases.json'
if (Test-Path -LiteralPath $ccJson) {
    $c = [IO.File]::ReadAllText($ccJson) | ConvertFrom-Json
    $want = [ordered]@{ afterUpgrade = 'master'; upgradeRowsParsed = 2; fullScanDetectedChange = $true; fullScanUsesObsoleteHash = $false; postSwapRows = 2 }
    $bad = @()
    foreach ($k in $want.Keys) { if ([string]$c.$k -ne [string]$want[$k]) { $bad += ($k + ' = ' + [string]$c.$k + ' (expected ' + [string]$want[$k] + ')') } }
    $line = $(if ($bad.Count -eq 0) { 'cache cases: all five expected values hold (' + (($want.Keys | ForEach-Object { $_ + '=' + [string]$c.$_ }) -join ', ') + ')' } else { 'cache cases differ: ' + ($bad -join '; ') })
    Add-Content -LiteralPath (Join-Path $OutDir 'cache_cases.log') -Value $line
    $r = $rows | Where-Object { $_.Suite -eq 'cache_cases' } | Select-Object -First 1
    if ($bad.Count -gt 0 -and $r) { $r.Result = 'FAIL' }
    if ($r) { $r.LastLine = $line.Substring(0, [Math]::Min(90, $line.Length)) }
}

if (-not $SkipNode -and (Get-Command $Node -ErrorAction SilentlyContinue)) {
    Invoke-Suite 'engine'              $Node @((Join-Path $here 'engine/test_engine.mjs'))
    Invoke-Suite 'engine_audit'        $Node @((Join-Path $here 'engine/test_audit.mjs'))
    Invoke-Suite 'recovery_validator'  $Node @((Join-Path $here 'tests/recovery/test_validate_recovery.mjs'))
    $dash = Join-Path $tmp 'dash'
    if (Test-Path -LiteralPath $dash) { Invoke-Suite 'pipeline' $Node @((Join-Path $here 'engine/test_pipeline.mjs'), $dash, $ps, (Join-Path $here 'builder/Roster-Sidecar.ps1'), $tmp) }
    Invoke-Suite 'page_syntax'         $Node @((Join-Path $here 'page/syntax_check.mjs'), (Join-Path $here 'page/autoroster_page.js'), (Join-Path $here 'engine/roster_engine.js'))
}
else { Write-Host 'Node.js not found (or -SkipNode): the engine, audit-engine, recovery, pipeline and page-syntax suites were not run.' }

$rows | Format-Table -AutoSize Suite, Result, ExitCode, PassLines, FailLines, Seconds, LastLine | Out-String -Width 220 | Write-Host
$failed = @($rows | Where-Object { $_.Result -ne 'PASS' }).Count
Write-Host ($(if ($failed -eq 0) { 'ALL ' + $rows.Count + ' SUITES PASSED' } else { $failed.ToString() + ' of ' + $rows.Count + ' SUITES FAILED (see the logs in ' + $OutDir + ')' }))
Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
if ($failed -ne 0) { exit 1 }
