#requires -Version 5.1
[CmdletBinding()]
param([switch]$WriteExample)
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
$base=Join-Path $PSScriptRoot ('scratch-'+[guid]::NewGuid().ToString('N'))
$root=Join-Path $base 'mock'
$dest=Join-Path $base 'private'
$reports=Join-Path $root 'MQL4\Files\GPT_REPORTS'
$charts=Join-Path $root 'profiles\Default'
$select=Join-Path $root 'profiles\lastprofile.ini'
$export=Join-Path $PSScriptRoot 'Export-SavedRoster.ps1'
$params=@{ DataDirectory=$root; StageDirectory=$dest; PrivateDemoStaging=$true; Terminal='Terminal_7'; MachineId='LAB'; Account='100001'; Server='Example-Demo' }
function Assert-Roster([bool]$Ok,[string]$Case) {
    if (!$Ok) { throw "FAILED $Case" }
    Write-Output "PASS $Case"
}
function Get-Snapshots { Get-ChildItem -LiteralPath $dest -Filter '*.snapshot.json' -File | Sort-Object Name }
function Get-Latest { ConvertFrom-Json -InputObject ([IO.File]::ReadAllText(@(Get-Snapshots)[-1].FullName)) }
function Assert-Refusal([string]$Case) {
    $before=@(Get-Snapshots).Count
    $caught=$false
    try { $null=& $export @params } catch { $caught=$true }
    Assert-Roster ($caught -and @(Get-Snapshots).Count -eq $before) $Case
}
function New-ExampleChart([string]$Name,[string]$Expert,[string[]]$Inputs,[string]$Scale='2') {
    $lines=@('<chart>','symbol=XAUUSD','period=5',"scale=$Scale",'<window>','</window>','<expert>',"name=$Expert",'flags=279','window_num=0','<inputs>')+$Inputs+@('</inputs>','</expert>','</chart>')
    [IO.File]::WriteAllLines((Join-Path $charts "$Name.chr"),[string[]]$lines,[Text.Encoding]::ASCII)
}
function New-FaderExample([string]$Multiplier,[string]$Scale='2') {
    New-ExampleChart 'chart02' 'Example_Fader' @('InpMagicNumber=200','InpMasterMagicNumber=111','InpMasterMagicList=102,101',"InpLotMultiplier=$Multiplier",'InpMaximumTotalLots=0.2','InpUseExposureLimits=false','Password=DO_NOT_EXPORT','Note=DO_NOT_EXPORT','ApiKey=DO_NOT_EXPORT') $Scale
}
try {
    foreach ($f in @($charts,$reports,$dest)) { [void][IO.Directory]::CreateDirectory($f) }
    [IO.File]::WriteAllText($select,'Default',[Text.Encoding]::Unicode)
    $report=Join-Path $reports 'demo_collector_status.txt'
    [IO.File]::WriteAllLines($report,@('Terminal: Terminal_7','Account: 100001','Server: Example-Demo'))
    New-ExampleChart 'chart01' 'Example_Matrix_Master' @('EnableMethod1=true','MagicMethod1=101','EnableMethod2=true','MagicMethod2=102','EnableMethod3=false','MagicMethod3=103')
    New-FaderExample '1.0'
    New-ExampleChart 'chart03' 'Example_Receiver' @('ReceiverMagic=300','ExpectedSourceServer=Second-Demo','ExpectedSourceAccount=100002','SourceFaderMagic=200','LotMultiplier=2.0','SourceSymbol=XAUUSD','ReceiverSymbol=XAUUSD','ObserveOnly=true')
    New-ExampleChart 'chart04' 'Example_RemoteReverse' @('InpMagic=400')
    $s=& $export @params
    $data=Get-Latest
    Assert-Roster ($s.changed -and $s.parsed -eq 4 -and $s.rows -eq 5 -and $data.complete) 'attach and enabled method IDs'
    $fader=$data.rows[2]
    Assert-Roster ($fader.magic -eq '200' -and ($fader.source_magics -join ',') -eq '101,102' -and $fader.source_account -ceq $params.Account -and $fader.settings.InpUseExposureLimits -eq 'false') 'list precedence and disabled cap'
    Assert-Roster ($data.rows[3].source_account -eq '100002' -and $data.rows[3].role -eq 'receiver' -and $data.rows[4].flags -contains 'remote_unresolved') 'receiver source and unresolved remote'
    $snapFile=@(Get-Snapshots)[-1].FullName
    Assert-Roster (![IO.File]::ReadAllText($snapFile).Contains(':null') -and $data.rows[3].settings.ObserveOnly -eq 'true') 'absent inputs omitted and observation switch retained'
    Assert-Roster (![IO.File]::ReadAllText($snapFile).Contains('DO_NOT_EXPORT') -and ![IO.File]::ReadAllText($snapFile).Contains($PSScriptRoot)) 'sensitive fields and paths excluded'
    $s=& $export @params
    Assert-Roster (!$s.changed -and $s.parsed -eq 0 -and @(Get-Snapshots).Count -eq 1) 'cache avoids unchanged chart reads'
    New-FaderExample '1.0' '200'
    $s=& $export @params
    Assert-Roster (!$s.changed -and $s.parsed -eq 1) 'layout-only changes ignored'
    New-FaderExample '1.75'
    $s=& $export @params
    Assert-Roster ($s.changed -and $s.parsed -eq 1 -and (Get-Latest).rows[2].settings.InpLotMultiplier -eq '1.75' -and $data.rows[2].settings.InpLotMultiplier -eq '1.0') 'version changed with preserved history'
    $s=& $export @params -FullCheck
    Assert-Roster (!$s.changed -and $s.parsed -eq 4) 'forced full scan same fingerprint'
    $faderFile=Join-Path $charts 'chart02.chr'
    $beforeRevision=(Get-Latest).rows[2].settings.extra_revision
    [IO.File]::WriteAllText($faderFile,[IO.File]::ReadAllText($faderFile).Replace('Password=DO_NOT_EXPORT','Password=DIFFERENT_SECRET_VALUE'))
    $s=& $export @params
    Assert-Roster (!$s.changed) 'excluded secret ignored'
    [IO.File]::WriteAllText($faderFile,[IO.File]::ReadAllText($faderFile).Replace('</inputs>',("NewStrategyField=PRIVATE_TEST_VALUE"+[char]10+'</inputs>')))
    $s=& $export @params
    Assert-Roster ($s.changed -and (Get-Latest).rows[2].settings.extra_revision -cne $beforeRevision -and ![IO.File]::ReadAllText(@(Get-Snapshots)[-1].FullName).Contains('PRIVATE_TEST_VALUE')) 'unlisted setting detected, omitted from snapshot'
    New-ExampleChart 'chart05' 'Unknown_Engine' @('Magic=200')
    $s=& $export @params
    Assert-Roster ((Get-Latest).rows[5].flags -contains 'role_unknown' -and (Get-Latest).rows[2].flags -contains 'duplicate_magic') 'conflicts flagged'
    [IO.File]::WriteAllLines((Join-Path $charts 'chart05.chr'),@('<chart>','<window>','</window>','</chart>'))
    $s=& $export @params
    Assert-Roster ($s.rows -eq 5 -and (Get-Latest).rows[2].flags -notcontains 'duplicate_magic') 'detachment and duplicate warning cleared'
    [IO.File]::WriteAllLines((Join-Path $charts 'chart06.chr'),@('<chart>','symbol=XAUUSD','period=60','</chart>'))
    $s=& $export @params
    Assert-Roster (!$s.changed -and $s.rows -eq 5) 'empty MT4 placeholder chart ignored'
    # ---- v1.2 additions: receipts, semantic change detection, binary fingerprints, unreadable charts, lost cache, refusals with dated receipts
    function Get-Receipt { ConvertFrom-Json -InputObject ([IO.File]::ReadAllText((@(Get-ChildItem -LiteralPath $dest -Filter '*.receipt.json' -File | Sort-Object LastWriteTimeUtc -Descending))[0].FullName)) }
    $rc=Get-Receipt
    $rcText=[IO.File]::ReadAllText((@(Get-ChildItem -LiteralPath $dest -Filter '*.receipt.json' -File | Sort-Object LastWriteTimeUtc -Descending))[0].FullName)
    Assert-Roster ($rc.schema -eq 'mt4.roster.receipt.v1' -and $rc.status -eq 'unchanged' -and $rc.rows -eq 5 -and $rc.key_id -match '^[0-9a-f]{16}$' -and $rcText -match '"scan_utc":"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{7}Z"') 'receipt proves an unchanged scan without a new snapshot'
    $snapCount=@(Get-Snapshots).Count
    Assert-Roster ((Get-Latest).semantic_hash -eq $rc.semantic_hash -and (Get-Latest).key_id -eq $rc.key_id) 'snapshot and receipt carry the same semantic hash and key id'
    # renumbering a chart file (MT4 does this when a chart is closed) changes the chart id but not the strategy
    Move-Item -LiteralPath (Join-Path $charts 'chart04.chr') -Destination (Join-Path $charts 'chart09.chr')
    $s=& $export @params
    Assert-Roster (!$s.changed -and $s.parsed -eq 1 -and @(Get-Snapshots).Count -eq $snapCount) 'renumbered chart file writes no new snapshot'
    Move-Item -LiteralPath (Join-Path $charts 'chart09.chr') -Destination (Join-Path $charts 'chart04.chr')
    $s=& $export @params
    # switching to a profile that holds identical charts is not a change
    $alt=Join-Path $root 'profiles\Alt'; [void][IO.Directory]::CreateDirectory($alt)
    foreach ($f in Get-ChildItem -LiteralPath $charts -Filter '*.chr' -File) { Copy-Item -LiteralPath $f.FullName -Destination (Join-Path $alt $f.Name) }
    [IO.File]::WriteAllText($select,'Alt',[Text.Encoding]::Unicode)
    $s=& $export @params
    Assert-Roster (!$s.changed -and @(Get-Snapshots).Count -eq $snapCount) 'profile switch with identical charts writes no new snapshot'
    [IO.File]::WriteAllText($select,'Default',[Text.Encoding]::Unicode)
    $s=& $export @params
    Remove-Item -LiteralPath $alt -Recurse -Force
    # compiled expert fingerprint
    $experts=Join-Path $root 'MQL4\Experts'; [void][IO.Directory]::CreateDirectory($experts)
    [IO.File]::WriteAllBytes((Join-Path $experts 'Example_Fader.ex4'),[byte[]](1..40))
    $s=& $export @params
    $row=@((Get-Latest).rows | Where-Object { $_.magic -eq '200' })[0]
    Assert-Roster ($s.changed -and $row.binary_sha256 -match '^[0-9a-f]{64}$') 'compiled expert fingerprint appears as a version change'
    $firstBinary=$row.binary_sha256
    $s=& $export @params
    Assert-Roster (!$s.changed) 'unchanged binary writes nothing'
    [IO.File]::WriteAllBytes((Join-Path $experts 'Example_Fader.ex4'),[byte[]](50..120))
    $s=& $export @params
    Assert-Roster ($s.changed -and @((Get-Latest).rows | Where-Object { $_.magic -eq '200' })[0].binary_sha256 -ne $firstBinary) 'replaced binary under an unchanged name is detected'
    # an unreadable chart no longer stops the scan: it becomes a flagged placeholder next to the readable rows
    New-ExampleChart 'chart07' 'Bad Name!!' @('Magic=777')
    New-ExampleChart 'chart08' 'Example_Fader (copy)' @('InpMagicNumber=201','InpMasterMagicNumber=111','InpMasterMagicList=101')
    $s=& $export @params
    $latest=Get-Latest
    $placeholder=@($latest.rows | Where-Object { $_.flags -contains 'chart_unparsed' })
    Assert-Roster ($s.changed -and $placeholder.Count -eq 1 -and $placeholder[0].flags -contains 'unparsed_unsupported_name' -and @($latest.rows | Where-Object { $_.magic -eq '201' }).Count -eq 1) 'unreadable chart becomes a flagged placeholder; a new strategy beside it is still exported (brackets in a name included)'
    Remove-Item -LiteralPath (Join-Path $charts 'chart07.chr'),(Join-Path $charts 'chart08.chr') -Force
    $s=& $export @params
    # a repeated input line used to abort the scan; now it is one flagged placeholder
    New-ExampleChart 'chart07' 'Example_Fader' @('InpMagicNumber=202','InpMagicNumber=203')
    $s=& $export @params
    Assert-Roster (@((Get-Latest).rows | Where-Object { $_.flags -contains 'unparsed_repeated_setting' }).Count -eq 1) 'repeated input line is a flagged placeholder, not an aborted scan'
    Remove-Item -LiteralPath (Join-Path $charts 'chart07.chr') -Force
    $s=& $export @params
    # a lost or damaged cache is a labelled new baseline (new key id), never a stopped scan
    $keyBefore=(Get-Receipt).key_id
    $cacheFile=@(Get-ChildItem -LiteralPath $dest -Filter '*.cache.json' -File)[0].FullName
    [IO.File]::WriteAllText($cacheFile,'{ not json')
    $s=& $export @params
    Assert-Roster ((Get-Receipt).key_id -ne $keyBefore -and (Get-Latest).key_id -eq (Get-Receipt).key_id -and $s.parsed -ge 4) 'damaged cache starts a new key epoch and a full scan'
    # refusals leave a dated failed receipt and no snapshot
    $count=@(Get-Snapshots).Count
    [IO.File]::SetLastWriteTimeUtc($report,[datetime]::UtcNow.AddMinutes(-20))
    $caught=$false; try { $null=& $export @params } catch { $caught=$true }
    $rc=Get-Receipt
    Assert-Roster ($caught -and $rc.status -eq 'failed' -and $rc.reason -eq 'collector_stale' -and @(Get-Snapshots).Count -eq $count) 'stale collector is refused and leaves a failed receipt'
    [IO.File]::SetLastWriteTimeUtc($report,[datetime]::UtcNow)
    [IO.File]::WriteAllLines($report,@('Terminal: Terminal_7','Account: 100001','Server: Example-Demo','account_type: real'))
    $caught=$false; try { $null=& $export @params } catch { $caught=$true }
    Assert-Roster ($caught -and (Get-Receipt).reason -eq 'live_context_refused') 'a live context is refused'
    [IO.File]::WriteAllLines($report,@('Terminal: Terminal_7','Account: 100001','Server: Example-Demo'))
    $s=& $export @params
    Assert-Roster ((Get-Receipt).status -eq 'unchanged' -and (Get-Receipt).reason -eq '') 'the next good scan clears the failure'
    $params.Account='100002'
    Assert-Refusal 'identity mismatch'
    Assert-Roster ((Get-Receipt).reason -eq 'collector_identity_mismatch') 'identity mismatch leaves a failed receipt with its reason'
    $params.Account='100001'
    $params.StageDirectory=$charts
    Assert-Refusal 'terminal output path blocked'
    $params.StageDirectory=$dest
    [IO.File]::WriteAllText($select,'..\other')
    Assert-Refusal 'unsafe profile selection'
    [IO.File]::WriteAllText($select,'Default')
    [IO.File]::WriteAllText((Join-Path $charts 'chart01.chr'),'<chart><window>')
    $s=& $export @params
    $ph=@((Get-Latest).rows | Where-Object { $_.flags -contains 'unparsed_unfinished_chart' })
    Assert-Roster ($s.changed -and $ph.Count -eq 1 -and @((Get-Latest).rows | Where-Object { $_.magic -eq '200' }).Count -eq 1) 'truncated chart is a flagged placeholder; the other charts are still reported (the consumer treats such a snapshot as blind for absences)'
    # an edited .set file on disk has no effect until MT4 applies it: only the saved profile is read
    $presets=Join-Path $root 'MQL4\Presets'; [void][IO.Directory]::CreateDirectory($presets)
    [IO.File]::WriteAllLines((Join-Path $presets 'Example_Fader.set'),@('InpMagicNumber=999','InpLotMultiplier=9.0'))
    $snapsBefore=@(Get-Snapshots).Count
    $s=& $export @params
    Assert-Roster (!$s.changed -and @(Get-Snapshots).Count -eq $snapsBefore -and !([IO.File]::ReadAllText(@(Get-Snapshots)[-1].FullName).Contains('999'))) 'X1 an edited .set file on disk is not read: only the saved profile counts'
    # reviewed controller maps: a controller whose method magics are not in its saved inputs is expanded only with an owner-approved map bound to the account, the expert name AND the compiled build
    $mapFile=Join-Path $base 'controller_maps.txt'; $mp=@{}; foreach ($k in $params.Keys) { $mp[$k]=$params[$k] }; $mp['ControllerMapFile']=$mapFile
    $sha=[Security.Cryptography.SHA256]::Create()
    function Get-Sha([byte[]]$b) { [BitConverter]::ToString($sha.ComputeHash($b)).Replace('-','').ToLowerInvariant() }
    New-ExampleChart 'chart20' 'Example_Matrix_Controller' @('InpNote=no magic number here')
    $ex4=Join-Path $experts 'Example_Matrix_Controller.ex4'; [IO.File]::WriteAllBytes($ex4,[byte[]](1..60)); $build1=Get-Sha ([byte[]](1..60))
    $s=& $export @mp
    $ctl=@((Get-Latest).rows | Where-Object { $_.expert -eq 'Example_Matrix_Controller' })
    Assert-Roster ($ctl.Count -eq 1 -and $ctl[0].magic -eq '' -and $ctl[0].flags -contains 'magic_unknown' -and $ctl[0].binary_sha256 -eq $build1) 'M1 a controller without a reviewed map stays one held row (magic unknown)'
    [IO.File]::WriteAllLines($mapFile,@('# reviewed 2026-12-16',"100001 | Example_Matrix_Controller | $build1 | 703,701,702 | test map"))
    $s=& $export @mp
    $ctl=@((Get-Latest).rows | Where-Object { $_.expert -eq 'Example_Matrix_Controller' })
    Assert-Roster ($s.changed -and $ctl.Count -eq 3 -and (($ctl | ForEach-Object { $_.magic } | Sort-Object) -join ',') -eq '701,702,703' -and @($ctl | Where-Object { @($_.flags).Count -ne 0 }).Count -eq 0 -and $ctl[0].settings.controller_map -match '^[0-9a-f]{12}$') 'M2 a reviewed map bound to the account, name and build expands the controller into its method magics (no flag, map id recorded)'
    [IO.File]::WriteAllBytes($ex4,[byte[]](61..130))
    $s=& $export @mp
    $ctl=@((Get-Latest).rows | Where-Object { $_.expert -eq 'Example_Matrix_Controller' })
    Assert-Roster ($s.changed -and $ctl.Count -eq 1 -and $ctl[0].flags -contains 'controller_map_stale' -and $ctl[0].flags -contains 'magic_unknown') 'M3 a replaced binary is never expanded with the old map: held again and labelled stale'
    [IO.File]::WriteAllBytes($ex4,[byte[]](1..60))
    [IO.File]::WriteAllLines($mapFile,@("100002 | Example_Matrix_Controller | $build1 | 701,702,703"))
    $s=& $export @mp
    $ctl=@((Get-Latest).rows | Where-Object { $_.expert -eq 'Example_Matrix_Controller' })
    Assert-Roster ($ctl.Count -eq 1 -and $ctl[0].flags -contains 'magic_unknown' -and !($ctl[0].flags -contains 'controller_map_stale')) 'M4 a map approved for another account is not applied'
    [IO.File]::WriteAllLines($mapFile,@("100001 | Example_Matrix_Controller | $build1 | 701,abc,703"))
    $s=& $export @mp
    $ctl=@((Get-Latest).rows | Where-Object { $_.expert -eq 'Example_Matrix_Controller' })
    Assert-Roster ($ctl.Count -eq 1 -and $ctl[0].flags -contains 'magic_unknown') 'M5 a map line with an unreadable magic is ignored as a whole'
    [IO.File]::WriteAllLines($mapFile,@("100001 | Example_Matrix_Controller | $build1 | 701,702","100001 | Example_Matrix_Controller | $build1 | 701,702,703"))
    $s=& $export @mp
    $ctl=@((Get-Latest).rows | Where-Object { $_.expert -eq 'Example_Matrix_Controller' })
    Assert-Roster ($ctl.Count -eq 1 -and $ctl[0].flags -contains 'controller_map_conflict') 'M6 two different reviewed lines for one build are a conflict: nothing is expanded'
    $sha.Dispose()
    if ($WriteExample) {
        [IO.File]::Copy($snapFile,(Join-Path $PSScriptRoot 'Sample.snapshot.json'),$true)
    }
} finally {
    $full=[IO.Path]::GetFullPath($base)
    if ([IO.Path]::GetDirectoryName($full) -ceq $PSScriptRoot -and [IO.Path]::GetFileName($full) -cmatch '^scratch-[a-f0-9]{32}$' -and (Test-Path -LiteralPath $full)) {
        Remove-Item -LiteralPath $full -Recurse -Force
    }
}

