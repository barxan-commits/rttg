# MT4_Terminals AUTO-ID + Quant Drive Sync v3.7-VPS
# v3.7 changes:
#   - STALE IDENTITY FILE. A leftover GPT_MT4_TERMINAL_ID_<old account>.txt always won over the live collector files, so a terminal
#     that changed account was reported as the OLD account and the new one as SOURCE NOT DISCOVERED. The identity is now taken from
#     the NEWEST signal (ID file, QuantV2 file, Statement, Trades), not from the ID file first.
#   - The status files now say what was seen: every terminal folder with the account it returned and where that came from,
#     in _sync_status.txt (when a terminal is not found) and in _terminal_identity_map_VPS.txt.
#   - $ExtraDataPaths: list a terminal data folder that is NOT under %APPDATA%\MetaQuotes\Terminal (portable install).
# MT4_Terminals AUTO-ID + Quant Drive Sync v3.6-VPS
# v3.6 changes:
#   - RUNAWAY LOGS. A log bigger than $MaxLogBytes (10 MB) is copied as its LAST $MaxLogBytes only, so one
#     EA that floods its log (gigabytes) cannot fill Drive or slow the dashboard build. The status file says how many were shortened.
#   - A file that disappears or is locked while copying is skipped instead of stopping the whole run.
# MT4_Terminals AUTO-ID + Quant Drive Sync v3.5-VPS
# v3.5 changes:
#   - ROOT FILE OWNERSHIP. HOME and VPS were both writing the SAME two root
#     files (_sync_status.txt and _terminal_identity_map.txt), so whichever ran
#     last made the fleet look like it contained only half the terminals.
#     Each profile now writes its OWN root files:
#         _sync_status_<PROFILE>.txt
#         _terminal_identity_map_<PROFILE>.txt
#     The shared legacy names are no longer written by either script.
#   - JOURNAL DIAGNOSTIC. 'Latest Journal source' picked the newest *.log in
#     the terminal logs folder, which could be metaeditor.log rather than the
#     MT4 date journal. It now considers only YYYYMMDD.log files.
# MT4_Terminals AUTO-ID + Quant Drive Sync v3.4-VPS
# v3.4: compatible with MT4Collector_Quant v2.04 (atomic writes, #END trailers).
#   - Quant file matching is now tag-agnostic (QuantV2 .. QuantV204 and later).
#     The old literal '_QuantV2_' filter would have matched NOTHING once the
#     collector moved to _QuantV204_ filenames.
#   - .tmp files are excluded. They are the collector's in-progress atomic
#     writes; copying them republishes the partial files atomic writes prevent.
#   - Reads the collector's own status file and reports liveness, so a stalled
#     collector is visible even though this copy refreshes the Drive mtime.
#   - Verifies the #END completion trailer on published CSVs.
#   - Fixed '*\\Experts\\*' filters that never matched (two literal backslashes).
# Finds the REAL MT4 terminal data folder by account/report identity instead of stale terminal hashes.
# Read-only: never changes MT4 trades or EA settings.

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

# ---------- CONFIG ----------
$ProjectFolderName = 'MT4_Terminals'
$LookbackDays       = 3
$MachineLabel       = 'VPS'
$SyncVersion        = 'MT4-T-AUTOID-3.7-VPS-QUANT'
# AutoRoster (private staging): when $true the sync also scans the saved profile of the enrolled installations (Roster-SyncHook.ps1, Export-SavedRoster.ps1,
# ROSTER_ENROLLED.txt next to this script). $false = this script behaves exactly like the version it was copied from, apart from the UTC lines in its status files.
$RosterHookEnabled = $false
$CollectorStaleMinutes = 10
$MaxLogBytes = 10MB      # logs bigger than this are copied as their last 10 MB only
$script:cutLogs = @()
# Terminal data folders outside %APPDATA%\MetaQuotes\Terminal (portable installs), e.g. 'C:\MT4\Terminal_x'. Leave empty if none.
$ExtraDataPaths = @()

