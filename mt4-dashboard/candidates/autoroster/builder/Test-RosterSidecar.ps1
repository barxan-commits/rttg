#requires -Version 5.1
# End-to-end test on synthetic data only: exporter -> sync hook -> synthetic Drive folder -> sidecar. Nothing outside its scratch folder is touched.
# With -KeepOutput <dir> the produced dashboard folder is copied there for the cross-check by the page engine (test_pipeline.mjs).
[CmdletBinding()]
param([string]$ExporterPath = '', [string]$HookPath = '', [string]$KeepOutput = '')
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
# Windows PowerShell 5.1 does not always evaluate $PSScriptRoot inside a parameter default (it is empty when the script is started through -Command, dot-sourced or from an editor): resolve the defaults here, in the body
$here = if ($PSScriptRoot) { $PSScriptRoot } elseif ($MyInvocation.MyCommand.Path) { Split-Path -Parent $MyInvocation.MyCommand.Path } else { (Get-Location).Path }
if (-not $ExporterPath) { $ExporterPath = [IO.Path]::GetFullPath([IO.Path]::Combine($here, '..', 'producer', 'Export-SavedRoster.ps1')) }
if (-not $HookPath) { $HookPath = [IO.Path]::GetFullPath([IO.Path]::Combine($here, '..', 'sync', 'Roster-SyncHook.ps1')) }
foreach ($need in @($ExporterPath, $HookPath)) { if (-not (Test-Path -LiteralPath $need -PathType Leaf)) { throw "Not found: $need (pass -ExporterPath / -HookPath)" } }
$base = Join-Path $here ('scratch-side-' + [guid]::NewGuid().ToString('N'))
$mock = Join-Path $base 'terminal'; $drive = Join-Path $base 'drive\MT4_Terminals'; $hookDir = Join-Path $base 'hook'; $stageRoot = Join-Path $base 'stage'; $out = Join-Path $base 'out'
$reports = Join-Path $mock 'MQL4\Files\GPT_REPORTS'; $charts = Join-Path $mock 'profiles\Default'
function Assert-Side([bool]$Ok, [string]$Case) { if (-not $Ok) { Write-Output "FAIL $Case"; throw "FAILED $Case" } Write-Output "PASS $Case" }
function New-Chart([string]$Name, [string]$Expert, [string[]]$Inputs) {
    $lines = @('<chart>', 'symbol=XAUUSD', 'period=5', 'scale=2', '<window>', '</window>', '<expert>', "name=$Expert", 'flags=279', 'window_num=0', '<inputs>') + $Inputs + @('</inputs>', '</expert>', '</chart>')
    [IO.File]::WriteAllLines((Join-Path $charts "$Name.chr"), [string[]]$lines, [Text.Encoding]::ASCII)
}
try {
    foreach ($f in @($reports, $charts, $drive, $hookDir, $stageRoot, $out)) { [void][IO.Directory]::CreateDirectory($f) }
    [IO.File]::WriteAllText((Join-Path $mock 'profiles\lastprofile.ini'), 'Default', [Text.Encoding]::Unicode)
    [IO.File]::WriteAllLines((Join-Path $reports 'demo_collector_status.txt'), @('Terminal: Terminal_7', 'Account: 100001', 'Server: Example-Demo'))
    New-Chart 'chart01' 'Example_Fader' @('InpMagicNumber=200', 'InpMasterMagicNumber=111', 'InpMasterMagicList=101', 'InpLotMultiplier=1.0')
    New-Chart 'chart02' 'Example_Master (copy)' @('InpMagicNumber=101')
    Copy-Item -LiteralPath $ExporterPath -Destination (Join-Path $hookDir 'Export-SavedRoster.ps1'); Copy-Item -LiteralPath $HookPath -Destination (Join-Path $hookDir 'Roster-SyncHook.ps1')
    . (Join-Path $hookDir 'Roster-SyncHook.ps1')
    . (Join-Path $here 'Roster-Sidecar.ps1')
    $enroll = Join-Path $hookDir 'ROSTER_ENROLLED.txt'
    [IO.File]::WriteAllLines($enroll, @('HOME | 100001 | Terminal_7 | Example-Demo | LAB-PC | Terminal_7', 'VPS | 100003 | Terminal_9 | Example-Demo | LAB-VPS | Terminal_9'))
    $active = @{ '100001' = [pscustomobject]@{ Account = '100001'; DataPath = $mock; Hash = 'ABC' } }
    $map = [ordered]@{ '100001' = 'Terminal_7' }
    $hook = { Invoke-RosterHook -Active $active -AccountMap $map -ProjectRoot $drive -Profile 'HOME' -HookRoot $hookDir -StageRoot $stageRoot }
    [void](& $hook)
    New-Chart 'chart01' 'Example_Fader' @('InpMagicNumber=200', 'InpMasterMagicNumber=111', 'InpMasterMagicList=101,102', 'InpLotMultiplier=1.5')
    [void](& $hook)
    $rd = Join-Path $drive 'Terminal_7\Roster'
    $snaps = @(Get-ChildItem -LiteralPath $rd -Filter '*.snapshot.json' -File | Sort-Object Name)
    Assert-Side ($snaps.Count -eq 2) 'S0 two snapshots were published by the hook from a changing synthetic profile'
    $started = [datetime]::UtcNow
    $block = Build-RosterSidecar -ProjectRoot $drive -OutDir $out -EnrollFile $enroll -Started $started
    $idxPath = Join-Path $out 'mt4dash_roster_index.json'
    $index = ConvertFrom-Json -InputObject ([IO.File]::ReadAllText($idxPath))
    Write-Output ('   block: ' + (ConvertTo-Json -InputObject $block -Compress)); Write-Output ('   index: files=' + @($index.files).Count + ' enrolled=' + @($index.enrolled).Count + ' receipts=' + @($index.receipts).Count + ' rejected=' + $index.rejectedCount + ' ' + (ConvertTo-Json -InputObject @($index.rejected) -Compress))
    Assert-Side ($index.schema -eq 'mt4.roster.index.v1' -and @($index.files).Count -eq 2 -and @($index.enrolled).Count -eq 2 -and @($index.receipts).Count -eq 1) 'S1 the index lists both snapshots, both enrolled installations and the one receipt'
    $named = $true
    foreach ($f in @($index.files)) { $p = Join-Path $out ("roster_$($f.sha256).json"); if (-not (Test-Path -LiteralPath $p) -or (Get-RosterSha256Hex ([IO.File]::ReadAllBytes($p))) -ne $f.sha256) { $named = $false } }
    $same = (Get-RosterSha256Hex ([IO.File]::ReadAllBytes($snaps[0].FullName))) -eq @($index.files)[0].sha256 -or (Get-RosterSha256Hex ([IO.File]::ReadAllBytes($snaps[1].FullName))) -eq @($index.files)[0].sha256
    Assert-Side ($named -and $same) 'S2 every payload is the published snapshot byte for byte and is named by its own SHA-256'
    Assert-Side ($block.indexSha256 -eq (Get-RosterSha256Hex ([IO.File]::ReadAllBytes($idxPath))) -and $block.files -eq 2 -and $block.streams -eq 2 -and $block.observedStreams -eq 1) 'S3 the manifest block pins the index by SHA-256 and counts files, enrolled and observed streams'
    $m1 = (Get-ChildItem -LiteralPath $out -File | Sort-Object Name | ForEach-Object { $_.Name + ':' + $_.LastWriteTimeUtc.Ticks }) -join '|'
    Start-Sleep -Milliseconds 30
    $block2 = Build-RosterSidecar -ProjectRoot $drive -OutDir $out -EnrollFile $enroll -Started $started
    $m2 = (Get-ChildItem -LiteralPath $out -File | Sort-Object Name | ForEach-Object { $_.Name + ':' + $_.LastWriteTimeUtc.Ticks }) -join '|'
    Assert-Side ($m1 -eq $m2 -and $block2.indexSha256 -eq $block.indexSha256) 'S4 a second build with the same inputs rewrites nothing (identical index bytes, no file touched)'
    # refusals: each bad file is listed with its code and never copied
    $bad = Join-Path $drive 'Terminal_7\Roster'
    $good = [IO.File]::ReadAllText($snaps[1].FullName)
    $cases = [ordered]@{
        'tampered.snapshot.json'  = @{ text = $good.Replace('"InpLotMultiplier":"1.5"', '"InpLotMultiplier":"9.5"'); code = 'settings_hash' }
        'extrafield.snapshot.json' = @{ text = $good.Replace('"complete":true', '"complete":true,"password":"x"'); code = 'unexpected_field:password' }
        'incomplete.snapshot.json' = @{ text = $good.Replace('"complete":true', '"complete":false'); code = 'incomplete' }
        'future.snapshot.json'    = @{ text = $good -replace '"observed_utc":"[^"]+"', ('"observed_utc":"' + [datetime]::UtcNow.AddHours(2).ToString('yyyy-MM-ddTHH:mm:ss.fffffff') + 'Z"'); code = 'time_ahead' }
        'truncated.snapshot.json' = @{ text = $good.Substring(0, 80); code = 'unreadable' }
        'badtime.snapshot.json'   = @{ text = $good -replace '"observed_utc":"[^"]+"', '"observed_utc":"2026.12.16 10:00:00"'; code = 'time' }
    }
    foreach ($k in $cases.Keys) { [IO.File]::WriteAllText((Join-Path $bad $k), $cases[$k].text, (New-Object Text.UTF8Encoding($false))) }
    [IO.File]::WriteAllBytes((Join-Path $bad 'bom.snapshot.json'), [byte[]](@(0xEF, 0xBB, 0xBF) + [Text.Encoding]::UTF8.GetBytes($good)))
    $block3 = Build-RosterSidecar -ProjectRoot $drive -OutDir $out -EnrollFile $enroll -Started $started
    $index3 = ConvertFrom-Json -InputObject ([IO.File]::ReadAllText($idxPath))
    $rej = @{}; foreach ($r in @($index3.rejected)) { $rej[[IO.Path]::GetFileName($r.path)] = $r.code }
    $allOk = $true
    foreach ($k in $cases.Keys) { if (-not $rej.ContainsKey($k) -or $rej[$k] -ne $cases[$k].code) { $allOk = $false; Write-Output ("   expected $k -> $($cases[$k].code), got " + $(if ($rej.ContainsKey($k)) { $rej[$k] } else { '(accepted)' })) } }
    Assert-Side ($allOk -and $rej['bom.snapshot.json'] -eq 'bom' -and @($index3.files).Count -eq 2) 'S5 tampered, extra-field, incomplete, future, truncated, bad-time and BOM files are refused with their code; the two good files stay'
    # a valid snapshot of an installation nobody enrolled: counted, never published into the generation
    $enrollOther = Join-Path $hookDir 'ROSTER_ENROLLED.other.txt'
    [IO.File]::WriteAllLines($enrollOther, @('VPS | 100003 | Terminal_9 | Example-Demo | LAB-VPS | Terminal_9'))
    $outU = Join-Path $base 'outU'; [void][IO.Directory]::CreateDirectory($outU)
    $block3 = Build-RosterSidecar -ProjectRoot $drive -OutDir $outU -EnrollFile $enrollOther -Started $started
    $index3 = ConvertFrom-Json -InputObject ([IO.File]::ReadAllText((Join-Path $outU 'mt4dash_roster_index.json')))
    Assert-Side (@($index3.files).Count -eq 0 -and $block3.unenrolled -eq 1 -and @($index3.unenrolled)[0].terminal -eq 'Terminal_7' -and @($index3.unenrolled)[0].files -eq 2 -and @(Get-ChildItem -LiteralPath $outU -Filter 'roster_*.json').Count -eq 0) 'S6 valid files from an installation nobody enrolled are counted and ignored, never promoted into the generation'
    foreach ($k in @($cases.Keys) + @('bom.snapshot.json')) { Remove-Item -LiteralPath (Join-Path $bad $k) -Force }
    # receipts
    $rcPath = Join-Path $bad 'roster_receipt.json'
    $rc = [IO.File]::ReadAllText($rcPath)
    [IO.File]::WriteAllText($rcPath, $rc.Replace('"status":"unchanged"', '"status":"bogus"').Replace('"status":"changed"', '"status":"bogus"'))
    $block4 = Build-RosterSidecar -ProjectRoot $drive -OutDir $out -EnrollFile $enroll -Started $started
    Assert-Side (@((ConvertFrom-Json -InputObject ([IO.File]::ReadAllText($idxPath))).receipts).Count -eq 0 -and $block4.rejected -ge 1) 'S7 a receipt with an unknown status is refused'
    [IO.File]::WriteAllText($rcPath, $rc)
    # enrolment missing
    $block5 = Build-RosterSidecar -ProjectRoot $drive -OutDir (Join-Path $base 'out2') -EnrollFile (Join-Path $hookDir 'NOPE.txt') -Started $started
    Assert-Side ($block5.Contains('error') -and -not (Test-Path -LiteralPath (Join-Path $base 'out2'))) 'S8 without an enrolment file nothing is written and the block says why'
    # the payload of a snapshot is never rewritten, even if the file on Drive later changes
    $firstPayload = Join-Path $out ("roster_$(@($index.files)[0].sha256).json")
    $t0 = (Get-Item -LiteralPath $firstPayload).LastWriteTimeUtc.Ticks
    [void](Build-RosterSidecar -ProjectRoot $drive -OutDir $out -EnrollFile $enroll -Started $started)
    Assert-Side ((Get-Item -LiteralPath $firstPayload).LastWriteTimeUtc.Ticks -eq $t0) 'S9 an immutable payload is not rewritten'
    # a snapshot whose rows carry no settings at all (the unreadable-chart placeholder and the partial-observation marker) must be accepted: strict-mode enumeration of an empty object once refused it
    $g = ConvertFrom-Json -InputObject $good
    $empty = { param([string]$Expert, [string]$Flag) [ordered]@{ chart_id = (Get-RosterSha256Hex ('chart|' + $Expert)); expert = $Expert; host_symbol = 'UNKNOWN'; host_minutes = '1'; role = 'unknown'; magic = ''; source_account = ''; source_server = ''; source_magics = @(); settings = [ordered]@{}; settings_hash = (Get-RosterSha256Hex ''); flags = @($Flag) } }
    $rows = @((& $empty 'PARTIAL_EVIDENCE' 'partial_evidence'), (& $empty 'UNPARSED_CHART' 'chart_unparsed'))
    $lines = @(foreach ($r in $rows) { @($r.chart_id, $r.expert, $r.host_symbol, $r.host_minutes, $r.role, $r.magic, $r.source_account, $r.source_server, '', $r.settings_hash, ($r.flags -join ',')) -join '|' })
    $inv = Get-RosterSha256Hex ((@($g.schema, $g.machine_id, $g.terminal, $g.account, $g.server, $g.profile_id) + $lines) -join "`n")
    $obsE = [datetime]::UtcNow.AddMinutes(-1).ToString('yyyy-MM-ddTHH:mm:ss.fffffff', [Globalization.CultureInfo]::InvariantCulture) + 'Z'
    $snapE = [ordered]@{ schema = $g.schema; machine_id = $g.machine_id; terminal = $g.terminal; account = $g.account; server = $g.server; profile_id = $g.profile_id; observed_utc = $obsE; complete = $true; inventory_hash = $inv; exporter = 'test'; rows = $rows }
    [IO.File]::WriteAllText((Join-Path $bad 'emptysettings.snapshot.json'), (ConvertTo-Json -InputObject $snapE -Compress -Depth 6), (New-Object Text.UTF8Encoding($false)))
    $outE = Join-Path $base 'outE'; [void][IO.Directory]::CreateDirectory($outE)
    $blockE = Build-RosterSidecar -ProjectRoot $drive -OutDir $outE -EnrollFile $enroll -Started ([datetime]::UtcNow)
    $indexE = ConvertFrom-Json -InputObject ([IO.File]::ReadAllText((Join-Path $outE 'mt4dash_roster_index.json')))
    Assert-Side (@($indexE.files).Count -eq 3 -and $blockE.rejected -eq 0) 'S10 a snapshot whose rows carry no settings (unreadable chart, partial observation) is accepted'
    Remove-Item -LiteralPath (Join-Path $bad 'emptysettings.snapshot.json') -Force
    if ($KeepOutput) { Remove-Item -LiteralPath $KeepOutput -Recurse -Force -ErrorAction SilentlyContinue; Copy-Item -LiteralPath $out -Destination $KeepOutput -Recurse; [IO.File]::WriteAllText((Join-Path $KeepOutput '_enrolled.txt'), [IO.File]::ReadAllText($enroll)) }
} finally {
    $full = [IO.Path]::GetFullPath($base)
    if ([IO.Path]::GetDirectoryName($full) -ceq $here -and [IO.Path]::GetFileName($full) -cmatch '^scratch-side-[a-f0-9]{32}$' -and (Test-Path -LiteralPath $full)) { Remove-Item -LiteralPath $full -Recurse -Force }
}
