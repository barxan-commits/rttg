# Roster-Sidecar.ps1 - saved-roster sidecar of the dashboard build (PRIVATE STAGING, off unless the builder is told to use it).
#
# Reads the sanitized snapshots and receipts that the sync hook published under <project>\<terminal>\Roster, checks every file again
# (schema, field allowlist, origin against ROSTER_ENROLLED.txt, UTC times, hash chain, stable bytes) and writes, into the dashboard folder:
#     roster_<sha256 of the file>.json      the snapshot, byte for byte; immutable, never deleted or rewritten
#     mt4dash_roster_index.json             files + enrolled streams + latest receipts + what was refused and why (schema mt4.roster.index.v1)
# The manifest (written last by the builder) then carries a small "roster" block that pins the index by its SHA-256.
# Nothing in a snapshot is interpreted here: no strategy is assigned to anything, no route is created. A refused file is listed with a code,
# never dropped silently. The trade data of the build never depends on this step: an error here is reported and the build goes on.
function Get-RosterSha256Hex($Data) {
    $sha = [Security.Cryptography.SHA256]::Create()
    try {
        # assigned inside the branches, never as the value of an if-expression: an empty byte array would be unrolled to $null by the pipeline and ComputeHash($null) is ambiguous
        [byte[]]$b = @()
        if ($Data -is [string]) { $b = (New-Object Text.UTF8Encoding($false)).GetBytes($Data) } else { $b = [byte[]]$Data }
        return [BitConverter]::ToString($sha.ComputeHash($b)).Replace('-', '').ToLowerInvariant()
    } finally { $sha.Dispose() }
}
function Read-RosterEnrollmentFile([string]$Path) {
    $out = @()
    if (-not $Path -or -not (Test-Path -LiteralPath $Path)) { return $out }
    foreach ($line in @(Get-Content -LiteralPath $Path)) {
        $t = ([string]$line).Trim()
        if (-not $t -or $t.StartsWith('#')) { continue }
        $p = @($t -split '\s*\|\s*')
        if ($p.Count -lt 5 -or $p[0] -notmatch '^(HOME|VPS)$' -or $p[1] -notmatch '^[1-9][0-9]{0,11}$') { continue }
        if ($p[2] -notmatch '^[A-Za-z0-9][A-Za-z0-9_. -]{0,63}$' -or $p[3] -notmatch '^[A-Za-z0-9][A-Za-z0-9_. -]{0,79}$' -or $p[4] -notmatch '^[A-Za-z0-9][A-Za-z0-9_.-]{0,47}$') { continue }
        $out += [pscustomobject]@{ Profile = $p[0]; Account = $p[1]; Terminal = $p[2]; Server = $p[3]; Machine = $p[4] }
    }
    return $out
}
$script:RosterTopKeys = @('schema', 'machine_id', 'terminal', 'account', 'server', 'profile_id', 'observed_utc', 'complete', 'inventory_hash', 'semantic_hash', 'key_id', 'exporter', 'rows')
$script:RosterRowKeys = @('chart_id', 'expert', 'host_symbol', 'host_minutes', 'role', 'magic', 'source_account', 'source_server', 'source_magics', 'settings', 'settings_hash', 'flags', 'binary_sha256')
$script:RosterReceiptKeys = @('schema', 'machine_id', 'terminal', 'server', 'account', 'scan_utc', 'status', 'reason', 'inventory_hash', 'semantic_hash', 'charts', 'rows', 'parsed', 'snapshot', 'key_id', 'exporter')
# PowerShell 7 turns an ISO date string in JSON into a [datetime]; Windows PowerShell 5.1 leaves a string. Both are read back to the same 7-digit UTC text.
function ConvertTo-RosterUtcText($Value) {
    if ($Value -is [datetime]) { return $Value.ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffffffZ', [Globalization.CultureInfo]::InvariantCulture) }
    return $Value
}
function Get-RosterRawField([string]$Raw, [string]$Name) {
    $m = [regex]::Matches($Raw, '"' + $Name + '"\s*:\s*"([^"]*)"')
    if ($m.Count -ne 1) { return $null }
    return $m[0].Groups[1].Value
}
function Test-RosterKeys($Obj, [string[]]$Allowed, [string[]]$Required) {
    $names = @($Obj.PSObject.Properties.Name)
    foreach ($n in $names) { if ($Allowed -cnotcontains $n) { return "unexpected_field:$n" } }
    foreach ($n in $Required) { if ($names -cnotcontains $n) { return "missing_field:$n" } }
    return ''
}
# Same rules as the page's engine (verifySnapshot) so a file refused here would be refused there too, and the reverse.
function Test-RosterSnapshotObject($S, [string]$StartedUtcText, [string]$Raw) {
    $e = Test-RosterKeys $S $script:RosterTopKeys @('schema', 'machine_id', 'terminal', 'account', 'server', 'profile_id', 'observed_utc', 'complete', 'inventory_hash', 'rows')
    if ($e) { return $e }
    if ($S.schema -cne 'mt4.roster.snapshot.v1' -or $S.complete -isnot [bool] -or $S.complete -ne $true) { return 'incomplete' }
    $obsText = Get-RosterRawField $Raw 'observed_utc'
    foreach ($f in 'machine_id', 'terminal', 'server') { if ($S.$f -isnot [string] -or $S.$f -cnotmatch '^[A-Za-z0-9_. -]{1,120}$') { return 'origin' } }
    if ($S.account -isnot [string] -or $S.account -cnotmatch '^[1-9][0-9]{0,11}$' -or $S.profile_id -isnot [string] -or $S.profile_id -cnotmatch '^[0-9a-f]{64}$') { return 'origin' }
    if ($null -eq $obsText -or $obsText -cnotmatch '^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{7}Z$') { return 'time' }
    $obs = [datetime]::MinValue
    if (-not [datetime]::TryParseExact($obsText.Substring(0, 19), 'yyyy-MM-ddTHH:mm:ss', [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::AssumeUniversal -bor [Globalization.DateTimeStyles]::AdjustToUniversal, [ref]$obs)) { return 'time' }
    $lim = [datetime]::ParseExact($StartedUtcText, 'yyyy-MM-ddTHH:mm:ssZ', [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::AssumeUniversal -bor [Globalization.DateTimeStyles]::AdjustToUniversal).AddMinutes(10)
    if ($obs -gt $lim) { return 'time_ahead' }
    foreach ($f in 'key_id', 'semantic_hash') { if ($S.PSObject.Properties[$f]) { if ($S.$f -isnot [string] -or ($f -eq 'key_id' -and $S.$f -cnotmatch '^[0-9a-f]{16}$') -or ($f -eq 'semantic_hash' -and $S.$f -cnotmatch '^[0-9a-f]{64}$')) { return 'field_format' } } }
    if ($S.PSObject.Properties['exporter'] -and ($S.exporter -isnot [string] -or $S.exporter -cnotmatch '^[A-Za-z0-9_.-]{1,40}$')) { return 'field_format' }
    if ($S.inventory_hash -isnot [string] -or $S.inventory_hash -cnotmatch '^[0-9a-f]{64}$') { return 'inventory_hash' }
    $rowLines = @()
    foreach ($r in @($S.rows)) {
        $e = Test-RosterKeys $r $script:RosterRowKeys @('chart_id', 'expert', 'host_symbol', 'host_minutes', 'role', 'magic', 'source_account', 'source_server', 'source_magics', 'settings', 'settings_hash', 'flags')
        if ($e) { return $e }
        if (@('master', 'fader', 'receiver', 'observer', 'sender', 'unknown') -cnotcontains $r.role) { return 'chart' }
        if ($r.chart_id -isnot [string] -or $r.chart_id -cnotmatch '^[0-9a-f]{64}$' -or $r.expert -isnot [string] -or $r.expert -cnotmatch '^[A-Za-z0-9_][A-Za-z0-9_. ()-]{0,119}$') { return 'chart' }
        if ($r.host_symbol -isnot [string] -or $r.host_symbol -cnotmatch '^[A-Za-z0-9_.#+-]{1,32}$' -or $r.host_minutes -isnot [string] -or $r.host_minutes -cnotmatch '^[1-9][0-9]{0,6}$') { return 'chart' }
        if ($r.magic -isnot [string] -or ($r.magic -cne '' -and ($r.magic -cnotmatch '^[1-9][0-9]{0,9}$' -or [long]$r.magic -gt 2147483647))) { return 'ids' }
        if ($r.source_account -isnot [string] -or ($r.source_account -cne '' -and $r.source_account -cnotmatch '^[1-9][0-9]{0,11}$')) { return 'ids' }
        if ($r.source_server -isnot [string] -or ($r.source_server -cne '' -and $r.source_server -cnotmatch '^[A-Za-z0-9_. -]{1,120}$')) { return 'ids' }
        $sm = @($r.source_magics)
        foreach ($m in $sm) { if ($m -isnot [string] -or $m -cnotmatch '^[1-9][0-9]{0,9}$' -or [long]$m -gt 2147483647) { return 'ids' } }
        $fl = @($r.flags)
        foreach ($f in $fl) { if ($f -isnot [string] -or $f -cnotmatch '^[A-Za-z0-9_-]+$') { return 'ids' } }
        if ($r.PSObject.Properties['binary_sha256'] -and ($r.binary_sha256 -isnot [string] -or ($r.binary_sha256 -cne '' -and $r.binary_sha256 -cnotmatch '^[0-9a-f]{64}$'))) { return 'ids' }
        if ($r.settings -isnot [pscustomobject]) { return 'settings' }
        $keys = @($r.settings.PSObject.Properties | ForEach-Object { $_.Name })   # an empty settings object (an unreadable-chart or partial-observation row) has no member to enumerate under strict mode
        foreach ($k in $keys) {
            $v = $r.settings.$k
            if ($k -cnotmatch '^[A-Za-z][A-Za-z0-9_]{0,80}$' -or $k -match 'password|secret|credential|token|license|^constructor$|prototype|__proto__' -or $v -isnot [string] -or $v.Length -gt 180 -or $v -match '[|\r\n]') { return 'settings' }
            if ($k -ceq 'extra_revision' -and $v -cnotmatch '^[0-9a-f]{64}$') { return 'settings' }
        }
        [string[]]$sorted = $keys; [Array]::Sort($sorted, [StringComparer]::Ordinal)
        $sh = Get-RosterSha256Hex ((@(foreach ($k in $sorted) { "$k=$($r.settings.$k)" })) -join "`n")
        if ($sh -cne $r.settings_hash) { return 'settings_hash' }
        $rowLines += (@($r.chart_id, $r.expert, $r.host_symbol, $r.host_minutes, $r.role, $r.magic, $r.source_account, $r.source_server, ($sm -join ','), $r.settings_hash, ($fl -join ',')) -join '|')
    }
    $inv = Get-RosterSha256Hex ((@($S.schema, $S.machine_id, $S.terminal, $S.account, $S.server, $S.profile_id) + $rowLines) -join "`n")
    if ($inv -cne $S.inventory_hash) { return 'inventory_hash' }
    return ''
}
function Test-RosterReceiptObject($R, [string]$StartedUtcText, [string]$Raw) {
    $e = Test-RosterKeys $R $script:RosterReceiptKeys @('schema', 'machine_id', 'terminal', 'server', 'account', 'scan_utc', 'status')
    if ($e) { return 'receipt:' + $e }
    $scanText = Get-RosterRawField $Raw 'scan_utc'
    if ($R.schema -cne 'mt4.roster.receipt.v1' -or @('changed', 'unchanged', 'failed', 'pending') -cnotcontains $R.status) { return 'receipt' }
    foreach ($f in 'machine_id', 'terminal', 'server') { if ($R.$f -isnot [string] -or $R.$f -cnotmatch '^[A-Za-z0-9_. -]{1,120}$') { return 'receipt' } }
    if ($R.account -isnot [string] -or $R.account -cnotmatch '^[1-9][0-9]{0,11}$' -or $null -eq $scanText -or $scanText -cnotmatch '^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{7}Z$') { return 'receipt' }
    if ($R.PSObject.Properties['exporter'] -and ($R.exporter -isnot [string] -or $R.exporter -cnotmatch '^[A-Za-z0-9_.-]{1,40}$')) { return 'receipt' }
    if ($R.PSObject.Properties['reason'] -and ($R.reason -isnot [string] -or $R.reason -cnotmatch '^[A-Za-z0-9_ .:-]{0,120}$')) { return 'receipt' }
    foreach ($f in 'inventory_hash', 'semantic_hash') { if ($R.PSObject.Properties[$f] -and ($R.$f -isnot [string] -or ($R.$f -cne '' -and $R.$f -cnotmatch '^[0-9a-f]{64}$'))) { return 'receipt' } }
    return ''
}
function Write-RosterIfChanged([string]$Path, [byte[]]$Bytes) {
    if ([IO.File]::Exists($Path)) {
        $old = [IO.File]::ReadAllBytes($Path)
        if ($old.Length -eq $Bytes.Length -and (Get-RosterSha256Hex $old) -ceq (Get-RosterSha256Hex $Bytes)) { return $false }
    }
    $tmp = "$Path.tmp"
    [IO.File]::WriteAllBytes($tmp, $Bytes)
    if ([IO.File]::Exists($Path)) { [IO.File]::Delete($Path) }
    [IO.File]::Move($tmp, $Path)
    return $true
}
# Returns the "roster" block for the manifest. Never throws.
function Build-RosterSidecar {
    param([Parameter(Mandatory)][string]$ProjectRoot, [Parameter(Mandatory)][string]$OutDir, [Parameter(Mandatory)][string]$EnrollFile, [Parameter(Mandatory)][datetime]$Started, [switch]$KeepFiles)
    Set-StrictMode -Version Latest
    $utf = New-Object Text.UTF8Encoding($false)
    $startedText = $Started.ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ', [Globalization.CultureInfo]::InvariantCulture)
    try {
        $enrolled = @(Read-RosterEnrollmentFile $EnrollFile)
        if (-not $enrolled.Count) { return [ordered]@{ schema = 'mt4.roster.manifest.v1'; error = 'ROSTER_ENROLLED.txt is missing or lists no installation: no roster sidecar was written'; generatedUtc = $startedText } }
        $enrollSet = @{}
        foreach ($e in $enrolled) { $enrollSet["$($e.Machine)|$($e.Terminal)|$($e.Server)|$($e.Account)"] = $e }
        $files = New-Object System.Collections.Generic.List[object]; $seen = @{}
        $rejected = New-Object System.Collections.Generic.List[object]; $unenrolled = @{}; $receipts = @{}
        $topDirs = @([IO.Directory]::EnumerateDirectories($ProjectRoot) | Where-Object { ([IO.Path]::GetFileName($_)) -notmatch '^(_|ARCHIVE|mastergpt)' } | Sort-Object)
        foreach ($d in $topDirs) {
            $rd = Join-Path $d 'Roster'
            if (-not [IO.Directory]::Exists($rd)) { continue }
            $label = [IO.Path]::GetFileName($d)
            foreach ($f in @([IO.Directory]::EnumerateFiles($rd, '*.snapshot.json') | Sort-Object)) {
                $name = [IO.Path]::GetFileName($f)
                try {
                    $fi = New-Object IO.FileInfo $f
                    $stamp = "$($fi.Length)-$($fi.LastWriteTimeUtc.Ticks)"
                    if ($fi.Length -lt 20 -or $fi.Length -gt 1500000) { $rejected.Add([ordered]@{ path = "$label/Roster/$name"; code = 'size' }); continue }
                    $bytes = [IO.File]::ReadAllBytes($f)
                    $fi.Refresh()
                    if ($stamp -cne "$($fi.Length)-$($fi.LastWriteTimeUtc.Ticks)") { $rejected.Add([ordered]@{ path = "$label/Roster/$name"; code = 'changing' }); continue }
                    if ($bytes.Length -ge 3 -and $bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF) { $rejected.Add([ordered]@{ path = "$label/Roster/$name"; code = 'bom' }); continue }
                    $text = (New-Object Text.UTF8Encoding($false, $true)).GetString($bytes)
                    $s = ConvertFrom-Json -InputObject $text
                    $code = Test-RosterSnapshotObject $s $startedText $text
                    if ($code) { $rejected.Add([ordered]@{ path = "$label/Roster/$name"; code = $code }); continue }
                    $stream = "$($s.machine_id)|$($s.terminal)|$($s.server)|$($s.account)"
                    if (-not $enrollSet.ContainsKey($stream)) { $unenrolled[$stream] = 1 + [int]$(if ($unenrolled.ContainsKey($stream)) { $unenrolled[$stream] } else { 0 }); continue }
                    $sha = Get-RosterSha256Hex $bytes
                    if ($seen.ContainsKey($sha)) { continue }
                    $seen[$sha] = 1
                    $files.Add([ordered]@{ sha256 = $sha; machine_id = [string]$s.machine_id; terminal = [string]$s.terminal; server = [string]$s.server; account = [string]$s.account; observed_utc = (Get-RosterRawField $text 'observed_utc'); bytes = $bytes.Length; _path = $f })
                } catch { $rejected.Add([ordered]@{ path = "$label/Roster/$name"; code = 'unreadable' }) }
            }
            $rc = Join-Path $rd 'roster_receipt.json'
            if ([IO.File]::Exists($rc)) {
                try {
                    $fi = New-Object IO.FileInfo $rc
                    if ($fi.Length -gt 20 -and $fi.Length -lt 20000) {
                        $rcText = [IO.File]::ReadAllText($rc, $utf)
                        $r = ConvertFrom-Json -InputObject $rcText
                        $code = Test-RosterReceiptObject $r $startedText $rcText
                        if ($code) { $rejected.Add([ordered]@{ path = "$label/Roster/roster_receipt.json"; code = $code }) }
                        else {
                            $stream = "$($r.machine_id)|$($r.terminal)|$($r.server)|$($r.account)"
                            if ($enrollSet.ContainsKey($stream)) {
                                $o = [ordered]@{}
                                foreach ($k in $script:RosterReceiptKeys) { if ($r.PSObject.Properties[$k]) { $o[$k] = $r.$k } }
                                $o['scan_utc'] = Get-RosterRawField $rcText 'scan_utc'
                                $o['file_utc'] = $fi.LastWriteTimeUtc.ToString('yyyy-MM-ddTHH:mm:ssZ', [Globalization.CultureInfo]::InvariantCulture)
                                if (-not $receipts.ContainsKey($stream) -or [string]$receipts[$stream].scan_utc -lt [string]$o.scan_utc) { $receipts[$stream] = $o }
                            }
                        }
                    }
                } catch { $rejected.Add([ordered]@{ path = "$label/Roster/roster_receipt.json"; code = 'unreadable' }) }
            }
        }
        # data first: the immutable payloads, byte for byte, named by their own SHA-256
        $wrote = 0
        foreach ($f in $files) { if (Write-RosterIfChanged (Join-Path $OutDir ("roster_$($f.sha256).json")) ([IO.File]::ReadAllBytes($f._path))) { $wrote++ } }
        $sorted = @($files | Sort-Object @{ Expression = { "$($_.machine_id)|$($_.terminal)|$($_.server)|$($_.account)" } }, @{ Expression = { $_.observed_utc } }, @{ Expression = { $_.sha256 } })
        $indexFiles = @(foreach ($f in $sorted) { [ordered]@{ sha256 = $f.sha256; machine_id = $f.machine_id; terminal = $f.terminal; server = $f.server; account = $f.account; observed_utc = $f.observed_utc; bytes = $f.bytes } })
        $enrolledOut = @(foreach ($e in ($enrolled | Sort-Object Machine, Terminal, Server, Account)) { [ordered]@{ machine_id = $e.Machine; terminal = $e.Terminal; server = $e.Server; account = $e.Account; profile = $e.Profile } })
        $receiptOut = @($receipts.Keys | Sort-Object | ForEach-Object { $receipts[$_] })
        $rejectedOut = @($rejected | Select-Object -First 200)
        $unenrolledOut = @($unenrolled.Keys | Sort-Object | ForEach-Object { $p = $_.Split('|'); [ordered]@{ machine_id = $p[0]; terminal = $p[1]; server = $p[2]; account = $p[3]; files = $unenrolled[$_] } })
        $newestObs = ''; if ($indexFiles.Count) { $newestObs = (@($indexFiles | ForEach-Object { $_.observed_utc }) | Sort-Object | Select-Object -Last 1) }
        $newestScan = ''; if ($receiptOut.Count) { $newestScan = (@($receiptOut | ForEach-Object { $_.scan_utc }) | Sort-Object | Select-Object -Last 1) }
        $index = [ordered]@{ schema = 'mt4.roster.index.v1'; generatedUtc = $startedText; files = $indexFiles; enrolled = $enrolledOut; receipts = $receiptOut; unenrolled = $unenrolledOut; rejected = $rejectedOut; rejectedCount = $rejected.Count }
        $indexBytes = $utf.GetBytes((ConvertTo-Json -InputObject $index -Depth 6))
        [void](Write-RosterIfChanged (Join-Path $OutDir 'mt4dash_roster_index.json') $indexBytes)
        return [ordered]@{ schema = 'mt4.roster.manifest.v1'; index = 'mt4dash_roster_index.json'; indexSha256 = (Get-RosterSha256Hex $indexBytes); files = $indexFiles.Count; streams = $enrolledOut.Count
            observedStreams = @($indexFiles | ForEach-Object { "$($_.machine_id)|$($_.terminal)|$($_.server)|$($_.account)" } | Sort-Object -Unique).Count
            newestObservedUtc = $newestObs; newestScanUtc = $newestScan; rejected = $rejected.Count; unenrolled = $unenrolledOut.Count; generatedUtc = $startedText }
    } catch { return [ordered]@{ schema = 'mt4.roster.manifest.v1'; error = 'roster sidecar failed: ' + $_.Exception.Message; generatedUtc = $startedText } }
}
