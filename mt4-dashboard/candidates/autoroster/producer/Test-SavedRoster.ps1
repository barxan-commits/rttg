#requires -Version 5.1
[CmdletBinding()]
param([switch]$WriteExample,[switch]$ContinueOnFailure)   # -ContinueOnFailure: print every FAIL and go on (used to show which cases an older exporter fails)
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
$script:failures=0
function Assert-Roster([bool]$Ok,[string]$Case) {
    if (!$Ok) { if ($ContinueOnFailure) { $script:failures++; Write-Output "FAIL $Case"; return }; throw "FAILED $Case" }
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
    Assert-Roster (!$s.changed -and @(Get-Snapshots).Count -eq $snapsBefore -and @((Get-Latest).rows | Where-Object { $_.magic -eq '999' -or ($_.settings.PSObject.Properties['InpLotMultiplier'] -and $_.settings.InpLotMultiplier -eq '9.0') }).Count -eq 0) 'X1 an edited .set file on disk is not read: only the saved profile counts'   # a structured check: the text of a snapshot holds random hex hashes, which contain "999" now and then (this test failed about one run in three)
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
    # ---- audit of v162-a (Fix 5): cache, fingerprints and parser versions
    function New-MockTerminal([string]$Name) {
        $r=Join-Path $base $Name; $d=Join-Path $base ($Name+'-private')
        foreach ($f in @((Join-Path $r 'profiles\Default'),(Join-Path $r 'MQL4\Files\GPT_REPORTS'),(Join-Path $r 'MQL4\Experts'),$d)) { [void][IO.Directory]::CreateDirectory($f) }
        [IO.File]::WriteAllText((Join-Path $r 'profiles\lastprofile.ini'),'Default',[Text.Encoding]::Unicode)
        [IO.File]::WriteAllLines((Join-Path $r 'MQL4\Files\GPT_REPORTS\demo_collector_status.txt'),@('Terminal: Terminal_7','Account: 100001','Server: Example-Demo'))
        $lines=@('<chart>','symbol=XAUUSD','period=5','<window>','</window>','<expert>','name=Example_Matrix_Controller','flags=279','window_num=0','<inputs>','EnableEntries=true','</inputs>','</expert>','</chart>')
        [IO.File]::WriteAllLines((Join-Path $r 'profiles\Default\chart01.chr'),[string[]]$lines,[Text.Encoding]::ASCII)
        $q=@{}; foreach ($k in $params.Keys) { $q[$k]=$params[$k] }; $q['DataDirectory']=$r; $q['StageDirectory']=$d
        return [pscustomobject]@{ Root=$r; Dest=$d; Params=$q; Ex4=(Join-Path $r 'MQL4\Experts\Example_Matrix_Controller.ex4') }
    }
    function Get-LastRows($Mock) { $f=@(Get-ChildItem -LiteralPath $Mock.Dest -Filter '*.snapshot.json' -File | Sort-Object Name)[-1]; (ConvertFrom-Json -InputObject ([IO.File]::ReadAllText($f.FullName))).rows }
    # C1: a cache written by the 1.1 prototype keeps its OLD classification of a controller chart; the 1.3 parser reads every chart again (the keys and the change detection are kept)
    $old11=Join-Path $PSScriptRoot 'Export-SavedRoster.codex-1.1.ps1'
    $m1=New-MockTerminal 'c1'; [IO.File]::WriteAllBytes($m1.Ex4,[byte[]](1..30))
    $zl=@('<chart>','symbol=XAUUSD','period=5','<window>','</window>','<expert>','name=ZUPPER_Master','flags=279','window_num=0','<inputs>','ExpertMagicNumber=600','EnableEntries=true','</inputs>','</expert>','</chart>')
    [IO.File]::WriteAllLines((Join-Path $m1.Root 'profiles\Default\chart00.chr'),[string[]]$zl,[Text.Encoding]::ASCII)   # a magic input that the 1.1 parser did not know
    $p=$m1.Params; $null=& $old11 @p
    $roleOld=@(Get-LastRows $m1)[0].role; $keyFile=@(Get-ChildItem -LiteralPath $m1.Dest -Filter '*.cache.json' -File)[0].FullName; $keyOld=(ConvertFrom-Json -InputObject ([IO.File]::ReadAllText($keyFile))).local_key
    $s=& $export @p
    $rowsNew=@(Get-LastRows $m1)
    Assert-Roster ($roleOld -ne 'master' -and $s.parsed -eq 2 -and $rowsNew[0].role -eq 'master' -and $rowsNew[0].magic -eq '600') 'C1 a cache written by the 1.1 parser is not trusted for its rows: the chart is read again and classified by the current parser'
    $cacheNew=ConvertFrom-Json -InputObject ([IO.File]::ReadAllText($keyFile))
    Assert-Roster ($cacheNew.local_key -ceq $keyOld -and $cacheNew.PSObject.Properties['parser'] -and $cacheNew.parser -ceq '1.3') 'C2 the local revision key survives the parser upgrade (change detection does not restart) and the cache now names its parser'
    $s=& $export @p
    Assert-Roster (!$s.changed -and $s.parsed -eq 0) 'C3 after the upgrade the cache works again: nothing is read twice'
    # C4: a replaced binary of the SAME length and time stamp: the stamp shortcut is never used for a forced check
    $m2=New-MockTerminal 'c2'; $p2=$m2.Params; $tm=[DateTime]::UtcNow.AddHours(-2); [IO.File]::WriteAllBytes($m2.Ex4,[byte[]](1..30)); [IO.File]::SetLastWriteTimeUtc($m2.Ex4,$tm)
    $b1=Get-Sha ([byte[]](1..30)); $b2=Get-Sha ([byte[]](31..60))
    $null=& $export @p2
    Assert-Roster (@(Get-LastRows $m2)[0].binary_sha256 -ceq $b1) 'C4a first scan fingerprints the controller'
    [IO.File]::WriteAllBytes($m2.Ex4,[byte[]](31..60)); [IO.File]::SetLastWriteTimeUtc($m2.Ex4,$tm)
    $s=& $export @p2
    Assert-Roster (!$s.changed -and @(Get-LastRows $m2)[0].binary_sha256 -ceq $b1) 'C4b a warm scan of an expert that no map names keeps the stamp shortcut (same length and time: not looked at again)'
    $s=& $export @p2 -FullCheck
    Assert-Roster ($s.changed -and @(Get-LastRows $m2)[0].binary_sha256 -ceq $b2) 'C4c a forced check fingerprints every binary again: the same-length replacement is found'
    # C5: a controller that a reviewed map is bound to is fingerprinted again on EVERY scan (also a warm one), and the old map is not applied to the new build
    $m3=New-MockTerminal 'c3'; $p3=$m3.Params; $mf3=Join-Path $base 'c3_maps.txt'; $p3['ControllerMapFile']=$mf3
    [IO.File]::WriteAllBytes($m3.Ex4,[byte[]](1..30)); [IO.File]::SetLastWriteTimeUtc($m3.Ex4,$tm)
    [IO.File]::WriteAllLines($mf3,@("100001 | Example_Matrix_Controller | $b1 | 701,702"))
    $null=& $export @p3
    Assert-Roster (@((Get-LastRows $m3) | Where-Object { $_.magic -in @('701','702') }).Count -eq 2) 'C5a the reviewed map expands the controller it names'
    [IO.File]::WriteAllBytes($m3.Ex4,[byte[]](31..60)); [IO.File]::SetLastWriteTimeUtc($m3.Ex4,$tm)
    $s=& $export @p3
    $r3=@(Get-LastRows $m3)
    Assert-Roster ($s.changed -and $r3.Count -eq 1 -and $r3[0].binary_sha256 -ceq $b2 -and $r3[0].flags -contains 'controller_map_stale' -and $r3[0].flags -contains 'magic_unknown') 'C5b a mapped controller replaced by a build of the same length and time is found on a warm scan and held (map stale), never expanded with the old hash'
    # C6: a file that changes while it is fingerprinted gets no fingerprint (two tries), never a half-read one
    $ast=[Management.Automation.Language.Parser]::ParseFile($export,[ref]$null,[ref]$null)
    $fn=$ast.Find({ param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Get-BinaryHash' },$true)
    . ([scriptblock]::Create($fn.Extent.Text))
    $expertDir=Join-Path $base 'unit_experts'; [void][IO.Directory]::CreateDirectory($expertDir); $binPrior=@{}; $script:HashHook=$null
    $u=Join-Path $expertDir 'Unit_Expert.ex4'; [IO.File]::WriteAllBytes($u,[byte[]](1..40))
    $h=Get-BinaryHash 'Unit_Expert' $true
    Assert-Roster ($h.sha256 -ceq (Get-Sha ([byte[]](1..40))) -and !$h.unstable) 'C6a an unchanged file is fingerprinted'
    $script:HashHook={ param($path) $fs=[IO.File]::Open($path,'Append','Write','ReadWrite'); try { $fs.WriteByte(7) } finally { $fs.Dispose() } }
    $h=Get-BinaryHash 'Unit_Expert' $true
    Assert-Roster ($h.unstable -and $h.sha256 -ceq '') 'C6b a file that changes during EVERY read has no fingerprint (unstable)'
    $once=@{n=0}; $script:HashHook={ param($path) if ($once.n -eq 0) { $once.n=1; $fs=[IO.File]::Open($path,'Append','Write','ReadWrite'); try { $fs.WriteByte(9) } finally { $fs.Dispose() } } }
    $h=Get-BinaryHash 'Unit_Expert' $true
    $final=[IO.File]::ReadAllBytes($u)
    Assert-Roster (!$h.unstable -and $h.sha256 -ceq (Get-Sha $final)) 'C6c a change during the first read is retried: the fingerprint is that of the final, stable file'
    # ---- audit of v162-a (Fix 6): reviewed ROLE maps bind a role to one build of one expert on one account and chart
    function New-RoleMock([string]$Name,[string]$Expert,[string[]]$Inputs,[byte[]]$Bytes,[string]$Symbol='EURJPY',[string]$Period='15') {
        $m=New-MockTerminal $Name
        Remove-Item -LiteralPath (Join-Path $m.Root 'profiles\Default\chart01.chr') -Force
        $lines=@('<chart>',"symbol=$Symbol","period=$Period",'<window>','</window>','<expert>',"name=$Expert",'flags=279','window_num=0','<inputs>')+$Inputs+@('</inputs>','</expert>','</chart>')
        [IO.File]::WriteAllLines((Join-Path $m.Root 'profiles\Default\chart01.chr'),[string[]]$lines,[Text.Encoding]::ASCII)
        [IO.File]::WriteAllBytes((Join-Path $m.Root "MQL4\Experts\$Expert.ex4"),$Bytes)
        return $m
    }
    $exp='PropFirm_MultiPyramid_Auto-31-5-3_STRICT_TRUE_MIRROR'; $rb=[byte[]](5..80); $rsha=Get-Sha $rb
    $m4=New-RoleMock 'r1' $exp @('InpMagicNumber=19033501','InpStrictTrueMirror=true') $rb; $p4=$m4.Params; $rf=Join-Path $base 'r1_roles.txt'; $p4['RoleMapFile']=$rf
    $null=& $export @p4
    $row=@(Get-LastRows $m4)[0]
    Assert-Roster ($row.role -eq 'unknown' -and $row.flags -contains 'role_conflict' -and $row.flags -contains 'role_unknown') 'R0 without a reviewed role map a strict true mirror stays held (role conflict, role unknown)'
    [IO.File]::WriteAllLines($rf,@("100001 | $exp | $rsha | EURJPY | 15 | master | 19033501,19033502 | reviewed: independent signals"))
    $null=& $export @p4
    $row=@(Get-LastRows $m4)[0]
    Assert-Roster ($row.role -eq 'master' -and @($row.flags).Count -eq 0 -and $row.settings.role_map -match '^[0-9a-f]{12}$' -and $row.magic -eq '19033501') 'R1 a reviewed role map bound to account, expert, build, symbol, period and magic gives the chart its role (map id recorded, flags cleared)'
    [IO.File]::WriteAllLines($rf,@("100001 | $exp | $rsha | EURUSD | 15 | master | 19033501"))
    $null=& $export @p4
    $row=@(Get-LastRows $m4)[0]
    Assert-Roster ($row.role -eq 'unknown' -and $row.flags -contains 'role_map_stale') 'R2 another chart symbol is not covered by the map: held and labelled stale'
    [IO.File]::WriteAllLines($rf,@("100002 | $exp | $rsha | EURJPY | 15 | master | 19033501"))
    $null=& $export @p4
    $row=@(Get-LastRows $m4)[0]
    Assert-Roster ($row.role -eq 'unknown' -and !($row.flags -contains 'role_map_stale')) 'R3 a map approved for another account is not applied (and says nothing)'
    [IO.File]::WriteAllLines($rf,@("100001 | $exp | $rsha | EURJPY | 15 | master | 19033599"))
    $null=& $export @p4
    $row=@(Get-LastRows $m4)[0]
    Assert-Roster ($row.role -eq 'unknown' -and $row.flags -contains 'role_map_stale') 'R4 a magic that the map does not list is not covered'
    [IO.File]::WriteAllLines($rf,@("100001 | $exp | $rsha | EURJPY | 15 | master | 19033501 | first line","100001 | $exp | $rsha | EURJPY | 15 | master | 19033501,19033502 | second line for the same chart"))
    $null=& $export @p4
    $row=@(Get-LastRows $m4)[0]
    Assert-Roster ($row.role -eq 'unknown' -and $row.flags -contains 'role_map_conflict') 'R5 two lines for one chart are a conflict: nothing is applied'
    [IO.File]::WriteAllBytes((Join-Path $m4.Root "MQL4\Experts\$exp.ex4"),[byte[]](6..81))
    [IO.File]::WriteAllLines($rf,@("100001 | $exp | $rsha | EURJPY | 15 | master | 19033501"))
    $null=& $export @p4 -FullCheck
    $row=@(Get-LastRows $m4)[0]
    Assert-Roster ($row.role -eq 'unknown' -and $row.flags -contains 'role_map_stale') 'R6 a rebuilt program is never given the role of the build that was reviewed'
    $m5=New-RoleMock 'r2' 'Example_Pacer_DEMO' @('SomeDisplayInput=1') ([byte[]](9..40)) 'EURUSD' '1'; $p5=$m5.Params; $rf5=Join-Path $base 'r2_roles.txt'; $p5['RoleMapFile']=$rf5
    $null=& $export @p5
    $row=@(Get-LastRows $m5)[0]
    Assert-Roster ($row.role -eq 'unknown' -and $row.magic -eq '') 'R7a an unknown chart without a magic is held'
    [IO.File]::WriteAllLines($rf5,@("100001 | Example_Pacer_DEMO | $(Get-Sha ([byte[]](9..40))) | EURUSD | 1 | observer | none"))
    $null=& $export @p5
    $row=@(Get-LastRows $m5)[0]
    Assert-Roster ($row.role -eq 'observer' -and @($row.flags).Count -eq 0) 'R7b a reviewed observer map names read-only infrastructure (no magic, no trades)'
    [IO.File]::WriteAllLines($rf5,@("100001 | Example_Pacer_DEMO | $(Get-Sha ([byte[]](9..40))) | EURUSD | 1 | master | none"))
    $null=& $export @p5
    $row=@(Get-LastRows $m5)[0]
    Assert-Roster ($row.role -eq 'unknown') 'R7c "none" is only valid for an observer: a master line without magics is ignored as a whole'
    $script:HashHook=$null
    $sha.Dispose()
    if ($script:failures) { Write-Output "$($script:failures) case(s) FAILED"; $global:LASTEXITCODE=1 }
    if ($WriteExample) {
        [IO.File]::Copy($snapFile,(Join-Path $PSScriptRoot 'Sample.snapshot.json'),$true)
    }
} finally {
    $full=[IO.Path]::GetFullPath($base)
    if ([IO.Path]::GetDirectoryName($full) -ceq $PSScriptRoot -and [IO.Path]::GetFileName($full) -cmatch '^scratch-[a-f0-9]{32}$' -and (Test-Path -LiteralPath $full)) {
        Remove-Item -LiteralPath $full -Recurse -Force
    }
}

