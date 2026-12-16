#requires -Version 5.1
# Reads one MT4 saved profile. No network, scheduler or MT4 commands. v1.2 (private staging): see CHANGES.md for every difference from the 1.1 prototype.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$DataDirectory,
    [Parameter(Mandatory)][string]$StageDirectory,
    [Parameter(Mandatory)][ValidatePattern('^[A-Za-z0-9][A-Za-z0-9_.-]{0,47}$')][string]$MachineId,
    [Parameter(Mandatory)][ValidatePattern('^[A-Za-z0-9][A-Za-z0-9_. -]{0,63}$')][string]$Terminal,
    [Parameter(Mandatory)][ValidatePattern('^[1-9][0-9]{0,11}$')][string]$Account,
    [Parameter(Mandatory)][ValidatePattern('^[A-Za-z0-9][A-Za-z0-9_. -]{0,79}$')][string]$Server,
    [switch]$PrivateDemoStaging,
    [switch]$FullCheck
)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
if (!$PrivateDemoStaging) { throw 'Only authorized private demo fixtures or demo profiles may be inspected.' }
$utf = New-Object System.Text.UTF8Encoding($false)
$lf = [char]10
$schema = 'mt4.roster.snapshot.v1'
$exporterVersion = '1.2'

function Get-HashText([string]$Text) {
    $hash = [Security.Cryptography.SHA256]::Create()
    try { [BitConverter]::ToString($hash.ComputeHash($utf.GetBytes($Text))).Replace('-','').ToLowerInvariant() }
    finally { $hash.Dispose() }
}
function Get-SafeDirectory([string]$Folder) {
    $d = Get-Item -LiteralPath $Folder -Force
    if ($d -isnot [IO.DirectoryInfo] -or $d.FullName.StartsWith('\\')) { throw 'Use local existing directories.' }
    for ($p=$d; $null -ne $p; $p=$p.Parent) {
        if ($p.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Linked directories are unsupported.' }
    }
    return $d.FullName
}
function Get-Stamp([IO.FileInfo]$Item) {
    $Item.Refresh()
    if (!$Item.Exists -or $Item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Missing or linked input.' }
    return "$($Item.Length)-$($Item.LastWriteTimeUtc.Ticks)"
}
function Read-StableText([IO.FileInfo]$Item, [int]$Limit=16777216) {
    $stamp = Get-Stamp $Item
    if ($Item.Length -lt 1 -or $Item.Length -gt $Limit) { throw 'Incomplete or oversized input.' }
    $txt = [IO.File]::ReadAllText($Item.FullName,[Text.Encoding]::GetEncoding(1252))
    if ($stamp -cne (Get-Stamp $Item)) { throw 'File changed during read. Retry next cycle.' }
    return $txt.Replace([string][char]13,'').Trim()
}
function Write-NewJson([string]$Path,$Value,[bool]$Replace) {
    $tmp = "$Path.$([guid]::NewGuid().ToString('N')).tmp"
    [IO.File]::WriteAllText($tmp, (ConvertTo-Json -InputObject $Value -Compress -Depth 12), $utf)
    if ($Replace -and [IO.File]::Exists($Path)) {
        [IO.File]::Replace($tmp,$Path,"$tmp.bak")
        Remove-Item -LiteralPath "$tmp.bak" -Force
    }
    else { [IO.File]::Move($tmp,$Path) }
}
function Get-CanonicalRow($R) {
    return (@($R.chart_id,$R.expert,$R.host_symbol,$R.host_minutes,$R.role,$R.magic,$R.source_account,
        $R.source_server,($R.source_magics -join ','),$R.settings_hash,($R.flags -join ',')) -join '|')
}
function Get-InventoryHash([array]$Items) {
    $lines = @($schema,$MachineId,$Terminal,$Account,$Server,$profileId)
    $lines += @(foreach ($entry in $Items) { Get-CanonicalRow $entry })
    Get-HashText ($lines -join $lf)
}
function Get-Collector {
    $files = @(Get-ChildItem -LiteralPath $reportDir -File -Filter '*collector_status.txt' | Sort-Object LastWriteTimeUtc -Descending)
    if (!$files.Count -or ($files.Count -gt 1 -and $files[0].LastWriteTimeUtc -eq $files[1].LastWriteTimeUtc)) {
        throw 'No unique recent collector status. Preserve the previous snapshot.'
    }
    $candidate = $files[0]
    if ([Math]::Abs(([datetime]::UtcNow - $candidate.LastWriteTimeUtc).TotalMinutes) -gt 15) { throw 'Stale collector identity.' }
    $status = Read-StableText $candidate 1048576
    foreach ($k in @('Account','Terminal','Server')) {
        $hit = [regex]::Matches($status,"(?im)^"+$k+":[ \t]*([^\n]+)$")
        $expect = @{ Account=$Account; Terminal=$Terminal; Server=$Server }
        if ($hit.Count -ne 1 -or $hit[0].Groups[1].Value.Trim() -cne $expect[$k]) { throw 'Collector identity unavailable or mismatched.' }
    }
    if ($status -match '(?im)^(?:account_type|account mode|trade_mode|environment):[ \t]*(?:real|live)\b') { throw 'Live context refused.' }
    return $candidate.Name
}
function Get-Field([string]$Text,[string]$Key) {
    $hits=[regex]::Matches($Text,('(?m)^'+$Key+'=([^\n]*)$'))
    if ($hits.Count -ne 1) { throw 'Incomplete or ambiguous saved chart.' }
    return $hits[0].Groups[1].Value.Trim()
}
# Only finite numeric values, booleans, times and instrument names from this list are released.
$allowed = ('flags EnableEntries AllowNewFlatRun InpEnableEntries TwinEnableEntries InpEnableDemoEntries ObserveOnly AllowNewEntries DemoOnly '+
 'InpMasterMagicNumber InpMaxMasterAgeSeconds InpMinMasterAgeSeconds InpAllowMissingMasterTP InpFaderSLMultiplier InpFaderDisasterSLPips '+
 'InpMinMasterLossOverN InpMinMasterLossUSD InpUseExposureLimits InpMaximumOpenPositions InpMaximumTotalLots InpFaderQuickTPPips '+
 'InpPreWindowAddon InpPreWindowAddonBars InpLotMultiplier InpFixedLot InpCompensateForFees InpFeesOffStop InpSyncCloseWithMaster '+
 'InpSpreadWaitMaxSeconds InpAddCopy InpAddAtStopShare InpAddTriggerPips InpAddLotShare InpAddMaxSpreadPips InpAddHoldAfterMasterClose '+
 'InpMaxSpreadPrice InpSlippagePrice InpMaxEntryGapPrice InpFxMaxSpreadPips InpFxMaxEntryGapPips InpRolloverStart InpRolloverEnd '+
 'InpRolloverPolicy InpUseDailyLossGuard InpDailyLossLimit InpFaderMaxFloatingLossUSD InpUseExtraMinimumLot InpExtraMinimumLot '+
 'InpMaxHoldMinutes InpUseMasterGroupLossCap InpMasterGroupLossUSD InpStrictTrueMirror FixedLots FixedBaseLots MaximumLots MinimumLots '+
 'MaximumOrderLots MaximumBasketLots MaximumOpenPositions SignalTimeframe ResearchMode LotMultiplier OriginalMasterMagic LotSizingMode '+
 'IncludeFaderExtras RequireOriginalADD SkipExistingOnStartup MaximumLotPerTrade MaxLotPerTrade MaximumTotalLots MaxTotalLots '+
 'StopLossATRMult TakeProfitATRMult TakeLossPoints TakeProfitPoints EnableTimedExit MaximumHoldMinutes InpUsePerOrderTP').Split(' ')

function Get-ParseReason([string]$Message) {
    if ($Message -like 'Unfinished chart*') { return 'unfinished_chart' }
    if ($Message -like 'Missing chart window*') { return 'no_window' }
    if ($Message -like 'Unfinished EA block*') { return 'unfinished_ea' }
    if ($Message -like 'Incomplete EA inputs*') { return 'incomplete_inputs' }
    if ($Message -like 'Unsupported EA name*') { return 'unsupported_name' }
    if ($Message -like 'Repeated EA setting*') { return 'repeated_setting' }
    if ($Message -like 'Incomplete or ambiguous saved chart*') { return 'ambiguous_field' }
    return 'unreadable'
}
function Get-FailCode([string]$Message) {
    if ($Message -like 'No unique recent collector status*') { return 'collector_status_missing' }
    if ($Message -like 'Stale collector identity*') { return 'collector_stale' }
    if ($Message -like 'Collector identity unavailable*') { return 'collector_identity_mismatch' }
    if ($Message -like 'Live context refused*') { return 'live_context_refused' }
    if ($Message -like 'Missing or unsupported profile name*') { return 'profile_unsupported' }
    if ($Message -like 'Profile has no saved chart files*') { return 'no_saved_charts' }
    if ($Message -like '*changed during*') { return 'changed_during_scan' }
    if ($Message -like 'Incomplete or oversized input*') { return 'input_unusable' }
    if ($Message -like '*unsupported*' -or $Message -like 'Use local existing*' -or $Message -like 'Missing or linked input*') { return 'path_unsafe' }
    return 'scan_error'
}
# A chart that cannot be read is never dropped silently and never aborts the scan: it becomes a flagged placeholder row. The consumer then
# treats the snapshot as BLIND for absences (nothing is ended by it) but still shows what was attached next to it.
function New-UnparsedRow([string]$ChartId,[string]$Reason) {
    [pscustomobject][ordered]@{
        chart_id=$ChartId; expert='UNPARSED_CHART'; host_symbol='UNKNOWN'; host_minutes='1'; role='unknown'; magic=''
        source_account=''; source_server=''; source_magics=@(); settings=[ordered]@{}; settings_hash=(Get-HashText ''); flags=@('chart_unparsed',"unparsed_$Reason")
    }
}
function Get-ChartRows([string]$Text,[string]$Name) {
    if (!$Text.StartsWith('<chart>') -or !$Text.EndsWith('</chart>')) { throw 'Unfinished chart.' }
    if ($Text -cmatch '^<chart>\nsymbol=[A-Za-z0-9_.#+-]+\nperiod=[1-9][0-9]*\n</chart>$') { return }
    $head = $Text.Split([string[]]@('<window>'),2,[StringSplitOptions]::None)[0]
    $pos = $Text.LastIndexOf('</window>',[StringComparison]::Ordinal)
    if ($pos -lt 0) { throw 'Missing chart window.' }
    $tail = $Text.Substring($pos)
    if ($tail -notmatch '</?expert') { return }
    if ($tail -cnotmatch '(?s)^</window>\s*<expert>\s*(.*?)\s*</expert>\s*</chart>$') { throw 'Unfinished EA block.' }
    $ea = $Matches[1]
    $parts = $ea -csplit '<inputs>'
    if ($parts.Length -gt 2 -or ($parts.Length -eq 2 -and !$parts[1].TrimEnd().EndsWith('</inputs>'))) { throw 'Incomplete EA inputs.' }
    $expert = Get-Field $parts[0] 'name'
    $symbol = Get-Field $head 'symbol'
    $minutes = Get-Field $head 'period'
    if ($expert -notmatch '^[A-Za-z0-9_][A-Za-z0-9_. ()-]{0,119}$' -or $symbol -notmatch '^[A-Za-z0-9_.#-][A-Za-z0-9_.#+-]{0,31}$' -or $minutes -notmatch '^[1-9][0-9]{0,6}$') { throw 'Unsupported EA name, symbol or period.' }
    $q = @{}
    foreach ($line in ($ea -split '\n')) {
        if ($line -cmatch '^([A-Za-z0-9_]+)=(.*)$') {
            $key = $Matches[1]
            if ($q.ContainsKey($key)) { throw 'Repeated EA setting. Review before use.' }
            $q[$key] = $Matches[2].Trim()
        }
    }
    $flags = @()
    $settings = [ordered]@{}
    foreach ($k in $allowed) {
        if (!$q.ContainsKey($k)) { continue }
        if ($q[$k] -match '^(?:true|false|[+-]?\d{1,16}(?:\.\d{1,18})?(?:e[+-]?\d{1,3})?|\d\d?:\d\d(?::\d\d)?)$') {
            $settings[$k] = $q[$k].ToLowerInvariant()
        } elseif ($q[$k]) { $flags += 'setting_unparsed' }
    }
    foreach ($k in @('InpSymbols','ReceiverSymbol','SourceSymbol')) {
        if ($q.ContainsKey($k) -and $q[$k] -match '^[A-Za-z0-9_.#+, -]{0,180}$') { $settings[$k]=$q[$k] }
    }
    # Detect other saved strategy inputs without disclosing them. This per-installation key never enters a snapshot.
    [string[]]$otherKeys=@($q.Keys | Where-Object {
        !$settings.Contains($_) -and $_ -notmatch '^(name|window_num|InpMasterMagicList|Note)$|^(Inp)?(Section|Header|Sec\d|Panel|Display|Font|ShowPanel|ChartColor)|password|passwd|secret|credential|token|auth|api.?key|licen[cs]e|telegram|email|url|webhook|login|path|private.?key|(^|_)pin$'
    })
    [Array]::Sort($otherKeys,[StringComparer]::Ordinal)
    $extra = @(foreach ($field in $otherKeys) { "$field=$($q[$field])" }) -join $lf
    $mac = New-Object Security.Cryptography.HMACSHA256
    try {
        $mac.Key=[Convert]::FromBase64String($localKey)
        $settings['extra_revision']=[BitConverter]::ToString($mac.ComputeHash($utf.GetBytes($extra))).Replace('-','').ToLowerInvariant()
    } finally { $mac.Dispose() }
    $role = 'unknown'
    if ($parts.Length -ne 2) { $flags += 'inputs_unavailable' }
    if ($expert -match 'collector|observer|P411_Proof|Extra Reports|(^|[^A-Za-z])ZUP([^A-Za-z]|$)') { $role='observer' }
    elseif ($expert -match 'Receiver|Copylot.*Client' -or $q.ContainsKey('ReceiverMagic')) { $role='receiver' }
    elseif ($expert -match 'copylot|ReadOnly|sender|HC_Source') { $role='sender' }
    elseif ($expert -match 'STRICT_TRUE_MIRROR' -or $q['InpStrictTrueMirror'] -eq 'true') { $flags+='role_conflict' }
    elseif ($q.ContainsKey('InpMasterMagicNumber') -or $expert -match 'Fader|RemoteReverse|CHECKPOINT_FIX|LosingTrader_Mirror|AWide_P311|Master_Reverse|Guard376|P371_T24|P410_Lab|P415_|P417_T45_M15|P411_T44|P400_T40') { $role='fader' }
    elseif ($expert -match 'HumanChaser|HC172|HC198|Master|Matrix|LosingTrader|Igor_Minus|T29_361|PH4_Inst|PropFirm_MultiPyramid') { $role='master' }
    if ($role -eq 'unknown') { $flags += 'role_unknown' }
    $magics = @()
    $src = @()
    $sourceAccount = ''
    $sourceServer = ''
    if ($role -notin @('observer','sender')) {
        $magicKeys = @('ReceiverMagic','ExpertMagicNumber','InpMagicNumber','InpMagic','MagicNumber','Magic')
        if ($role -eq 'master') { $magicKeys += 'InpMasterMagic' }   # on a fader this name can mean the SOURCE, so it is never read as its own magic
        foreach ($k in $magicKeys) {
            if ($q[$k] -match '^[1-9][0-9]{0,9}$' -and [long]$q[$k] -le 2147483647) { $magics += [string]$q[$k] }
        }
        if ($magics.Count -gt 1) { $flags += 'magic_conflict'; $magics = @() }
        $methods = @($q.Keys | Where-Object { $_ -match '^MagicMethod[0-9]+$' } | Sort-Object)
        foreach ($k in $methods) {
            $enabled = $k.Replace('Magic','Enable')
            if ($q[$enabled] -eq 'false') { continue }
            if ($q[$enabled] -ne 'true' -or $q[$k] -notmatch '^[1-9][0-9]{0,9}$' -or [long]$q[$k] -gt 2147483647) { $flags+='method_unverified'; continue }
            $magics += [string]$q[$k]
        }
        if ($methods.Count) { $flags += 'controller_methods' }
        if (!$magics.Count) { $flags += 'magic_unknown' }
    }
    if ($role -eq 'receiver') {
        if ($q['SourceFaderMagic'] -match '^[1-9][0-9]{0,9}$') { $src = @($q['SourceFaderMagic']) }
        if ($q['ExpectedSourceAccount'] -match '^[1-9][0-9]{0,11}$') { $sourceAccount = $q['ExpectedSourceAccount'] }
        if ($q['ExpectedSourceServer'] -match '^[A-Za-z0-9][A-Za-z0-9_. -]{0,79}$') { $sourceServer=$q['ExpectedSourceServer'] }
        if (!$sourceServer -or !$src.Count -or !$sourceAccount) { $flags+='receiver_unresolved' }
    }
    if ($role -eq 'fader') {
        $list = $q['InpMasterMagicList']
        if (!$list) { $list = $q['InpMasterMagicNumber'] }
        if ($list -match '^[1-9][0-9]{0,9}(?:\s*[,;]\s*[1-9][0-9]{0,9})*$') {
            $src = @(($list -split '\s*[,;]\s*') | Sort-Object -Unique)
            if (@($src | Where-Object { [long]$_ -gt 2147483647 }).Count) { $src=@() }
        }
        if ($expert -match 'Remote|P378|CHECKPOINT_FIX' -or $q.ContainsKey('ExpectedSourceAccount') -or $q.ContainsKey('SourceAccount')) { $flags+='remote_unresolved' }
        elseif ($src.Count) { $sourceAccount=$Account; $sourceServer=$Server }
        if (!$src.Count) { $flags+='source_unknown' }
    }
    if (!$magics.Count) { $magics=@('') }
    [string[]]$keys=@($settings.Keys)
    [Array]::Sort($keys,[StringComparer]::Ordinal)
    $settingsHash=Get-HashText (@(foreach ($field in $keys) { "$field=$($settings[$field])" }) -join $lf)
    $id=Get-HashText "$profileId|$($Name.ToLowerInvariant())"
    foreach ($m in $magics) {
        [pscustomobject][ordered]@{
            chart_id=$id; expert=$expert; host_symbol=$symbol; host_minutes=$minutes; role=$role; magic=[string]$m
            source_account=$sourceAccount; source_server=$sourceServer; source_magics=@($src)
            settings=$settings; settings_hash=$settingsHash; flags=@($flags | Sort-Object -Unique)
        }
    }
}

function Get-SemanticHash([array]$Items) {
    # Change detection ignores chart numbering, row order and the profile name: a renumbered chart or a switch to an identical profile writes nothing.
    [string[]]$lines=@(foreach ($r in $Items) { @($r.expert,$r.host_symbol,$r.host_minutes,$r.role,$r.magic,$r.source_account,$r.source_server,($r.source_magics -join ','),$r.settings_hash,($r.flags -join ','),$r.binary_sha256) -join '|' })
    [Array]::Sort($lines,[StringComparer]::Ordinal)
    Get-HashText ((@('sem1',$MachineId,$Terminal,$Account,$Server) + $lines) -join $lf)
}
function Get-BinaryHash([string]$Expert) {
    # Fingerprint of the compiled expert on disk (read-only), so a replaced binary under an unchanged name is a visible change.
    $out=[pscustomobject]@{name=$Expert;stamp='';sha256=''}
    $path=Join-Path $expertDir ($Expert+'.ex4')
    if (![IO.File]::Exists($path)) { return $out }
    $f=New-Object IO.FileInfo $path
    if (($f.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $f.Length -lt 1 -or $f.Length -gt 134217728) { return $out }
    $out.stamp="$($f.Length)-$($f.LastWriteTimeUtc.Ticks)"
    if ($binPrior.ContainsKey($Expert) -and $binPrior[$Expert].stamp -ceq $out.stamp -and $binPrior[$Expert].sha256) { $out.sha256=$binPrior[$Expert].sha256; return $out }
    $sha=[Security.Cryptography.SHA256]::Create()
    try {
        $fs=[IO.File]::Open($path,'Open','Read','ReadWrite')
        try { $out.sha256=[BitConverter]::ToString($sha.ComputeHash($fs)).Replace('-','').ToLowerInvariant() } finally { $fs.Dispose() }
    } catch { $out.sha256='' } finally { $sha.Dispose() }
    return $out
}
function Write-Receipt([string]$Status,[string]$Reason,[string]$InvHash,[string]$SemHash,[int]$Charts,[int]$RowCount,[int]$Parsed,[string]$SnapshotName) {
    # The receipt is the proof of freshness of THIS scan. It is replaced on every scan; the snapshot is written only when something changed.
    $r=[ordered]@{schema='mt4.roster.receipt.v1';machine_id=$MachineId;terminal=$Terminal;server=$Server;account=$Account
        scan_utc=[datetime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ss.fffffffZ',[Globalization.CultureInfo]::InvariantCulture);status=$Status;reason=$Reason;inventory_hash=$InvHash;semantic_hash=$SemHash
        charts=$Charts;rows=$RowCount;parsed=$Parsed;snapshot=$SnapshotName;key_id=$script:keyId;exporter=$exporterVersion}
    Write-NewJson $receiptFile $r $true
}

$root=Get-SafeDirectory $DataDirectory
$dest=Get-SafeDirectory $StageDirectory
$sep=[string][IO.Path]::DirectorySeparatorChar
if ($dest.StartsWith($root+$sep,[StringComparison]::OrdinalIgnoreCase) -or $dest -eq $root -or
    $dest -match '(?i)[\\/](?:MetaQuotes|MQL4|profiles|MT4_Terminals|My Drive|Google Drive|OneDrive[^\\/]*|Dropbox|_DASHBOARD[^\\/]*)(?:[\\/]|$)') {
    throw 'Stage only to a separate private, unsynced directory.'
}
$bucket=Get-HashText "$MachineId|$Terminal|$Server|$Account"
$cacheFile=Join-Path $dest "$bucket.cache.json"
$receiptFile=Join-Path $dest "$bucket.receipt.json"
$version='1.1'          # format of the local cache (unchanged from the prototype so an existing key and cache are kept)
$now=[datetime]::UtcNow
$script:keyId=''
try {
    $reportDir=Get-SafeDirectory (Join-Path $root 'MQL4\Files\GPT_REPORTS')
    $expertDir=Join-Path $root 'MQL4\Experts'
    $collector = Get-Collector
    $profiles=Get-SafeDirectory (Join-Path $root 'profiles')
    $selector=Get-Item -LiteralPath (Join-Path $profiles 'lastprofile.ini')
    $profile=Read-StableText $selector 512
    if ($profile -notmatch '^[A-Za-z0-9_-][A-Za-z0-9 _-]{0,62}$') { throw 'Missing or unsupported profile name.' }
    $folder=Get-SafeDirectory (Join-Path $profiles $profile)
    $profileId=Get-HashText ($profile.ToLowerInvariant())
    $random = [Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $bytes = New-Object byte[] 32
        $random.GetBytes($bytes)
        $localKey=[Convert]::ToBase64String($bytes)
    } finally { $random.Dispose() }
    $prior=@{}
    $binPrior=@{}
    $prevSemantic=''
    $parseCount=0
    $verifyAfter=$now.AddHours(24).Ticks.ToString()
    if (Test-Path -LiteralPath $cacheFile) {
        $cache=$null
        # an unreadable cache is a lost cache (new key, full scan), never a reason to stop scanning
        try { $cache=ConvertFrom-Json -InputObject (Read-StableText (Get-Item -LiteralPath $cacheFile)) } catch { $cache=$null }
        if ($cache -and $cache.version -eq $version -and $cache.local_key) {
            $localKey=$cache.local_key
            if ($cache.PSObject.Properties['semantic_hash']) { $prevSemantic=[string]$cache.semantic_hash }
            if ($cache.PSObject.Properties['binaries']) { foreach ($b in @($cache.binaries)) { $binPrior[[string]$b.name]=$b } }
            if ($cache.profile_id -eq $profileId -and !$FullCheck -and [long]$cache.next_check -gt $now.Ticks) {
                $verifyAfter=$cache.next_check
                foreach ($f in $cache.files) { $prior[$f.id]=$f }
            }
        }
    }
    $script:keyId=(Get-HashText $localKey).Substring(0,16)
    $items=@(Get-ChildItem -LiteralPath $folder -Filter '*.chr' -File | Sort-Object Name)
    if (!$items.Count) { throw 'Profile has no saved chart files. Keep prior evidence.' }
    $index=@{}
    $files=@(foreach ($item in $items) {
        $id=Get-HashText "$profileId|$($item.Name.ToLowerInvariant())"
        $stamp=Get-Stamp $item
        $index[$item.Name]=$stamp
        if ($prior.ContainsKey($id) -and $prior[$id].stamp -ceq $stamp) { $prior[$id] }
        else {
            $text=Read-StableText $item      # an empty, oversized or changing file aborts the scan: it is retried next cycle
            try { $parsed=@(Get-ChartRows $text $item.Name) }
            catch { $parsed=@(New-UnparsedRow $id (Get-ParseReason $_.Exception.Message)) }
            $parseCount++
            [pscustomobject]@{id=$id;stamp=$stamp;rows=$parsed}
        }
    })
    $finalItems=@(Get-ChildItem -LiteralPath $folder -Filter '*.chr' -File)
    if ($items.Count -ne $finalItems.Count -or (Read-StableText $selector 512) -cne $profile -or (Get-Collector) -cne $collector) { throw 'Inventory changed during scan.' }
    foreach ($file in $finalItems) {
        if ($index[$file.Name] -cne (Get-Stamp $file)) { throw 'Chart changed during scan.' }
    }
    $rows=@(foreach ($record in $files) { foreach ($r in $record.rows) {
        # Copy the row to avoid persisting a transient duplicate warning or the binary fingerprint in the per-file cache.
        $r.PSObject.Copy()
    } })
    $binCache=@{}
    foreach ($r in $rows) {
        $bh=''
        if ($r.expert -cne 'UNPARSED_CHART') {
            if (!$binCache.ContainsKey($r.expert)) { $binCache[$r.expert]=Get-BinaryHash $r.expert }
            $bh=$binCache[$r.expert].sha256
        }
        Add-Member -InputObject $r -NotePropertyName binary_sha256 -NotePropertyValue $bh -Force
    }
    $counts=@{}
    foreach ($r in $rows) { if ($r.magic) { $counts[$r.magic] = [int]$counts[$r.magic]+1 } }
    foreach ($r in $rows) { if ($r.magic -and $counts[$r.magic] -gt 1) { $r.flags=@($r.flags)+@('duplicate_magic') } }
    $digest=Get-InventoryHash $rows
    $semantic=Get-SemanticHash $rows
    $changed=$semantic -cne $prevSemantic
    $observed=[datetime]::UtcNow
    $snapName=''
    if ($changed) {
        $snapshot=[ordered]@{
            schema=$schema; machine_id=$MachineId; terminal=$Terminal; account=$Account; server=$Server; profile_id=$profileId
            observed_utc=$observed.ToString('yyyy-MM-ddTHH:mm:ss.fffffffZ',[Globalization.CultureInfo]::InvariantCulture); complete=$true; inventory_hash=$digest; semantic_hash=$semantic
            key_id=$script:keyId; exporter=$exporterVersion; rows=$rows
        }
        $snapName= "$bucket.$($observed.Ticks).snapshot.json"
        Write-NewJson (Join-Path $dest $snapName) $snapshot $false
    }
    $binList=@($binCache.Values | Where-Object { $_.sha256 })
    $binChanged=$false
    foreach ($b in $binList) { if (!$binPrior.ContainsKey($b.name) -or $binPrior[$b.name].stamp -cne $b.stamp) { $binChanged=$true } }
    if ($changed -or $parseCount -or $binChanged -or $prior.Count -ne $items.Count) {
        $state=[ordered]@{version=$version;local_key=$localKey;profile_id=$profileId;next_check=$verifyAfter;files=$files;inventory_hash=$digest;semantic_hash=$semantic;binaries=$binList}
        Write-NewJson $cacheFile $state $true
    }
    Write-Receipt $(if ($changed) { 'changed' } else { 'unchanged' }) '' $digest $semantic $items.Count $rows.Count $parseCount $snapName
    [pscustomobject]@{observed_utc=$observed.ToString('o');changed=$changed;parsed=$parseCount;charts=$items.Count;rows=$rows.Count;inventory_hash=$digest;semantic_hash=$semantic;snapshot=$snapName}
} catch {
    $failure=$_
    try { Write-Receipt 'failed' (Get-FailCode $failure.Exception.Message) '' '' 0 0 0 '' } catch { }
    throw $failure
}
