# Roster-SyncHook.ps1 - automatic saved-roster scan for the MT4_Terminals sync scripts (PRIVATE STAGING, off by default).
#
# Dot-source it from the HOME or VPS sync script AFTER the per-terminal loop and call Invoke-RosterHook once per run.
# It never touches MT4: it reads each ENROLLED demo installation's saved profile through Export-SavedRoster.ps1 (read-only), keeps
# the cache, the key and every raw input in a local stage folder that is never synced, and publishes only the sanitized outputs:
#     <project>\<logical terminal>\Roster\<name>.snapshot.json   immutable, one file per change of the saved profile, kept for ever
#     <project>\<logical terminal>\Roster\roster_receipt.json    replaced on every scan: proof of freshness or the dated reason it failed
#     <project>\_roster_status_<PROFILE>.txt                      one readable line per enrolled installation (UTC)
# A snapshot counts as published only after the copy on Drive has been read back and its SHA-256 equals the local file ("acknowledged");
# an unacknowledged snapshot is retried on every run. A failed scan never removes or replaces a published snapshot.
# Enrolment is explicit: ROSTER_ENROLLED.txt next to this script, one installation per line:
#     PROFILE | account | collector terminal label | broker server | machine alias [| logical terminal folder]
# An installation that merely appears is never enrolled. The machine alias is chosen by you and never changes (it is NOT the collector's
# Machine: label, which switches between pc and HOME). Nothing here changes a schedule, an interval or the existing status files.
# Strict mode is set INSIDE the functions only: dot-sourcing must not change how the sync script around it behaves.