# Canonical-only policy: this script may write only under My Drive\MT4_Terminals.
# It must never mirror Terminal_9 into the older MT4 RSI EA Data/VPS/M1_Terminal tree.
$CanonicalProjectLeaf = 'MT4_Terminals'

# Existing account -> research terminal mapping.
# Terminal_1 is intentionally left AUTO: if one unknown active account remains, it is assigned there.
$AccountMap = [ordered]@{
    '48733632' = 'Terminal_2'
    '48750175' = 'Terminal_4'
    '48740502' = 'Terminal_9'
    '3001225' = 'Terminal_live1'
    '48754540' = 'Terminal_tolive1'
   

}

# Prevent two copies of this VPS sync from running at the same time.
$mutexName = 'Global\MT4_Terminals_VPS_Sync_v33'
$createdNew = $false
$syncMutex = New-Object System.Threading.Mutex($true, $mutexName, [ref]$createdNew)
if (-not $createdNew) {
    Write-Output 'Another MT4_Terminals VPS sync instance is already running. Exiting.'
    exit 0
}

function Assert-CanonicalDestination([string]$Path, [string]$ProjectRoot) {
    $rootFull = [System.IO.Path]::GetFullPath($ProjectRoot).TrimEnd('\') + '\'
    $pathFull = [System.IO.Path]::GetFullPath($Path)
    if (-not $pathFull.StartsWith($rootFull, [System.StringComparison]::OrdinalIgnoreCase)) {
        throw "REFUSING NON-CANONICAL DESTINATION: $pathFull (allowed root: $rootFull)"
    }
}

function Find-DriveProjectRoot {
    $candidates = @(
        'I:\My Drive\MT4_Terminals',
        'G:\My Drive\MT4_Terminals',
        'H:\My Drive\MT4_Terminals',
        'D:\My Drive\MT4_Terminals'
    )
    foreach ($p in $candidates) { if (Test-Path -LiteralPath $p) { return $p } }

    foreach ($d in (Get-PSDrive -PSProvider FileSystem -ErrorAction SilentlyContinue)) {
        $p = Join-Path $d.Root 'My Drive\MT4_Terminals'
        if (Test-Path -LiteralPath $p) { return $p }
    }
    throw "Could not find Google Drive project folder 'My Drive\\MT4_Terminals'."
}

# Every identity signal a terminal folder has: [account, time, where it came from]. The NEWEST one is the live identity.
function Get-IdentityCandidates([string]$DataPath) {
    $c = @()
    $filesPath = Join-Path $DataPath 'MQL4\Files'
    if (-not (Test-Path -LiteralPath $filesPath)) { return $c }

    foreach ($f in @(Get-ChildItem -LiteralPath $filesPath -Filter 'GPT_MT4_TERMINAL_ID_*.txt' -File -ErrorAction SilentlyContinue)) {
        if ($f.BaseName -match 'GPT_MT4_TERMINAL_ID_(\d+)$') { $c += [pscustomobject]@{ Account=$Matches[1]; Time=$f.LastWriteTime; Source='ID file'; Rank=0 } }
    }
    # QuantV2 files live one level deeper in MQL4\Files\GPT_REPORTS (.tmp = in-progress write, ignored).
    $qPath = Join-Path $filesPath 'GPT_REPORTS'
    if (Test-Path -LiteralPath $qPath) {
        $q = Get-ChildItem -LiteralPath $qPath -File -ErrorAction SilentlyContinue |
             Where-Object { $_.Extension -ne '.tmp' -and $_.Name -match '_\d+_Quant[A-Za-z0-9]*_' } |
             Sort-Object LastWriteTime -Descending | Select-Object -First 1
        if ($q -and $q.Name -match '_(\d+)_Quant[A-Za-z0-9]*_') { $c += [pscustomobject]@{ Account=$Matches[1]; Time=$q.LastWriteTime; Source='Quant file'; Rank=1 } }
    }
    $st = Get-ChildItem -LiteralPath $filesPath -Filter 'Statement_*.csv' -File -ErrorAction SilentlyContinue |
          Sort-Object LastWriteTime -Descending | Select-Object -First 1
    if ($st -and $st.BaseName -match '^Statement_(\d+)$') { $c += [pscustomobject]@{ Account=$Matches[1]; Time=$st.LastWriteTime; Source='Statement'; Rank=2 } }
    $tr = Get-ChildItem -LiteralPath $filesPath -Filter 'Trades_*_????-??-??.csv' -File -ErrorAction SilentlyContinue |
          Sort-Object LastWriteTime -Descending | Select-Object -First 1
    if ($tr -and $tr.Name -match '^Trades_(\d+)_') { $c += [pscustomobject]@{ Account=$Matches[1]; Time=$tr.LastWriteTime; Source='Trades file'; Rank=3 } }
    return $c
}

function Get-AccountFromTerminalFolder([string]$DataPath) {
    $c = @(Get-IdentityCandidates $DataPath)
    if (-not $c.Count) { return $null }
    return ($c | Sort-Object -Property @{Expression='Time';Descending=$true}, @{Expression='Rank';Descending=$false} | Select-Object -First 1).Account
}

function Get-CollectorHealth([string]$ReportsDir, [string]$Logical, [string]$Acct) {
    if (-not (Test-Path -LiteralPath $ReportsDir)) { return $null }

    $st = Get-ChildItem -LiteralPath $ReportsDir -File -ErrorAction SilentlyContinue |
          Where-Object { $_.Name -like "*_${Logical}_${Acct}_Quant*_collector_status.txt" } |
          Sort-Object LastWriteTime -Descending | Select-Object -First 1
    if (-not $st) { return $null }

    $h = @{}
    foreach ($line in (Get-Content -LiteralPath $st.FullName -ErrorAction SilentlyContinue)) {
        if ($line -match '^\s*([A-Za-z_][A-Za-z_ ]*?)\s*:\s*(.+?)\s*$') { $h[$Matches[1].Trim()] = $Matches[2].Trim() }
    }

    $updated = $null
    if ($h.ContainsKey('Updated')) {
        try { $updated = [datetime]::ParseExact($h['Updated'],'yyyy.MM.dd HH:mm:ss',$null) } catch { $updated = $null }
    }

    [pscustomobject]@{
        File          = $st.Name
        Version       = $(if ($st.Name -match '_(Quant[A-Za-z0-9]*)_') { $Matches[1] } else { 'unknown' })
        Updated       = $updated
        AgeMinutes    = $(if ($updated) { [math]::Round(((Get-Date) - $updated).TotalMinutes,1) } else { $null })
        RunId         = $h['run_id']
        SinceLastPoll = $h['seconds_since_last_poll']
        Stalls        = $h['timer_stalls_detected']
        Tracked       = $h['Tracked tickets']
        ClosedRows    = $h['Closed rows remembered']
        DataPath      = $h['terminal_data_path']
        Connected     = $h['connected']
    }
}

function Test-CsvTrailer([string]$Path) {
    try {
        $last = Get-Content -LiteralPath $Path -Tail 1 -ErrorAction Stop
        return (([string]$last).TrimStart('"').StartsWith('#END'))
    } catch { return $false }
}

function Copy-Verified([string]$Source, [string]$Destination) {
    if (-not (Test-Path -LiteralPath $Source)) { return $null }
    Assert-CanonicalDestination $Destination $script:projectRoot
    $destDir = Split-Path -Parent $Destination
    New-Item -ItemType Directory -Force -Path $destDir | Out-Null
    $len = 0; try { $len = (Get-Item -LiteralPath $Source -ErrorAction Stop).Length } catch { return $null }
    if ($Source -like '*.log' -and $len -gt $MaxLogBytes) {
        # v3.6: a runaway log can be gigabytes. Copy only its last $MaxLogBytes (MT4 logs are UTF-16: start on a character).
        try {
            $in = [System.IO.File]::Open($Source, 'Open', 'Read', 'ReadWrite,Delete')
            try {
                $start = [long]($in.Length - $MaxLogBytes); if ($start % 2 -ne 0) { $start-- }
                [void]$in.Seek($start, 'Begin')
                $out = [System.IO.File]::Create($Destination)
                try { $in.CopyTo($out) } finally { $out.Dispose() }
            } finally { $in.Dispose() }
        } catch { return $null }
        $s = Get-Item -LiteralPath $Source -ErrorAction SilentlyContinue
        $d = Get-Item -LiteralPath $Destination -ErrorAction SilentlyContinue
        if (-not $s -or -not $d) { return $null }
        $script:cutLogs += $Source
        return [pscustomobject]@{
            Source=$Source; Destination=$Destination; SourceBytes=$d.Length; DestinationBytes=$d.Length
            SourceWrite=$s.LastWriteTime; DestinationWrite=$d.LastWriteTime; Match=$true
        }
    }
    try { Copy-Item -LiteralPath $Source -Destination $Destination -Force -ErrorAction Stop } catch { return $null }
    $s = Get-Item -LiteralPath $Source -ErrorAction SilentlyContinue
    $d = Get-Item -LiteralPath $Destination -ErrorAction SilentlyContinue
    if (-not $s -or -not $d) { return $null }
    [pscustomobject]@{
        Source=$Source; Destination=$Destination
        SourceBytes=$s.Length; DestinationBytes=$d.Length
        SourceWrite=$s.LastWriteTime; DestinationWrite=$d.LastWriteTime
        Match=($s.Length -eq $d.Length)
    }
}

$runStart = Get-Date
$projectRoot = Find-DriveProjectRoot
if ((Split-Path -Leaf $projectRoot) -ne $CanonicalProjectLeaf) { throw "Unexpected project root: $projectRoot" }
$metaRoot = Join-Path $env:APPDATA 'MetaQuotes\Terminal'
if (-not (Test-Path -LiteralPath $metaRoot)) { throw "MetaQuotes Terminal root not found: $metaRoot" }

# Discover every actual MT4 data folder by its current account identity.
$discovered = @()
$scanned = @()
$folders = @(Get-ChildItem -LiteralPath $metaRoot -Directory -ErrorAction Stop)
foreach ($x in $ExtraDataPaths) { if ($x -and (Test-Path -LiteralPath $x)) { $folders += Get-Item -LiteralPath $x } }
foreach ($fd in $folders) {
    $dp = $fd.FullName
    if (-not (Test-Path -LiteralPath (Join-Path $dp 'MQL4'))) { continue }
    $cand = @(Get-IdentityCandidates $dp)
    $acct = Get-AccountFromTerminalFolder $dp
    $what = if ($cand.Count) { ($cand | Sort-Object Time -Descending | ForEach-Object { "$($_.Source) $($_.Account) $($_.Time.ToString('MM-dd HH:mm'))" }) -join '; ' } else { 'no identity files' }
    $scanned += "$($fd.Name) | account=$(if ($acct) { $acct } else { '-' }) | $what"
    if ($acct) {
        $discovered += [pscustomobject]@{ Account=$acct; DataPath=$dp; Hash=$fd.Name }
    }
}

# If duplicate account folders exist, choose the one with the freshest local identity/report/log activity.
$active = @{}
foreach ($g in ($discovered | Group-Object Account)) {
    $best = $null; $bestTime = [datetime]::MinValue
    foreach ($x in $g.Group) {
        $times = @()
        foreach ($p in @(
            (Join-Path $x.DataPath 'MQL4\Files'),
            (Join-Path $x.DataPath 'MQL4\Logs'),
            (Join-Path $x.DataPath 'logs')
        )) {
            if (Test-Path -LiteralPath $p) {
                $f = Get-ChildItem -LiteralPath $p -File -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
                if ($f) { $times += $f.LastWriteTime }
            }
        }
        $t = if ($times.Count) { ($times | Sort-Object -Descending | Select-Object -First 1) } else { [datetime]::MinValue }
        if ($t -gt $bestTime) { $bestTime=$t; $best=$x }
    }
    if ($best) { $active[$g.Name] = $best }
}

# VPS Phase-1B script uses explicit mappings only.
# Do not auto-assign an unknown account to Terminal_1.

$allStatus = @()
foreach ($acct in $AccountMap.Keys) {
    $logical = $AccountMap[$acct]
    $destRoot = Join-Path $projectRoot $logical
    New-Item -ItemType Directory -Force -Path (Join-Path $destRoot 'Reports'),(Join-Path $destRoot 'Experts'),(Join-Path $destRoot 'Journal') | Out-Null

    if (-not $active.ContainsKey($acct)) {
        $status = @(
            "AutoSync version: $SyncVersion",
            "Logical terminal: $logical",
            "Expected account: $acct",
            "Run started: $($runStart.ToString('yyyy-MM-dd HH:mm:ss'))",
            "Run started UTC: $($runStart.ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ',[Globalization.CultureInfo]::InvariantCulture))",
            "Sync profile: $MachineLabel",
            'STATUS: SOURCE NOT DISCOVERED',
            'Hint: attach HistoryExporter_AUTOID_v2 once, or ensure Statement_<account>.csv exists in MQL4\\Files.',
            "Terminal folders scanned: $($scanned.Count) (folder | account used | identity signals, newest first)"
        ) + @($scanned | ForEach-Object { '  ' + $_ }) -join "`r`n"
        Set-Content -LiteralPath (Join-Path $destRoot '_sync_status.txt') -Value $status -Encoding UTF8
        $allStatus += "$logical account=$acct SOURCE_NOT_DISCOVERED"
        continue
    }

    $src = $active[$acct].DataPath
    $results = @()
    $script:cutLogs = @()
    $labelMismatch = ''

    # Reports: main statement + recent daily files + identity/status.
    $filesPath = Join-Path $src 'MQL4\Files'
    foreach ($f in (Get-ChildItem -LiteralPath $filesPath -File -ErrorAction SilentlyContinue | Where-Object {
        $_.Name -eq "Statement_$acct.csv" -or
        $_.Name -like "Trades_${acct}_*.csv" -or
        $_.Name -like 'GPT_MT4_TERMINAL_ID_*.txt' -or
        $_.Name -like 'GPT_MT4_EXPORTER_STATUS_*.txt'
    })) {
        if ($f.Name -like 'Trades_*' -and $f.LastWriteTime -lt (Get-Date).AddDays(-$LookbackDays)) { continue }
        $results += Copy-Verified $f.FullName (Join-Path (Join-Path $destRoot 'Reports') $f.Name)
    }

    # QuantV2 reports/state: collector writes these under MQL4\Files\GPT_REPORTS.
    # Match BOTH logical terminal and account so stale/mislabelled files cannot leak
    # into another terminal's Drive folder.
    $quantPath = Join-Path $filesPath 'GPT_REPORTS'
    if (Test-Path -LiteralPath $quantPath) {
        # Tag-agnostic: matches QuantV2, QuantV201 ... QuantV204 and later.
        # .tmp files are the collector's in-progress atomic writes and must NEVER
        # be copied - doing so republishes exactly the partial files that the
        # atomic write was introduced to eliminate.
        $quantPattern = "*_${logical}_${acct}_Quant*"
        foreach ($f in (Get-ChildItem -LiteralPath $quantPath -File -ErrorAction SilentlyContinue |
                         Where-Object { $_.Name -like $quantPattern -and $_.Extension -ne '.tmp' })) {
            $results += Copy-Verified $f.FullName (Join-Path (Join-Path $destRoot 'Reports') $f.Name)
        }
        # AutoRoster (private staging): files of this account exist in GPT_REPORTS but the label of the account map selects none of them (the label must be the one the collector writes into its file names).
        # Nothing is copied by guessing and the mask is not widened: the status says so and the dashboard shows the account as not syncing.
        $labelSeen = @(Get-ChildItem -LiteralPath $quantPath -File -ErrorAction SilentlyContinue | Where-Object { $_.Name -like "*_${acct}_Quant*" -and $_.Extension -ne '.tmp' })
        if ($labelSeen.Count -gt 0 -and @($labelSeen | Where-Object { $_.Name -like $quantPattern }).Count -eq 0) { $labelMismatch = "LABEL MISMATCH: $($labelSeen.Count) collector file(s) of account $acct exist in GPT_REPORTS but none matches the label '$logical' (mask $quantPattern); first: $($labelSeen[0].Name). Nothing was copied for this account." }
    }

    # Today + recent Journal/Experts logs. Use actual discovered terminal data path.
    $cut = (Get-Date).AddDays(-$LookbackDays)
    foreach ($spec in @(
        @{Src=(Join-Path $src 'MQL4\Logs'); Dst=(Join-Path $destRoot 'Experts')},
        @{Src=(Join-Path $src 'logs');       Dst=(Join-Path $destRoot 'Journal')}
    )) {
        if (Test-Path -LiteralPath $spec.Src) {
            foreach ($f in (Get-ChildItem -LiteralPath $spec.Src -Filter '*.log' -File -ErrorAction SilentlyContinue | Where-Object {$_.LastWriteTime -ge $cut})) {
                $results += Copy-Verified $f.FullName (Join-Path $spec.Dst $f.Name)
            }
        }
    }

    # Copy-Verified returns $null when a source vanishes mid-run; without this
    # the null lands in the array and inflates "Files copied/verified".
    $results = @($results | Where-Object { $_ -ne $null })

    $bad = @($results | Where-Object { -not $_.Match })
    # Was '*\\Experts\\*' (two literal backslashes) - never matched, so the
    # Latest-* diagnostic lines were silently absent from every status file.
    $latestExperts = $results | Where-Object {$_.Destination -like '*\Experts\*'} | Sort-Object SourceWrite -Descending | Select-Object -First 1
    # Only MT4 date journals (YYYYMMDD.log). Without this, metaeditor.log - which
    # lives in the same folder and is written constantly - wins on recency and the
    # diagnostic reports the wrong file.
    $latestJournal = $results |
        Where-Object {$_.Destination -like '*\Journal\*' -and
                      [System.IO.Path]::GetFileName($_.Destination) -match '^\d{8}\.log$'} |
        Sort-Object SourceWrite -Descending | Select-Object -First 1
    $latestReport  = $results | Where-Object {$_.Destination -like '*\Reports\*'} | Sort-Object SourceWrite -Descending | Select-Object -First 1

    $lines = @(
        "AutoSync version: $SyncVersion",
        "Machine: $env:COMPUTERNAME",
        "Sync profile: $MachineLabel",
        "Logical terminal: $logical",
        "Account: $acct",
        "Terminal hash: $($active[$acct].Hash)",
        "Detected data path: $src",
        "Run started: $($runStart.ToString('yyyy-MM-dd HH:mm:ss'))",
        "Run started UTC: $($runStart.ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ',[Globalization.CultureInfo]::InvariantCulture))",
        "Run finished: $((Get-Date).ToString('yyyy-MM-dd HH:mm:ss'))",
        "Run finished UTC: $((Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ',[Globalization.CultureInfo]::InvariantCulture))",
        "Files copied/verified: $(@($results).Count)",
        "Size mismatches: $($bad.Count)"
    )
    if (@($script:cutLogs).Count) { $lines += "Logs shortened to the last $([int]($MaxLogBytes / 1MB)) MB: $(@($script:cutLogs).Count)" }
    if ($latestExperts) { $lines += "Latest Experts source: $($latestExperts.Source) | bytes=$($latestExperts.SourceBytes) | write=$($latestExperts.SourceWrite.ToString('yyyy-MM-dd HH:mm:ss')) | destinationBytes=$($latestExperts.DestinationBytes)" }
    if ($latestJournal) { $lines += "Latest Journal source: $($latestJournal.Source) | bytes=$($latestJournal.SourceBytes) | write=$($latestJournal.SourceWrite.ToString('yyyy-MM-dd HH:mm:ss')) | destinationBytes=$($latestJournal.DestinationBytes)" }
    if ($latestReport)  { $lines += "Latest Report source: $($latestReport.Source) | bytes=$($latestReport.SourceBytes) | write=$($latestReport.SourceWrite.ToString('yyyy-MM-dd HH:mm:ss')) | destinationBytes=$($latestReport.DestinationBytes)" }
    # ---- Collector liveness, read from the file the collector itself wrote ----
    # A stalled collector still gets its Drive mtime refreshed by this very copy,
    # so freshness must be judged from CONTENT. Terminal_4 sat frozen for 45
    # minutes on 26 Aug while looking perfectly healthy in Drive.
    $health = Get-CollectorHealth (Join-Path $destRoot 'Reports') $logical $acct
    $collectorProblem = $false
    if ($labelMismatch) { $lines += $labelMismatch; $collectorProblem = $true }

    if ($health) {
        $lines += "Collector build: $($health.Version)"
        $lines += "Collector updated: $(if ($health.Updated) { $health.Updated.ToString('yyyy-MM-dd HH:mm:ss') } else { 'UNPARSED' })"
        $lines += "Collector age minutes: $($health.AgeMinutes)"
        $lines += "Collector run_id: $($health.RunId)"
        $lines += "Collector tracked tickets: $($health.Tracked)"
        $lines += "Collector closed rows: $($health.ClosedRows)"
        if ($health.SinceLastPoll) { $lines += "Collector seconds since last poll: $($health.SinceLastPoll)" }
        if ($health.Stalls)        { $lines += "Collector timer stalls: $($health.Stalls)" }
        if ($health.Connected)     { $lines += "Collector connected: $($health.Connected)" }

        if ($health.AgeMinutes -ne $null -and $health.AgeMinutes -gt $CollectorStaleMinutes) {
            $lines += "COLLECTOR WARNING: status is $($health.AgeMinutes) min old (threshold $CollectorStaleMinutes) - collector may have stalled"
            $collectorProblem = $true
        }

        # Cross-check the collector's self-declared data path against the folder
        # this script discovered. A mismatch means the label is pointed at the
        # wrong terminal - the failure mode behind the T2/T4 confusion.
        if ($health.DataPath -and ($health.DataPath.TrimEnd('\') -ne $src.TrimEnd('\'))) {
            $lines += "COLLECTOR WARNING: identity mismatch. collector says '$($health.DataPath)' but sync discovered '$src'"
            $collectorProblem = $true
        }
    } else {
        $lines += 'Collector status: NOT FOUND (QuantV2xx collector not attached, or not yet written)'
    }

    # ---- Completion-trailer verification on atomically published CSVs ----
    # v2.04 ends every full-rewrite CSV with #END. Missing trailer means the file
    # is truncated - either a partial write or a partial copy.
    # Only v2.04 and later emit #END. Checking older collectors would warn on
    # every terminal, and a warning that is always on is a warning nobody reads.
    $trailerBad     = @()
    $trailerChecked = 0
    foreach ($tf in (Get-ChildItem -LiteralPath (Join-Path $destRoot 'Reports') -File -ErrorAction SilentlyContinue |
                     Where-Object { $_.Name -like "*_${logical}_${acct}_Quant*" -and
                                    ($_.Name -like '*_active_state.csv' -or
                                     $_.Name -like '*_open_now.csv' -or
                                     $_.Name -like '*_basket_state.csv') })) {
        $capable = $false
        if ($tf.Name -match '_QuantV2(\d+)_') { $capable = ([int]$Matches[1] -ge 4) }
        if (-not $capable) { continue }

        $trailerChecked++
        if (-not (Test-CsvTrailer $tf.FullName)) { $trailerBad += $tf.Name }
    }
    if ($trailerBad.Count -gt 0) {
        $lines += "TRAILER WARNING: incomplete file(s): $($trailerBad -join ', ')"
        $collectorProblem = $true
    } elseif ($trailerChecked -gt 0) {
        $lines += "Trailer check: OK ($trailerChecked files)"
    } else {
        $lines += 'Trailer check: n/a (collector predates #END trailers)'
    }

    $lines += if ($labelMismatch)      {'STATUS: LABEL MISMATCH - NO FILES COPIED'}
              elseif ($bad.Count -ne 0)   {'STATUS: COPY SIZE MISMATCH'}
              elseif ($collectorProblem) {'STATUS: OK (COLLECTOR WARNING)'}
              else                     {'STATUS: OK'}
    Set-Content -LiteralPath (Join-Path $destRoot '_sync_status.txt') -Value ($lines -join "`r`n") -Encoding UTF8
    $allStatus += "$logical account=$acct hash=$($active[$acct].Hash) copied=$(@($results).Count) mismatches=$($bad.Count) labelmismatch=$(if ($labelMismatch) { 1 } else { 0 })"
}

# ---- AutoRoster (private staging; OFF unless $RosterHookEnabled is $true): read-only scan of the SAVED profile of the installations listed in ----
# ---- ROSTER_ENROLLED.txt. It publishes sanitized snapshots under <terminal>\Roster and never changes MT4, a schedule or the files above. ----
$rosterLine = ''
if ($RosterHookEnabled) {
    try {
        $rosterHook = Join-Path $PSScriptRoot 'Roster-SyncHook.ps1'
        if (Test-Path -LiteralPath $rosterHook) { . $rosterHook; $rosterLine = Invoke-RosterHook -Active $active -AccountMap $AccountMap -ProjectRoot $projectRoot -Profile $MachineLabel -HookRoot $PSScriptRoot }
        else { $rosterLine = 'roster hook: Roster-SyncHook.ps1 not found next to this script' }
    } catch { $rosterLine = 'roster hook error (the sync was not affected): ' + $_.Exception.Message }
    Write-Output $rosterLine
}

# Project-wide heartbeat / identity map for remote diagnosis.
$heartbeat = @(
    "AutoSync version: $SyncVersion",
    "Machine: $env:COMPUTERNAME",
        "Sync profile: $MachineLabel",
    "Run: $((Get-Date).ToString('yyyy-MM-dd HH:mm:ss'))",
    "Run UTC: $((Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ',[Globalization.CultureInfo]::InvariantCulture))",
    "Project: $projectRoot",
    "Destination policy: CANONICAL ONLY (no RSI/M1_Terminal mirror)",
    "Discovered account folders: $($active.Count)",
    ''
) + $allStatus
# Profile-scoped: HOME and VPS must not overwrite each other's fleet heartbeat.
Set-Content -LiteralPath (Join-Path $projectRoot '_sync_status_VPS.txt') -Value ($heartbeat -join "`r`n") -Encoding UTF8

$mapLines = @('MT4_Terminals AUTO-ID map (VPS profile only)', "Updated=$((Get-Date).ToString('yyyy-MM-dd HH:mm:ss'))", '')
$mapLines = @($mapLines[0], $mapLines[1], "UpdatedUtc=$((Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ',[Globalization.CultureInfo]::InvariantCulture))", $mapLines[2])
foreach ($acct in $active.Keys | Sort-Object) {
    $logical = if ($AccountMap.Contains($acct)) {$AccountMap[$acct]} else {'UNMAPPED'}
    $mapLines += "$logical | account=$acct | hash=$($active[$acct].Hash) | data=$($active[$acct].DataPath)"
}
$mapLines += ''; $mapLines += 'Terminal folders scanned (folder | account used | identity signals, newest first):'
$mapLines += @($scanned | ForEach-Object { '  ' + $_ })
Set-Content -LiteralPath (Join-Path $projectRoot '_terminal_identity_map_VPS.txt') -Value ($mapLines -join "`r`n") -Encoding UTF8

# Release single-instance lock.
if ($syncMutex) { try { $syncMutex.ReleaseMutex() } catch {} ; $syncMutex.Dispose() }
