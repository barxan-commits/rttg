#requires -Version 5.1
# Isolated test of Roster-SyncHook.ps1 against a synthetic installation and a synthetic "Drive" folder. Touches nothing outside its scratch folder.
[CmdletBinding()]
param([string]$ExporterPath = '')
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
# Windows PowerShell 5.1 does not always evaluate $PSScriptRoot inside a parameter default (it is empty when the script is started through -Command, dot-sourced or from an editor): resolve the defaults here, in the body
$here = if ($PSScriptRoot) { $PSScriptRoot } elseif ($MyInvocation.MyCommand.Path) { Split-Path -Parent $MyInvocation.MyCommand.Path } else { (Get-Location).Path }
if (-not $ExporterPath) { $ExporterPath = [IO.Path]::GetFullPath([IO.Path]::Combine($here, '..', 'producer', 'Export-SavedRoster.ps1')) }
if (-not (Test-Path -LiteralPath $ExporterPath -PathType Leaf)) { throw "Exporter not found: $ExporterPath (pass -ExporterPath)" }
$base = Join-Path $here ('scratch-hook-' + [guid]::NewGuid().ToString('N'))
$mock = Join-Path $base 'terminal'
$drive = Join-Path $base 'drive\MT4_Terminals'
$hookDir = Join-Path $base 'hook'
$stageRoot = Join-Path $base 'stage'
$reports = Join-Path $mock 'MQL4\Files\GPT_REPORTS'
$charts = Join-Path $mock 'profiles\Default'
$script:fails = 0
function Assert-Hook([bool]$Ok, [string]$Case) { if (-not $Ok) { $script:fails++; Write-Output "FAIL $Case"; throw "FAILED $Case" } Write-Output "PASS $Case" }
function New-Chart([string]$Name, [string]$Expert, [string[]]$Inputs) {
    $lines = @('<chart>', 'symbol=XAUUSD', 'period=5', 'scale=2', '<window>', '</window>', '<expert>', "name=$Expert", 'flags=279', 'window_num=0', '<inputs>') + $Inputs + @('</inputs>', '</expert>', '</chart>')
    [IO.File]::WriteAllLines((Join-Path $charts "$Name.chr"), [string[]]$lines, [Text.Encoding]::ASCII)
}
function Set-Collector { [IO.File]::WriteAllLines((Join-Path $reports 'demo_collector_status.txt'), @('Terminal: Terminal_7', 'Account: 100001', 'Server: Example-Demo')) }
try {
    foreach ($f in @($reports, $charts, $drive, $hookDir, $stageRoot)) { [void][IO.Directory]::CreateDirectory($f) }
    [IO.File]::WriteAllText((Join-Path $mock 'profiles\lastprofile.ini'), 'Default', [Text.Encoding]::Unicode)
    Set-Collector
    New-Chart 'chart01' 'Example_Fader' @('InpMagicNumber=200', 'InpMasterMagicNumber=111', 'InpMasterMagicList=101', 'InpLotMultiplier=1.0')
    Copy-Item -LiteralPath $ExporterPath -Destination (Join-Path $hookDir 'Export-SavedRoster.ps1')
    Copy-Item -LiteralPath (Join-Path $here 'Roster-SyncHook.ps1') -Destination (Join-Path $hookDir 'Roster-SyncHook.ps1')
    . (Join-Path $hookDir 'Roster-SyncHook.ps1')
    $enroll = Join-Path $hookDir 'ROSTER_ENROLLED.txt'
    [IO.File]::WriteAllLines($enroll, @('# profile | account | collector terminal | broker server | machine alias | logical folder', 'HOME | 100001 | Terminal_7 | Example-Demo | LAB-PC | Terminal_7',
        'VPS | 100003 | Terminal_9 | Example-Demo | LAB-VPS | Terminal_9', 'garbage line', 'HOME | notanumber | T | S | M'))
    $active = @{ '100001' = [pscustomobject]@{ Account = '100001'; DataPath = $mock; Hash = 'ABCDEF' } }
    $map = [ordered]@{ '100001' = 'Terminal_7' }
    $call = { Invoke-RosterHook -Active $active -AccountMap $map -ProjectRoot $drive -Profile 'HOME' -HookRoot $hookDir -StageRoot $stageRoot }
    $rdir = Join-Path $drive 'Terminal_7\Roster'

    [IO.File]::WriteAllText((Join-Path $hookDir 'ROSTER_HOOK_OFF.txt'), 'off')
    $r = & $call
    Assert-Hook ($r -like '*switched off*' -and -not (Test-Path -LiteralPath (Join-Path $drive 'Terminal_7')) -and -not (Test-Path -LiteralPath (Join-Path $drive '_roster_status_HOME.txt'))) 'H1 the kill-switch file turns the hook off and nothing is written'
    Remove-Item -LiteralPath (Join-Path $hookDir 'ROSTER_HOOK_OFF.txt')

    $r = & $call
    $snaps = @(Get-ChildItem -LiteralPath $rdir -Filter '*.snapshot.json' -File)
    $ack = @(Get-Content -LiteralPath (Get-ChildItem -LiteralPath $stageRoot -Recurse -Filter 'acked.txt')[0].FullName)
    Assert-Hook ($snaps.Count -eq 1 -and $ack.Count -eq 1 -and $ack[0].StartsWith((Get-RosterHash $snaps[0].FullName)) -and $r -like '*1 installation*') 'H2 first run publishes the snapshot and acknowledges it only after the Drive copy reads back identical'
    $rcText = [IO.File]::ReadAllText((Join-Path $rdir 'roster_receipt.json'))
    Assert-Hook ($rcText -match '"status":"changed"' -and $rcText -match '"account":"100001"') 'H3 the receipt is published next to the snapshot'
    $st = [IO.File]::ReadAllText((Join-Path $drive '_roster_status_HOME.txt'))
    Assert-Hook ($st -match 'Run UTC: \d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ' -and $st -match 'Terminal_7 account=100001 scan=changed uploaded=1 pending=0' -and $st -notmatch 'Terminal_9') 'H4 the status file is UTC dated, lists only this PC profile and never lists the VPS line'

    Start-Sleep -Milliseconds 50
    $r = & $call
    $rcText2 = [IO.File]::ReadAllText((Join-Path $rdir 'roster_receipt.json'))
    Assert-Hook (@(Get-ChildItem -LiteralPath $rdir -Filter '*.snapshot.json' -File).Count -eq 1 -and $rcText2 -match '"status":"unchanged"' -and $rcText2 -ne $rcText) 'H5 an unchanged scan publishes no snapshot but replaces the receipt (proof of freshness)'

    New-Chart 'chart01' 'Example_Fader' @('InpMagicNumber=200', 'InpMasterMagicNumber=111', 'InpMasterMagicList=101,102', 'InpLotMultiplier=1.0')
    $r = & $call
    Assert-Hook (@(Get-ChildItem -LiteralPath $rdir -Filter '*.snapshot.json' -File).Count -eq 2) 'H6 a changed saved profile adds a second snapshot; the first is kept'

    # Drive unavailable: a FILE sits where the folder must be
    New-Chart 'chart01' 'Example_Fader' @('InpMagicNumber=200', 'InpMasterMagicNumber=111', 'InpMasterMagicList=101,102,103', 'InpLotMultiplier=1.0')
    $keep = Join-Path $drive 'Terminal_7\Roster.moved'
    Move-Item -LiteralPath $rdir -Destination $keep
    [IO.File]::WriteAllText($rdir, 'blocked')
    $r = & $call
    $st = [IO.File]::ReadAllText((Join-Path $drive '_roster_status_HOME.txt'))
    Assert-Hook ($st -match 'pending=1' -and $st -match 'publish=destination_unavailable') 'H7 a Drive outage leaves the snapshot pending and says so'
    Remove-Item -LiteralPath $rdir -Force
    Move-Item -LiteralPath $keep -Destination $rdir
    $r = & $call
    Assert-Hook (@(Get-ChildItem -LiteralPath $rdir -Filter '*.snapshot.json' -File).Count -eq 3) 'H8 the pending snapshot is retried and published on the next run'

    # a different file already on Drive under the same name is never overwritten
    $victim = @(Get-ChildItem -LiteralPath $rdir -Filter '*.snapshot.json' -File | Sort-Object Name)[0]
    $orig = [IO.File]::ReadAllBytes($victim.FullName)
    $stageSnap = @(Get-ChildItem -LiteralPath $stageRoot -Recurse -Filter $victim.Name)[0]
    [IO.File]::WriteAllText($victim.FullName, 'tampered')
    Remove-Item -LiteralPath (Get-ChildItem -LiteralPath $stageRoot -Recurse -Filter 'acked.txt')[0].FullName
    $r = & $call
    $st = [IO.File]::ReadAllText((Join-Path $drive '_roster_status_HOME.txt'))
    Assert-Hook ([IO.File]::ReadAllText($victim.FullName) -eq 'tampered' -and $st -match 'publish=drive_file_differs') 'H9 a differing file already on Drive is reported and never overwritten'
    [IO.File]::WriteAllBytes($victim.FullName, $orig)
    Remove-Item -LiteralPath $victim.FullName
    $r = & $call
    Assert-Hook (Test-Path -LiteralPath $victim.FullName) 'H10 a snapshot removed from Drive is published again (healing)'

    # failed scan: a stale collector status
    [IO.File]::SetLastWriteTimeUtc((Join-Path $reports 'demo_collector_status.txt'), [datetime]::UtcNow.AddMinutes(-30))
    $before = @(Get-ChildItem -LiteralPath $rdir -Filter '*.snapshot.json' -File).Count
    $r = & $call
    $rcText3 = [IO.File]::ReadAllText((Join-Path $rdir 'roster_receipt.json'))
    Assert-Hook ($rcText3 -match '"status":"failed"' -and $rcText3 -match '"reason":"collector_stale"' -and @(Get-ChildItem -LiteralPath $rdir -Filter '*.snapshot.json' -File).Count -eq $before) 'H11 a failed scan publishes a dated failed receipt and leaves every snapshot as it was'
    Set-Collector

    # installation not found / not mapped / not enrolled
    $r = Invoke-RosterHook -Active @{} -AccountMap $map -ProjectRoot $drive -Profile 'HOME' -HookRoot $hookDir -StageRoot $stageRoot
    $rcText4 = [IO.File]::ReadAllText((Join-Path $rdir 'roster_receipt.json'))
    Assert-Hook ($rcText4 -match '"reason":"installation_not_found"' -and $rcText4 -match '"status":"failed"') 'H12 an enrolled account that no installation reports is a dated failure, not silence'
    [IO.File]::WriteAllLines($enroll, @('HOME | 100001 | Terminal_7 | Example-Demo | LAB-PC'))
    $r = Invoke-RosterHook -Active $active -AccountMap ([ordered]@{}) -ProjectRoot $drive -Profile 'HOME' -HookRoot $hookDir -StageRoot $stageRoot
    $st = [IO.File]::ReadAllText((Join-Path $drive '_roster_status_HOME.txt'))
    Assert-Hook ($st -match 'account=100001 scan=failed: not_mapped') 'H13 an enrolled account without a sync folder is reported as not mapped'
    # an installation that merely APPEARS (100001 is running) but is no longer enrolled is not scanned: its receipt and snapshots stay exactly as they were
    $rc7 = Join-Path $rdir 'roster_receipt.json'; $rcTicks = (Get-Item -LiteralPath $rc7).LastWriteTimeUtc.Ticks; $rcBytes = [IO.File]::ReadAllText($rc7); $snapsBefore = @(Get-ChildItem -LiteralPath $rdir -Filter '*.snapshot.json' -File).Count
    Start-Sleep -Milliseconds 50
    [IO.File]::WriteAllLines($enroll, @('HOME | 100009 | Terminal_X | Example-Demo | LAB-PC | Terminal_X'))
    $r = Invoke-RosterHook -Active $active -AccountMap $map -ProjectRoot $drive -Profile 'HOME' -HookRoot $hookDir -StageRoot $stageRoot
    $rcX = Join-Path $drive 'Terminal_X\Roster\roster_receipt.json'
    Assert-Hook ((Get-Item -LiteralPath $rc7).LastWriteTimeUtc.Ticks -eq $rcTicks -and [IO.File]::ReadAllText($rc7) -ceq $rcBytes -and @(Get-ChildItem -LiteralPath $rdir -Filter '*.snapshot.json' -File).Count -eq $snapsBefore -and (-not (Test-Path -LiteralPath $rcX) -or ([IO.File]::ReadAllText($rcX) -match '"status":"failed"'))) 'H14 only enrolled lines are read: a running installation that is not enrolled is not scanned (receipt and snapshots untouched), an enrolled one that is not found is a failed receipt'
    [IO.File]::WriteAllLines($enroll, @())
    $r = Invoke-RosterHook -Active $active -AccountMap $map -ProjectRoot $drive -Profile 'HOME' -HookRoot $hookDir -StageRoot $stageRoot
    Assert-Hook ($r -like '*0 installation*') 'H15 an empty enrolment list scans nothing'
    Assert-Hook (@(Get-ChildItem -LiteralPath $base -Recurse -Filter '*.part' -File).Count -eq 0) 'H16 no temporary .part file is left behind'
    Assert-Hook ((Get-Content -LiteralPath (Join-Path $here 'Roster-SyncHook.ps1') -Raw) -notmatch '(?m)^Set-StrictMode') 'H17 dot-sourcing the hook sets no strict mode in the sync script that loads it'
    # a snapshot that was NOT written by the exporter (the staged backlog) is published from the stage folder like any other: copied, read back, acknowledged, never overwriting
    [IO.File]::WriteAllLines($enroll, @('HOME | 100001 | Terminal_7 | Example-Demo | LAB-PC | Terminal_7'))
    $bk = Get-RosterBucket 'LAB-PC' 'Terminal_7' 'Example-Demo' '100001'; $stg = Join-Path $stageRoot $bk.Substring(0, 16); [void][IO.Directory]::CreateDirectory($stg)
    $seed = $bk + '.639329759400000000.snapshot.json'; [IO.File]::WriteAllText((Join-Path $stg $seed), '{"schema":"mt4.roster.snapshot.v1","note":"seeded"}', (New-Object Text.UTF8Encoding($false)))
    $r = & $call
    $pub = Join-Path $rdir $seed
    Assert-Hook ((Test-Path -LiteralPath $pub) -and (Get-RosterHash $pub) -eq (Get-RosterHash (Join-Path $stg $seed)) -and ([IO.File]::ReadAllText((Join-Path $stg 'acked.txt')) -match [regex]::Escape($seed))) 'H18 a snapshot placed in the stage folder (the staged backlog) is published with read-back and acknowledged'
    [IO.File]::WriteAllText($pub, '{"tampered":true}')
    $r = & $call
    Assert-Hook (([IO.File]::ReadAllText($pub)) -ceq '{"tampered":true}') 'H19 a published file is never overwritten, not even by a different local copy of the same name'
} finally {
    $full = [IO.Path]::GetFullPath($base)
    if ([IO.Path]::GetDirectoryName($full) -ceq $here -and [IO.Path]::GetFileName($full) -cmatch '^scratch-hook-[a-f0-9]{32}$' -and (Test-Path -LiteralPath $full)) { Remove-Item -LiteralPath $full -Recurse -Force }
}