function Get-RosterHash([string]$Path) {
    $sha = [Security.Cryptography.SHA256]::Create()
    try {
        $fs = [IO.File]::Open($Path, 'Open', 'Read', 'ReadWrite')
        try { return [BitConverter]::ToString($sha.ComputeHash($fs)).Replace('-', '').ToLowerInvariant() } finally { $fs.Dispose() }
    } finally { $sha.Dispose() }
}
function Get-RosterBucket([string]$Machine, [string]$Terminal, [string]$Server, [string]$Account) {
    $sha = [Security.Cryptography.SHA256]::Create()
    try { return [BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes("$Machine|$Terminal|$Server|$Account"))).Replace('-', '').ToLowerInvariant() } finally { $sha.Dispose() }
}
function Read-RosterEnrollment([string]$Path) {
    $out = @()
    if (-not (Test-Path -LiteralPath $Path)) { return $out }
    foreach ($line in @(Get-Content -LiteralPath $Path -ErrorAction Stop)) {
        $t = ([string]$line).Trim()
        if (-not $t -or $t.StartsWith('#')) { continue }
        $p = @($t -split '\s*\|\s*')
        if ($p.Count -lt 5 -or $p[0] -notmatch '^(HOME|VPS)$' -or $p[1] -notmatch '^[1-9][0-9]{0,11}$') { continue }
        if ($p[2] -notmatch '^[A-Za-z0-9][A-Za-z0-9_. -]{0,63}$' -or $p[3] -notmatch '^[A-Za-z0-9][A-Za-z0-9_. -]{0,79}$' -or $p[4] -notmatch '^[A-Za-z0-9][A-Za-z0-9_.-]{0,47}$') { continue }
        $out += [pscustomobject]@{ Profile = $p[0]; Account = $p[1]; Terminal = $p[2]; Server = $p[3]; Machine = $p[4]; Logical = $(if ($p.Count -gt 5 -and $p[5]) { $p[5] } else { '' }) }
    }
    return $out
}
function Write-RosterText([string]$Path, [string]$Text) {
    $tmp = "$Path.part"
    [IO.File]::WriteAllText($tmp, $Text, (New-Object Text.UTF8Encoding($false)))
    Move-Item -LiteralPath $tmp -Destination $Path -Force
}
function Get-RosterHookReason([string]$Message) {
    if ($Message -like 'Stage only to*') { return 'stage_path_refused' }
    if ($Message -like '*collector*') { return 'collector_unavailable' }
    if ($Message -like '*unsupported*' -or $Message -like 'Use local existing*') { return 'path_unsafe' }
    return 'scan_error'
}
# The receipt the exporter could not write (it never started): same schema, dated now, status failed.
function Write-RosterFailedReceipt([string]$Stage, $Row, [string]$Reason) {
    $r = [ordered]@{ schema = 'mt4.roster.receipt.v1'; machine_id = $Row.Machine; terminal = $Row.Terminal; server = $Row.Server; account = $Row.Account
        scan_utc = [datetime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ss.fffffffZ',[Globalization.CultureInfo]::InvariantCulture); status = 'failed'; reason = $Reason; inventory_hash = ''; semantic_hash = ''
        charts = 0; rows = 0; parsed = 0; snapshot = ''; key_id = ''; exporter = 'hook-1.0' }
    $bucket = Get-RosterBucket $Row.Machine $Row.Terminal $Row.Server $Row.Account
    Write-RosterText (Join-Path $Stage "$bucket.receipt.json") (ConvertTo-Json -InputObject $r -Compress -Depth 4)
}
# Copy every snapshot Drive does not have yet; acknowledge it only when the Drive copy reads back identical.
function Publish-RosterOutbox([string]$Stage, [string]$DestDir, [string]$ProjectRoot, [int]$Max) {
    Set-StrictMode -Version Latest
    $res = [pscustomobject]@{ Uploaded = 0; Pending = 0; Healed = 0; Error = '' }
    $rootFull = [IO.Path]::GetFullPath($ProjectRoot).TrimEnd('\', '/') + [IO.Path]::DirectorySeparatorChar
    $destFull = [IO.Path]::GetFullPath($DestDir)
    if (-not $destFull.StartsWith($rootFull, [StringComparison]::OrdinalIgnoreCase)) { $res.Error = 'destination_outside_project'; return $res }
    $ackFile = Join-Path $Stage 'acked.txt'
    $acked = @{}
    if (Test-Path -LiteralPath $ackFile) { foreach ($l in @(Get-Content -LiteralPath $ackFile)) { $q = ([string]$l).Split(' ', 2); if ($q.Count -eq 2 -and $q[0] -match '^[0-9a-f]{64}$') { $acked[$q[1]] = $q[0] } } }
    $snaps = @(Get-ChildItem -LiteralPath $Stage -Filter '*.snapshot.json' -File | Sort-Object Name)
    try { [void][IO.Directory]::CreateDirectory($DestDir) } catch { $res.Error = 'destination_unavailable'; $res.Pending = @($snaps | Where-Object { -not $acked.ContainsKey($_.Name) }).Count; return $res }
    $count = 0
    foreach ($f in $snaps) {
        $dest = Join-Path $DestDir $f.Name
        $hash = $null
        if ($acked.ContainsKey($f.Name)) {
            # acknowledged before: heal only if it vanished from Drive or no longer matches (a file already there is never rewritten blindly)
            if (Test-Path -LiteralPath $dest) { continue }
            $hash = $acked[$f.Name]
        }
        if ($count -ge $Max) { $res.Pending++; continue }
        try {
            if (-not $hash) { $hash = Get-RosterHash $f.FullName }
            if ((Test-Path -LiteralPath $dest) -and ((Get-RosterHash $dest) -eq $hash)) { Add-Content -LiteralPath $ackFile -Value "$hash $($f.Name)" -Encoding ASCII; $acked[$f.Name] = $hash; continue }
            if (Test-Path -LiteralPath $dest) { $res.Error = 'drive_file_differs:' + $f.Name; $res.Pending++; continue }   # never overwrite a published snapshot
            $tmp = "$dest.part"
            Copy-Item -LiteralPath $f.FullName -Destination $tmp -Force -ErrorAction Stop
            if ((Get-RosterHash $tmp) -ne $hash) { Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue; $res.Pending++; $res.Error = 'copy_mismatch'; continue }
            Move-Item -LiteralPath $tmp -Destination $dest -Force -ErrorAction Stop
            if ((Get-RosterHash $dest) -ne $hash) { $res.Pending++; $res.Error = 'readback_mismatch'; continue }
            if (-not $acked.ContainsKey($f.Name)) { Add-Content -LiteralPath $ackFile -Value "$hash $($f.Name)" -Encoding ASCII; $res.Uploaded++ } else { $res.Healed++ }
            $acked[$f.Name] = $hash; $count++
        } catch { $res.Pending++; $res.Error = 'copy_failed' }
    }
    return $res
}

# Returns one summary string per run (also written to _roster_status_<PROFILE>.txt). Never throws.
function Invoke-RosterHook {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)][hashtable]$Active,          # the sync's own discovery: account -> object with DataPath and Hash
        [Parameter(Mandatory)]$AccountMap,                 # the sync's account -> logical terminal map (a destination folder is needed)
        [Parameter(Mandatory)][string]$ProjectRoot,        # the Drive project folder (MT4_Terminals)
        [Parameter(Mandatory)][ValidateSet('HOME', 'VPS')][string]$Profile,
        [Parameter(Mandatory)][string]$HookRoot,           # folder with Export-SavedRoster.ps1 and ROSTER_ENROLLED.txt
        [string]$StageRoot = '',
        [int]$MaxUploads = 40
    )
    Set-StrictMode -Version Latest
    $started = [datetime]::UtcNow
    $summary = New-Object System.Collections.Generic.List[string]
    try {
        if (Test-Path -LiteralPath (Join-Path $HookRoot 'ROSTER_HOOK_OFF.txt')) { return 'roster hook: switched off by ROSTER_HOOK_OFF.txt' }
        $exporter = Join-Path $HookRoot 'Export-SavedRoster.ps1'
        if (-not (Test-Path -LiteralPath $exporter)) { return 'roster hook: Export-SavedRoster.ps1 not found next to the hook' }
        if (-not $StageRoot) { $StageRoot = Join-Path $(if ($env:LOCALAPPDATA) { $env:LOCALAPPDATA } else { [IO.Path]::GetTempPath() }) 'MT4DashRoster' }
        $enrolled = @(Read-RosterEnrollment (Join-Path $HookRoot 'ROSTER_ENROLLED.txt') | Where-Object { $_.Profile -eq $Profile })
        $lines = @("Roster scan $Profile", "Run UTC: $($started.ToString('yyyy-MM-ddTHH:mm:ssZ',[Globalization.CultureInfo]::InvariantCulture))", "Enrolled installations on this PC: $($enrolled.Count)", '')
        foreach ($row in $enrolled) {
            $logical = if ($row.Logical) { $row.Logical } elseif ($AccountMap.Contains($row.Account)) { [string]$AccountMap[$row.Account] } else { '' }
            $bucket = Get-RosterBucket $row.Machine $row.Terminal $row.Server $row.Account
            $stage = Join-Path $StageRoot $bucket.Substring(0, 16)
            $state = ''; $err = ''
            try {
                [void][IO.Directory]::CreateDirectory($stage)
                if (-not $logical) { $state = 'failed: not_mapped'; Write-RosterFailedReceipt $stage $row 'not_mapped' }
                elseif (-not $Active.ContainsKey($row.Account)) { $state = 'failed: installation_not_found'; Write-RosterFailedReceipt $stage $row 'installation_not_found' }
                else {
                    $scan = $null
                    try {
                        $scan = & $exporter -DataDirectory $Active[$row.Account].DataPath -StageDirectory $stage -MachineId $row.Machine -Terminal $row.Terminal -Account $row.Account -Server $row.Server -PrivateDemoStaging
                        $state = if ($scan.changed) { 'changed' } else { 'unchanged' }
                    } catch {
                        $err = $_.Exception.Message
                        $receipt = Join-Path $stage "$bucket.receipt.json"
                        # the exporter writes its own failed receipt once it is past the argument checks; if this cycle did not refresh it, write one here
                        if (-not (Test-Path -LiteralPath $receipt) -or (Get-Item -LiteralPath $receipt).LastWriteTimeUtc -lt $started) { Write-RosterFailedReceipt $stage $row (Get-RosterHookReason $err) }
                        $state = 'failed'
                    }
                }
            } catch { $state = 'failed: stage_unavailable'; $err = $_.Exception.Message }
            $pub = [pscustomobject]@{ Uploaded = 0; Pending = 0; Healed = 0; Error = '' }
            if ($logical) {
                $dest = Join-Path (Join-Path $ProjectRoot $logical) 'Roster'
                try { $pub = Publish-RosterOutbox $stage $dest $ProjectRoot $MaxUploads } catch { $pub.Error = 'publish_failed' }
                $rc = Join-Path $stage "$bucket.receipt.json"
                if ($pub.Error -ne 'destination_unavailable' -and $pub.Error -ne 'destination_outside_project' -and (Test-Path -LiteralPath $rc)) {
                    try { Write-RosterText (Join-Path $dest 'roster_receipt.json') ([IO.File]::ReadAllText($rc)) } catch { if (-not $pub.Error) { $pub.Error = 'receipt_copy_failed' } }
                }
            }
            $reason = ''
            try { $rcf = Join-Path $stage "$bucket.receipt.json"; if (Test-Path -LiteralPath $rcf) { $m = [regex]::Match([IO.File]::ReadAllText($rcf), '"reason":"([^"]*)"'); if ($m.Success) { $reason = $m.Groups[1].Value } } } catch { }
            $lines += "$logical account=$($row.Account) scan=$state$(if ($reason) { " reason=$reason" }) uploaded=$($pub.Uploaded) pending=$($pub.Pending)$(if ($pub.Error) { " publish=$($pub.Error)" })"
            $summary.Add("$(if ($logical) { $logical } else { $row.Account }) $state")
        }
        $lines += ''; $lines += "Finished UTC: $([datetime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ssZ',[Globalization.CultureInfo]::InvariantCulture))"
        Write-RosterText (Join-Path $ProjectRoot "_roster_status_$Profile.txt") ($lines -join "`r`n")
        return 'roster hook: ' + $summary.Count + ' installation(s): ' + ($summary -join '; ')
    } catch { return 'roster hook error (the sync was not affected): ' + $_.Exception.Message }
}
