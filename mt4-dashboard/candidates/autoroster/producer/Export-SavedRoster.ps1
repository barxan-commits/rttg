#requires -Version 5.1
# Reads one MT4 saved profile. No network, scheduler or MT4 commands. v1.3 (private staging): see CHANGES.md for every difference from the 1.1 prototype.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$DataDirectory,
    [Parameter(Mandatory)][string]$StageDirectory,
    [Parameter(Mandatory)][ValidatePattern('^[A-Za-z0-9][A-Za-z0-9_.-]{0,47}$')][string]$MachineId,
    [Parameter(Mandatory)][ValidatePattern('^[A-Za-z0-9][A-Za-z0-9_. -]{0,63}$')][string]$Terminal,
    [Parameter(Mandatory)][ValidatePattern('^[1-9][0-9]{0,11}$')][string]$Account,
    [Parameter(Mandatory)][ValidatePattern('^[A-Za-z0-9][A-Za-z0-9_. -]{0,79}$')][string]$Server,
    [switch]$PrivateDemoStaging,
    [switch]$FullCheck,
    [string]$ControllerMapFile = '',    # reviewed controller maps (owner-approved); default: ROSTER_CONTROLLER_MAPS.txt next to this script, absent = no map
    [string]$RoleMapFile = ''           # reviewed role maps (owner-approved); default: ROSTER_ROLE_MAPS.txt next to this script, absent = no map
)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
if (!$PrivateDemoStaging) { throw 'Only authorized private demo fixtures or demo profiles may be inspected.' }
$utf = New-Object System.Text.UTF8Encoding($false)
$lf = [char]10
$schema = 'mt4.roster.snapshot.v1'
$exporterVersion = '1.3'
# The rows kept in the local cache were made by one version of the chart parser. A cache written by another parser (the 1.1 prototype wrote none) is never trusted for its rows: every chart is read again.
# The local key, the previous semantic hash and the binary fingerprints stay (the revision keys and the change detection do not restart). Raise this whenever Get-ChartRows can classify a chart differently.
$parserVersion = '1.3'
# test seam only: a script block that runs while a compiled expert is being fingerprinted (a test changes the file there). Always $null in use.
$script:HashHook = $null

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
function Get-BinaryHash([string]$Expert,[bool]$Rehash=$false) {
    # Fingerprint of the compiled expert on disk (read-only), so a replaced binary under an unchanged name is a visible change.
    # Length and time stamp are only a SHORTCUT for "not looked at again": a binary can be replaced by one of the same length and the same time, so the shortcut is never used for a forced check
    # (-FullCheck) and never for a controller that a reviewed map is bound to (the map names the build by its hash). A file that changes while it is read gets NO fingerprint (unstable), never a half-read one.
    $out=[pscustomobject]@{name=$Expert;stamp='';sha256='';unstable=$false;reused=$false}
    $path=Join-Path $expertDir ($Expert+'.ex4')
    if (![IO.File]::Exists($path)) { return $out }
    for ($try=1; $try -le 2; $try++) {
        $f=New-Object IO.FileInfo $path
        if (($f.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $f.Length -lt 1 -or $f.Length -gt 134217728) { return $out }
        $out.stamp="$($f.Length)-$($f.LastWriteTimeUtc.Ticks)"
        if (!$Rehash -and $binPrior.ContainsKey($Expert) -and $binPrior[$Expert].stamp -ceq $out.stamp -and $binPrior[$Expert].sha256) { $out.sha256=$binPrior[$Expert].sha256; $out.reused=$true; return $out }
        $sha=[Security.Cryptography.SHA256]::Create(); $digest=''; $read=-1
        try {
            $fs=[IO.File]::Open($path,'Open','Read','ReadWrite')
            try { $digest=[BitConverter]::ToString($sha.ComputeHash($fs)).Replace('-','').ToLowerInvariant(); $read=$fs.Length } finally { $fs.Dispose() }
            if ($script:HashHook) { & $script:HashHook $path }
        } catch { $digest='' } finally { $sha.Dispose() }
        $g=New-Object IO.FileInfo $path
        if ($digest -and $g.Exists -and "$($g.Length)-$($g.LastWriteTimeUtc.Ticks)" -ceq $out.stamp -and $read -eq $g.Length) { $out.sha256=$digest; $out.unstable=$false; return $out }
        $out.unstable=$true     # the file changed while it was read (or could not be read): one more try, then no fingerprint
        $out.sha256=''
    }
    return $out
}
function Write-Receipt([string]$Status,[string]$Reason,[string]$InvHash,[string]$SemHash,[int]$Charts,[int]$RowCount,[int]$Parsed,[string]$SnapshotName) {
    # The receipt is the proof of freshness of THIS scan. It is replaced on every scan; the snapshot is written only when something changed.
    $r=[ordered]@{schema='mt4.roster.receipt.v1';machine_id=$MachineId;terminal=$Terminal;server=$Server;account=$Account
        scan_utc=[datetime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ss.fffffffZ',[Globalization.CultureInfo]::InvariantCulture);status=$Status;reason=$Reason;inventory_hash=$InvHash;semantic_hash=$SemHash
        charts=$Charts;rows=$RowCount;parsed=$Parsed;snapshot=$SnapshotName;key_id=$script:keyId;exporter=$exporterVersion}
    Write-NewJson $receiptFile $r $true
}

# A controller whose method magic numbers are NOT in its saved inputs cannot be expanded from the profile. The owner can approve a map after review; it is bound to the account, the expert name AND the
# SHA-256 of the compiled .ex4 on disk, so a replaced binary is never expanded with an old map (the rows stay held and say so). One line per controller, '#' starts a comment:
#     <account> | <expert name> | <sha256 of the .ex4> | <magic>,<magic>,...  [| free note]
# A line with any unreadable field is ignored as a whole. A map never creates a trade, a route or a result: it only names the strategies the saved profile is attached to.
function Get-SettingNames($Settings) {
    # rows read back from the local cache carry their settings as an object, fresh rows as an ordered dictionary; an empty one has no member to enumerate under strict mode
    if ($Settings -is [Collections.IDictionary]) { return @($Settings.Keys | ForEach-Object { [string]$_ }) }
    return @($Settings.PSObject.Properties | ForEach-Object { $_.Name })
}
function Get-SettingValue($Settings,[string]$Name) {
    if ($Settings -is [Collections.IDictionary]) { return [string]$Settings[$Name] }
    return [string]$Settings.PSObject.Properties[$Name].Value
}
function Get-SettingsHash($Settings) {
    [string[]]$ks=@(Get-SettingNames $Settings)
    [Array]::Sort($ks,[StringComparer]::Ordinal)
    return Get-HashText (@(foreach ($field in $ks) { "$field=$(Get-SettingValue $Settings $field)" }) -join $lf)
}
function Read-ControllerMaps {
    $out=@()
    $file=$ControllerMapFile
    if (!$file) { $file=Join-Path $PSScriptRoot 'ROSTER_CONTROLLER_MAPS.txt' }
    if (!([IO.File]::Exists($file))) { return $out }
    foreach ($line in [IO.File]::ReadAllLines($file)) {
        $t=$line.Trim()
        if (!$t -or $t.StartsWith('#')) { continue }
        $p=@($t -split '\s*\|\s*')
        if ($p.Count -lt 4 -or $p[0] -notmatch '^[1-9][0-9]{0,11}$' -or $p[1] -notmatch '^[A-Za-z0-9_][A-Za-z0-9_. ()-]{0,119}$' -or $p[2] -notmatch '^[0-9a-f]{64}$') { continue }
        $parts=@($p[3] -split '\s*,\s*')
        $good=@($parts | Where-Object { $_ -match '^[1-9][0-9]{0,9}$' -and [long]$_ -le 2147483647 })
        if (!$good.Count -or $good.Count -ne $parts.Count) { continue }
        $m=@($good | Sort-Object { [long]$_ } -Unique)
        $out += [pscustomobject]@{ Account=$p[0]; Expert=$p[1]; Sha=$p[2]; Magics=$m; Id=(Get-HashText "$($p[0])|$($p[1])|$($p[2])|$($m -join ',')").Substring(0,12) }
    }
    return $out
}
function Expand-ControllerMaps([array]$Rows) {
    $maps=@(Read-ControllerMaps)
    if (!$maps.Count) { return $Rows }
    return @(foreach ($r in $Rows) {
        if ($r.role -eq 'master' -and !$r.magic -and (@($r.flags) -contains 'magic_unknown')) {
            $named=@($maps | Where-Object { $_.Account -ceq $Account -and $_.Expert -ceq $r.expert })
            $bound=@($named | Where-Object { $r.binary_sha256 -and $_.Sha -ceq $r.binary_sha256 })
            if ($bound.Count -eq 1) {
                foreach ($m in $bound[0].Magics) {
                    $c=$r.PSObject.Copy()
                    $c.magic=[string]$m
                    $c.flags=@($r.flags | Where-Object { $_ -cne 'magic_unknown' })
                    $st=[ordered]@{}
                    foreach ($k in (Get-SettingNames $r.settings)) { $st[$k]=Get-SettingValue $r.settings $k }
                    $st['controller_map']=$bound[0].Id
                    $c.settings=$st
                    $c.settings_hash=Get-SettingsHash $st
                    $c
                }
            } else {
                if ($bound.Count -gt 1) { $r.flags=@(@($r.flags)+@('controller_map_conflict') | Sort-Object -Unique) }
                elseif ($named.Count) { $r.flags=@(@($r.flags)+@('controller_map_stale') | Sort-Object -Unique) }
                $r
            }
        } else { $r }
    })
}

# A chart whose ROLE the saved profile cannot settle (an expert name that says "strict true mirror", a family the exporter does not know) is held as role_unknown / role_conflict. After review the owner can bind a
# role to ONE build of ONE expert on ONE account and chart; it is applied only when ALL of these match: account, expert name, SHA-256 of the compiled .ex4, host symbol, host period, and the row's OWN magic input is one of
# the listed magics (a chart with no magic input of its own is never resolved by a role map: it needs a controller map). Only the roles that need no source can be named: master, or observer (infrastructure, no trades).
#     <account> | <expert name> | <sha256 of the .ex4> | <host symbol> | <host period in minutes> | <master|observer> | <magic>,<magic>,... (observer: the word none)  [| free note]
# A line with any unreadable field is ignored as a whole. A role map never creates a trade, a route or a result: it only says what kind of strategy the saved chart is.
function Read-RoleMaps {
    $out=@()
    $file=$RoleMapFile
    if (!$file) { $file=Join-Path $PSScriptRoot 'ROSTER_ROLE_MAPS.txt' }
    if (!([IO.File]::Exists($file))) { return $out }
    foreach ($line in [IO.File]::ReadAllLines($file)) {
        $t=$line.Trim()
        if (!$t -or $t.StartsWith('#')) { continue }
        $p=@($t -split '\s*\|\s*')
        if ($p.Count -lt 7 -or $p[0] -notmatch '^[1-9][0-9]{0,11}$' -or $p[1] -notmatch '^[A-Za-z0-9_][A-Za-z0-9_. ()-]{0,119}$' -or $p[2] -notmatch '^[0-9a-f]{64}$' -or $p[3] -notmatch '^[A-Za-z0-9_.#-][A-Za-z0-9_.#+-]{0,31}$' -or $p[4] -notmatch '^[1-9][0-9]{0,6}$' -or $p[5] -notmatch '^(master|observer)$') { continue }
        if ($p[5] -eq 'observer' -and $p[6] -eq 'none') { $m=@() }     # an infrastructure chart has no magic of its own: the word "none" says so (a master always names its magics)
        else {
            $parts=@($p[6] -split '\s*,\s*')
            $good=@($parts | Where-Object { $_ -match '^[1-9][0-9]{0,9}$' -and [long]$_ -le 2147483647 })
            if (!$good.Count -or $good.Count -ne $parts.Count) { continue }
            $m=@($good | Sort-Object { [long]$_ } -Unique)
        }
        $out += [pscustomobject]@{ Account=$p[0]; Expert=$p[1]; Sha=$p[2]; Symbol=$p[3]; Minutes=$p[4]; Role=$p[5]; Magics=$m; Id=(Get-HashText "$($p[0])|$($p[1])|$($p[2])|$($p[3])|$($p[4])|$($p[5])|$($m -join ',')").Substring(0,12) }
    }
    return $out
}
function Expand-RoleMaps([array]$Rows) {
    $maps=@(Read-RoleMaps)
    if (!$maps.Count) { return $Rows }
    return @(foreach ($r in $Rows) {
        $held=@($r.flags) -contains 'role_unknown' -or @($r.flags) -contains 'role_conflict'
        if ($r.role -eq 'unknown' -and $r.expert -cne 'UNPARSED_CHART' -and $held) {
            $named=@($maps | Where-Object { $_.Account -ceq $Account -and $_.Expert -ceq $r.expert })
            $bound=@($named | Where-Object { $r.binary_sha256 -and $_.Sha -ceq $r.binary_sha256 -and $_.Symbol -ceq $r.host_symbol -and $_.Minutes -ceq [string]$r.host_minutes -and $(if ($_.Role -eq 'observer') { !$r.magic -and !$_.Magics.Count } else { $r.magic -and ($_.Magics -ccontains [string]$r.magic) }) })
            if ($bound.Count -eq 1) {
                $c=$r.PSObject.Copy()
                $c.role=$bound[0].Role
                $c.flags=@($r.flags | Where-Object { $_ -cne 'role_unknown' -and $_ -cne 'role_conflict' -and ($bound[0].Role -ne 'observer' -or $_ -cne 'magic_unknown') })   # infrastructure has no magic by design
                $st=[ordered]@{}
                foreach ($k in (Get-SettingNames $r.settings)) { $st[$k]=Get-SettingValue $r.settings $k }
                $st['role_map']=$bound[0].Id
                $c.settings=$st
                $c.settings_hash=Get-SettingsHash $st
                $c
            } else {
                if ($bound.Count -gt 1) { $r.flags=@(@($r.flags)+@('role_map_conflict') | Sort-Object -Unique) }
                elseif ($named.Count) { $r.flags=@(@($r.flags)+@('role_map_stale') | Sort-Object -Unique) }
                $r
            }
        } else { $r }
    })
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
            # the per-chart rows are only reused when the SAME parser made them: after an upgrade (or from a 1.1 cache, which has no parser field) every chart is read again, the keys and fingerprints are kept
            if ($cache.profile_id -eq $profileId -and !$FullCheck -and [long]$cache.next_check -gt $now.Ticks -and $cache.PSObject.Properties['parser'] -and [string]$cache.parser -ceq $parserVersion) {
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
    $mapped=@(Read-ControllerMaps | Where-Object { $_.Account -ceq $Account } | ForEach-Object { $_.Expert })   # a controller that a reviewed map is bound to is fingerprinted again on EVERY scan
    foreach ($r in $rows) {
        $bh=''
        if ($r.expert -cne 'UNPARSED_CHART') {
            if (!$binCache.ContainsKey($r.expert)) {
                $binCache[$r.expert]=Get-BinaryHash $r.expert ([bool]($FullCheck -or ($mapped -ccontains $r.expert)))
                if ($binCache[$r.expert].unstable) { throw 'Compiled expert changed during scan. Retry next cycle.' }   # like a chart that changes while it is read: no half-read fingerprint is ever recorded
            }
            $bh=$binCache[$r.expert].sha256
        }
        Add-Member -InputObject $r -NotePropertyName binary_sha256 -NotePropertyValue $bh -Force
    }
    $rows=@(Expand-RoleMaps $rows)
    $rows=@(Expand-ControllerMaps $rows)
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
    if ($changed -or $parseCount -or $binChanged -or $prior.Count -ne $items.Count -or $FullCheck) {
        $state=[ordered]@{version=$version;parser=$parserVersion;local_key=$localKey;profile_id=$profileId;next_check=$verifyAfter;files=$files;inventory_hash=$digest;semantic_hash=$semantic;binaries=$binList}
        Write-NewJson $cacheFile $state $true
    }
    Write-Receipt $(if ($changed) { 'changed' } else { 'unchanged' }) '' $digest $semantic $items.Count $rows.Count $parseCount $snapName
    [pscustomobject]@{observed_utc=$observed.ToString('o');changed=$changed;parsed=$parseCount;charts=$items.Count;rows=$rows.Count;inventory_hash=$digest;semantic_hash=$semantic;snapshot=$snapName}
} catch {
    $failure=$_
    try { Write-Receipt 'failed' (Get-FailCode $failure.Exception.Message) '' '' 0 0 0 '' } catch { }
    throw $failure
}
