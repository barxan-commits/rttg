#requires -Version 5.1
<#
Isolated test of the account-map labels, the file masks of the HOME and VPS sync scripts, the LABEL GUARD of the patched copies and the hardening of the patcher.
It reads the two original sync scripts of the repository (never changes them), writes patched copies and fixtures into its own scratch folder and removes it afterwards. No terminal, Drive folder or schedule is touched.
Why it exists: an earlier proposal appended the account number to the label ('Terminal_8--48764299'). The collector writes its own label into every file name and the sync mask is
"*_<label>_<account>_Quant*", so that label selects NOTHING (0 files where the plain label selects 6, 7 and 8 files in the three replacement cases) and the sync stays silent about it. The guard turns that silence into a failure.
#>
[CmdletBinding()]
param([string]$ToolsDir = '', [string]$PatcherPath = '')
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
# Windows PowerShell 5.1 does not always evaluate $PSScriptRoot inside a parameter default: resolve it here, in the body
$here = if ($PSScriptRoot) { $PSScriptRoot } elseif ($MyInvocation.MyCommand.Path) { Split-Path -Parent $MyInvocation.MyCommand.Path } else { (Get-Location).Path }
if (-not $ToolsDir) { $ToolsDir = [IO.Path]::GetFullPath([IO.Path]::Combine($here, '..', '..', '..', 'tools')) }
if (-not $PatcherPath) { $PatcherPath = Join-Path $here 'Patch-SyncScript.ps1' }
foreach ($need in @($PatcherPath, (Join-Path $ToolsDir 'HOME-SyncToDrive_v36.ps1'), (Join-Path $ToolsDir 'VPS-SyncToDrive_v37.ps1'))) { if (-not (Test-Path -LiteralPath $need -PathType Leaf)) { throw "Not found: $need (pass -ToolsDir / -PatcherPath)" } }
$base = Join-Path $here ('scratch-guard-' + [guid]::NewGuid().ToString('N'))
$script:fails = 0
function Assert-Guard([bool]$Ok, [string]$Case, [string]$Detail = '') { if ($Ok) { Write-Output "PASS $Case" } else { $script:fails++; Write-Output ("FAIL $Case" + $(if ($Detail) { ' :: ' + $Detail } else { '' })) } }
$hostExe = (Get-Process -Id $PID).Path
function Invoke-Patcher([string[]]$Arguments) { $o = & $hostExe -NoProfile -File $PatcherPath @Arguments 2>&1; return [pscustomobject]@{ Code = $LASTEXITCODE; Text = (@($o) -join "`n") } }
try {
    [void][IO.Directory]::CreateDirectory($base)
    # ---------- the fixture: the collector files of three replacement logins and the old account that shares one label ----------
    $reports = Join-Path $base 'GPT_REPORTS'; [void][IO.Directory]::CreateDirectory($reports)
    $kinds = @('active_state.csv', 'open_now.csv', 'DetailedStatementLive.csv', 'account_snapshots.csv', 'collector_status.txt', 'basket_state.csv', 'health.csv', 'events.csv')
    $cases = @(@{ Acct = '48764299'; Label = 'Terminal_8'; N = 6 }, @{ Acct = '48764300'; Label = 'Terminal_18'; N = 7 }, @{ Acct = '48745285'; Label = 'Terminal_16'; N = 8 })
    foreach ($c in $cases) { for ($i = 0; $i -lt $c.N; $i++) { [IO.File]::WriteAllText((Join-Path $reports ('HOME_{0}_{1}_QuantV204_{2}' -f $c.Label, $c.Acct, $kinds[$i])), 'x') } }
    [IO.File]::WriteAllText((Join-Path $reports 'HOME_Terminal_8_48764299_QuantV204_open_now.csv.tmp'), 'x')                     # the collector's in-progress write: never selected
    foreach ($k in @('active_state.csv', 'open_now.csv')) { [IO.File]::WriteAllText((Join-Path $reports ('HOME_Terminal_8_48745453_QuantV204_' + $k)), 'x') }   # the OLD account of the same label
    [IO.File]::WriteAllText((Join-Path $reports 'HOME_Terminal_9_148764299_QuantV204_open_now.csv'), 'x')                        # an account number that merely contains 48764299
    $files = $reports | Split-Path -Parent | Join-Path -ChildPath 'Files'; [void][IO.Directory]::CreateDirectory($files)
    foreach ($n in @('Statement_48764299.csv', 'Trades_48764299_2026-12.csv', 'GPT_MT4_TERMINAL_ID_1.txt', 'GPT_MT4_EXPORTER_STATUS_1.txt', 'Trades_48745453_2026-12.csv')) { [IO.File]::WriteAllText((Join-Path $files $n), 'x') }

    # ---------- 1. the masks, read from the REAL scripts ----------
    foreach ($p in @(@{ P = 'HOME'; F = 'HOME-SyncToDrive_v36.ps1' }, @{ P = 'VPS'; F = 'VPS-SyncToDrive_v37.ps1' })) {
        $orig = [IO.File]::ReadAllText((Join-Path $ToolsDir $p.F))
        Assert-Guard ($orig.Contains('$quantPattern = "*_${logical}_${acct}_Quant*"')) "M1 $($p.P): the collector mask of the script is *_<label>_<account>_Quant* (the test builds its masks from the same text)"
        Assert-Guard ($orig.Contains('"*_${logical}_${acct}_Quant*"')) "M2 $($p.P): the trailer check of the destination folder uses the same label mask"
        Assert-Guard ($orig.Contains('$_.Name -eq "Statement_$acct.csv"') -and $orig.Contains('$_.Name -like "Trades_${acct}_*.csv"')) "M3 $($p.P): the statement and trade filters name the account only (no label)"
    }
    function Get-Selected([string]$Label, [string]$Acct) { $mask = "*_${Label}_${Acct}_Quant*"; return @(Get-ChildItem -LiteralPath $reports -File | Where-Object { $_.Name -like $mask -and $_.Extension -ne '.tmp' }) }
    foreach ($c in $cases) {
        $a = @(Get-Selected $c.Label $c.Acct); $b = @(Get-Selected ($c.Label + '--' + $c.Acct) $c.Acct)
        Assert-Guard ($a.Count -eq $c.N) "A-$($c.Acct) the collector label '$($c.Label)' selects $($c.N) files (the label mapped for the account)" "got $($a.Count)"
        Assert-Guard ($b.Count -eq 0) "B-$($c.Acct) the label '$($c.Label)--$($c.Acct)' (account appended) selects 0 files" "got $($b.Count)"
    }
    Assert-Guard (@(@(Get-Selected 'Terminal_8' '48764299') | Where-Object { $_.Name -like '*48745453*' -or $_.Name -like '*148764299*' -or $_.Extension -eq '.tmp' }).Count -eq 0) 'A-isolation the mask never selects the old account of the same label, a longer account number or an in-progress .tmp file'
    $st = @(Get-ChildItem -LiteralPath $files -File | Where-Object { $_.Name -eq 'Statement_48764299.csv' -or $_.Name -like 'Trades_48764299_*.csv' -or $_.Name -like 'GPT_MT4_TERMINAL_ID_*.txt' -or $_.Name -like 'GPT_MT4_EXPORTER_STATUS_*.txt' })
    Assert-Guard ($st.Count -eq 4) 'S1 the statement / trade / identity filters select the account files whatever the label (4 of 5 fixture files; the other account is not selected)' "got $($st.Count)"

    # ---------- 2. the patched copies carry the guard, and the guard says what it must ----------
    foreach ($p in @(@{ P = 'HOME'; F = 'HOME-SyncToDrive_v36.ps1' }, @{ P = 'VPS'; F = 'VPS-SyncToDrive_v37.ps1' })) {
        $out = Join-Path $base ($p.P + '.patched.ps1'); $rep = Join-Path $base ($p.P + '.report.json')
        $r = Invoke-Patcher @('-Source', (Join-Path $ToolsDir $p.F), '-Output', $out, '-SyncProfile', $p.P, '-ReportPath', $rep)
        Assert-Guard ($r.Code -eq 0 -and (Test-Path -LiteralPath $out)) "P1 $($p.P): the patcher writes the copy (exit 0)" $r.Text
        $text = [IO.File]::ReadAllText($out)
        Assert-Guard ($text.Contains("STATUS: LABEL MISMATCH - NO FILES COPIED") -and $text.Contains('labelmismatch=$(if ($labelMismatch)')) "P2 $($p.P): the status line and the PC summary line carry the failure"
        $lines = $text -split "\r?\n"; $i0 = [Array]::FindIndex($lines, [Predicate[string]]{ param($l) $l.Contains('# AutoRoster (private staging): files of this account exist in GPT_REPORTS') })
        $i1 = [Array]::FindIndex($lines, [Predicate[string]]{ param($l) $l.Contains('$labelMismatch = "LABEL MISMATCH:') })
        Assert-Guard ($i0 -ge 0 -and $i1 -gt $i0) "P3 $($p.P): the guard lines are in the copy"
        $guardText = ($lines[$i0..$i1] -join "`n")
        $fn = [scriptblock]::Create('param($quantPath, $acct, $logical) $labelMismatch = ""; $quantPattern = "*_${logical}_${acct}_Quant*"' + "`n" + $guardText + "`nreturn " + '$labelMismatch')
        foreach ($c in $cases) {
            $before = (Get-ChildItem -LiteralPath $reports -File | Sort-Object Name | ForEach-Object { $_.Name + ':' + $_.Length }) -join ';'
            $okLabel = & $fn $reports $c.Acct $c.Label
            $badLabel = & $fn $reports $c.Acct ($c.Label + '--' + $c.Acct)
            $after = (Get-ChildItem -LiteralPath $reports -File | Sort-Object Name | ForEach-Object { $_.Name + ':' + $_.Length }) -join ';'
            Assert-Guard ([string]::IsNullOrEmpty([string]$okLabel)) "G1 $($p.P) $($c.Acct): the right label raises nothing" "$okLabel"
            Assert-Guard (([string]$badLabel).StartsWith('LABEL MISMATCH:') -and ([string]$badLabel).Contains($c.Acct) -and ([string]$badLabel).Contains('Nothing was copied')) "G2 $($p.P) $($c.Acct): the appended label is reported as a failure that names the account, the label and the first file" "$badLabel"
            Assert-Guard ($before -eq $after) "G3 $($p.P) $($c.Acct): the guard reads only (the folder is byte-for-byte unchanged)"
        }
        Assert-Guard ([string]::IsNullOrEmpty([string](& $fn $reports '48700000' 'Terminal_5'))) "G4 $($p.P): an account with no collector files at all is not a label problem (that is SOURCE NOT DISCOVERED, reported elsewhere)"
        Assert-Guard ([string]::IsNullOrEmpty([string](& $fn $reports '8764299' 'Terminal_9'))) "G5 $($p.P): a shorter account number inside a longer one is not matched"
        $rj = Get-Content -LiteralPath $rep -Raw | ConvertFrom-Json
        Assert-Guard ($rj.sourceSha256.Length -eq 64 -and $rj.knownBaseline -eq $p.P -and @($rj.edits | Where-Object { -not $_.applied }).Count -eq 0 -and @($rj.edits).Count -eq 11 -and $rj.outputSha256.Length -eq 64) "R1 $($p.P): the JSON report names the source hash, the baseline it equals, 11 edits all applied and the output hash"
    }

    # ---------- 3. the patcher fails closed ----------
    $homeSrc = Join-Path $ToolsDir 'HOME-SyncToDrive_v36.ps1'; $o2 = Join-Path $base 'x.ps1'
    $r = Invoke-Patcher @('-Source', $homeSrc, '-Output', $o2, '-SyncProfile', 'HOME', '-ExpectSha256', ('0' * 64))
    Assert-Guard ($r.Code -eq 3 -and -not (Test-Path -LiteralPath $o2) -and $r.Text -match 'not the expected') 'X1 a wrong -ExpectSha256 refuses the file and writes nothing'
    $r = Invoke-Patcher @('-Source', $homeSrc, '-Output', $o2, '-SyncProfile', 'HOME', '-ExpectSha256', '52BCBC9C6FF36CD29574915A018834ED4DBE95DF4A49D1E6547BB939388CC360')
    Assert-Guard ($r.Code -eq 0 -and (Test-Path -LiteralPath $o2)) 'X2 the right -ExpectSha256 (any letter case) is accepted' $r.Text
    $edited = Join-Path $base 'edited.ps1'; [IO.File]::WriteAllText($edited, ([IO.File]::ReadAllText($homeSrc) + "`r`n# edited on site`r`n"))
    $r = Invoke-Patcher @('-Source', $edited, '-Output', (Join-Path $base 'edited.out.ps1'), '-SyncProfile', 'HOME')
    Assert-Guard ($r.Code -eq 0 -and $r.Text -match 'DIFFERENT from both repository baselines') 'X3 a source that is not byte-identical to a repository baseline is named as such (the anchors still decide)' $r.Text
    $noHook = Join-Path $base 'nohook.ps1'; [IO.File]::WriteAllText($noHook, ([IO.File]::ReadAllText($homeSrc).Replace('# Project-wide heartbeat / identity map for remote diagnosis.', '# renamed anchor')))
    $r = Invoke-Patcher @('-Source', $noHook, '-Output', (Join-Path $base 'nohook.out.ps1'), '-SyncProfile', 'HOME')
    Assert-Guard ($r.Code -eq 3 -and -not (Test-Path -LiteralPath (Join-Path $base 'nohook.out.ps1')) -and $r.Text -match 'REQUIRED') 'X4 a missing required anchor writes nothing (exit 3)'
    $noGuard = Join-Path $base 'noguard.ps1'; [IO.File]::WriteAllText($noGuard, ([IO.File]::ReadAllText($homeSrc).Replace('    $collectorProblem = $false', '    $collectorProblem = $false  # edited')))
    $r = Invoke-Patcher @('-Source', $noGuard, '-Output', (Join-Path $base 'noguard.out.ps1'), '-SyncProfile', 'HOME')
    $gt = if (Test-Path -LiteralPath (Join-Path $base 'noguard.out.ps1')) { [IO.File]::ReadAllText((Join-Path $base 'noguard.out.ps1')) } else { '' }
    Assert-Guard ($r.Code -eq 2 -and $gt.Length -gt 0 -and -not $gt.Contains('labelMismatch') -and $gt.Contains('Invoke-RosterHook') -and $r.Text -match 'none of the group is applied') 'X5 the five edits of the label guard are applied together or not at all (exit 2, the rest is applied, no half guard)' $r.Text
    $r = Invoke-Patcher @('-Source', $homeSrc, '-SyncProfile', 'HOME', '-Check')
    Assert-Guard ($r.Code -eq 0 -and $r.Text -match 'check only: 11 of 11') 'X6 -Check reports the anchors and writes nothing' $r.Text
    $r = Invoke-Patcher @('-Source', $homeSrc, '-Output', $homeSrc, '-SyncProfile', 'HOME')
    Assert-Guard ($r.Code -ne 0 -and ([IO.File]::ReadAllText($homeSrc).Contains('labelMismatch') -eq $false)) 'X7 the patcher never writes over its source'
}
finally {
    $full = [IO.Path]::GetFullPath($base)
    if ([IO.Path]::GetDirectoryName($full) -ceq $here -and [IO.Path]::GetFileName($full) -cmatch '^scratch-guard-[a-f0-9]{32}$' -and (Test-Path -LiteralPath $full)) { Remove-Item -LiteralPath $full -Recurse -Force }
}
if ($script:fails -gt 0) { Write-Output "FAILED $($script:fails) case(s)"; exit 1 }
Write-Output ("All cases passed. PowerShell {0}. Nothing outside the scratch folder was touched." -f $PSVersionTable.PSVersion)
