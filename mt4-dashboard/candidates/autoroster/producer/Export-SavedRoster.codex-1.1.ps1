#requires -Version 5.1
# Local prototype. Reads one MT4 saved profile. No network, scheduler or MT4 commands.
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
    if ($expert -match 'collector|observer|P411_Proof|Extra Reports|ZUP') { $role='observer' }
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
        foreach ($k in @('ReceiverMagic','ExpertMagicNumber','InpMagicNumber','InpMagic','MagicNumber','Magic','InpMasterMagic')) {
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

$root=Get-SafeDirectory $DataDirectory
$dest=Get-SafeDirectory $StageDirectory
if ($dest.StartsWith($root+'\',[StringComparison]::OrdinalIgnoreCase) -or $dest -eq $root -or
    $dest -match '(?i)\\(?:MetaQuotes|MQL4|profiles|MT4_Terminals|My Drive|Google Drive|OneDrive[^\\]*|_DASHBOARD[^\\]*)(?:\\|$)') {
    throw 'Stage only to a separate private, unsynced directory.'
}
$reportDir=Get-SafeDirectory (Join-Path $root 'MQL4\Files\GPT_REPORTS')
$collector = Get-Collector
$profiles=Get-SafeDirectory (Join-Path $root 'profiles')
$selector=Get-Item -LiteralPath (Join-Path $profiles 'lastprofile.ini')
$profile=Read-StableText $selector 512
if ($profile -notmatch '^[A-Za-z0-9_-][A-Za-z0-9 _-]{0,62}$') { throw 'Missing or unsupported profile name.' }
$folder=Get-SafeDirectory (Join-Path $profiles $profile)
$profileId=Get-HashText ($profile.ToLowerInvariant())
$bucket=Get-HashText "$MachineId|$Terminal|$Server|$Account"
$cacheFile=Join-Path $dest "$bucket.cache.json"
$now=[datetime]::UtcNow
$version='1.1'
$random = [Security.Cryptography.RandomNumberGenerator]::Create()
try {
    $bytes = New-Object byte[] 32
    $random.GetBytes($bytes)
    $localKey=[Convert]::ToBase64String($bytes)
} finally { $random.Dispose() }
$prior=@{}
$prevHash=''
$parseCount=0
$verifyAfter=$now.AddHours(24).Ticks.ToString()
if (Test-Path -LiteralPath $cacheFile) {
    $cache=ConvertFrom-Json -InputObject (Read-StableText (Get-Item -LiteralPath $cacheFile))
    if ($cache.version -eq $version) { $localKey=$cache.local_key }
    if ($cache.version -eq $version -and $cache.profile_id -eq $profileId) {
        $prevHash=$cache.inventory_hash
        if (!$FullCheck -and [long]$cache.next_check -gt $now.Ticks) {
            $verifyAfter=$cache.next_check
            foreach ($f in $cache.files) { $prior[$f.id]=$f }
        }
    }
}
$items=@(Get-ChildItem -LiteralPath $folder -Filter '*.chr' -File | Sort-Object Name)
if (!$items.Count) { throw 'Profile has no saved chart files. Keep prior evidence.' }
$index=@{}
$files=@(foreach ($item in $items) {
    $id=Get-HashText "$profileId|$($item.Name.ToLowerInvariant())"
    $stamp=Get-Stamp $item
    $index[$item.Name]=$stamp
    if ($prior.ContainsKey($id) -and $prior[$id].stamp -ceq $stamp) { $prior[$id] }
    else {
        $parsed=@(Get-ChartRows (Read-StableText $item) $item.Name)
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
    # Copy the row to avoid persisting a transient duplicate warning in the per-file cache.
    $r.PSObject.Copy()
} })
$counts=@{}
foreach ($r in $rows) { if ($r.magic) { $counts[$r.magic] = [int]$counts[$r.magic]+1 } }
foreach ($r in $rows) { if ($r.magic -and $counts[$r.magic] -gt 1) { $r.flags=@($r.flags)+@('duplicate_magic') } }
$digest=Get-InventoryHash $rows
$changed=$digest -cne $prevHash
$observed=[datetime]::UtcNow
if ($changed) {
    $snapshot=[ordered]@{
        schema=$schema; machine_id=$MachineId; terminal=$Terminal; account=$Account; server=$Server; profile_id=$profileId
        observed_utc=$observed.ToString('yyyy-MM-ddTHH:mm:ss.fffffffZ'); complete=$true; inventory_hash=$digest; rows=$rows
    }
    $outname= "$bucket.$($observed.Ticks).snapshot.json"
    Write-NewJson (Join-Path $dest $outname) $snapshot $false
}
if ($changed -or $parseCount -or $prior.Count -ne $items.Count) {
    $state=[ordered]@{version=$version;local_key=$localKey;profile_id=$profileId;next_check=$verifyAfter;files=$files;inventory_hash=$digest}
    Write-NewJson $cacheFile $state $true
}
[pscustomobject]@{observed_utc=$observed.ToString('o');changed=$changed;parsed=$parseCount;charts=$items.Count;rows=$rows.Count;inventory_hash=$digest}

