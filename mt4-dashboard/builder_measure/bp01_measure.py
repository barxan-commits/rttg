#!/usr/bin/env python3
"""Builder measurement variant (private staging only), made from the deployed Build-DashboardData.ps1 (builder 2026-10-21) by exact-match edits.
What changes: it RECORDS what the scan and every file cost (builder_folders.csv, builder_files.csv, builder_totals.csv, run log) in a local folder outside Google Drive, and it offers two
switches that only change HOW inputs are read (-ReadBufferKB, -StageInputs). What is built, which files are produced and the manifest are the same as the deployed builder's.
It refuses to write into the published _DASHBOARD folder unless -AllowPublishedOutDir is given; it keeps its own cache folder, writes no daily snapshot zip and does not touch
the production run log (last_build_<PC>.txt), BUILD_PC.txt or the scheduled-run idle rule. No folder is excluded: the scan is the deployed scan, with timings."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from pe import Patch

P = Patch(sys.argv[1])

# ------------------------------------------------------------------ parameters
P.rep('''  # read every file again instead of reusing what an earlier run remembers (kept in %LOCALAPPDATA%\\MT4DashCache)
  [switch]$NoCache
)''', '''  # read every file again instead of reusing what an earlier run remembers (kept in %LOCALAPPDATA%\\MT4DashCache_measure in this variant)
  [switch]$NoCache,
  # ---- measurement variant (private staging): nothing below changes WHAT is built, only how inputs are read and what is recorded ----
  # where the measurement files and this variant's run log go (default: a new local temp folder, never Google Drive)
  [string]$MeasureDir = '',
  # input read buffer in KB: 4 = what the deployed builder uses; try 1024 on a slow Google Drive mount (sequential read)
  [ValidateRange(4, 8192)]
  [int]$ReadBufferKB = 4,
  # copy each file that has to be read (a cache miss) to a local temp file first, then read the copy; the copy time is recorded
  [switch]$StageInputs,
  # allow -OutDir to be the published <ProjectRoot>\\_DASHBOARD folder (and write the daily snapshot zip): without it this variant refuses
  [switch]$AllowPublishedOutDir
)''', name='params')
P.rep("$BuilderVersion = '2026-10-21'\n", "$BuilderVersion = '2026-10-21'\n$MeasureVersion = '2026-12-13-measure'\n$Force = $true   # a measurement run is manual: BUILD_PC.txt and the idle rule of scheduled runs do not apply\n", name='version')
P.rep("""$here = $PSScriptRoot
$runLog = if ($here) { Join-Path $here ('last_build_' + $pc + '.txt') } else { '' }
$started = Get-Date
""", """$here = $PSScriptRoot
$started = Get-Date
if ([string]::IsNullOrWhiteSpace($MeasureDir)) { $MeasureDir = Join-Path ([System.IO.Path]::GetTempPath()) ('mt4dash_measure_' + $started.ToString('yyyyMMdd_HHmmss')) }
New-Item -ItemType Directory -Force -Path $MeasureDir | Out-Null
$MeasureDir = (Resolve-Path -LiteralPath $MeasureDir).Path
$runLog = Join-Path $MeasureDir ('last_build_measure_' + $pc + '.txt')
""", name='run log in the measure folder')
P.rep("""  ('Builder:  ' + $BuilderVersion)) + @($More)""", """  ('Builder:  ' + $BuilderVersion + ' (measurement variant ' + $MeasureVersion + ', ReadBufferKB ' + $ReadBufferKB + ', StageInputs ' + [bool]$StageInputs + ')')) + @($More)""", name='run log builder line')
# the Watchdog start / beat heads repeat the builder line: keep them as they are (they are only the progress lines of the run log)

# ------------------------------------------------------------------ output folder guard, no snapshot zip
P.rep("""if ([string]::IsNullOrWhiteSpace($OutDir)) { $OutDir = Join-Path $ProjectRoot '_DASHBOARD' }
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$OutDir = (Resolve-Path -LiteralPath $OutDir).Path
""", """if ([string]::IsNullOrWhiteSpace($OutDir)) { $OutDir = Join-Path $MeasureDir 'out' }
$publishedDir = Join-Path $ProjectRoot '_DASHBOARD'
$wantsPublished = ((Test-Path -LiteralPath $OutDir) -and ((Resolve-Path -LiteralPath $OutDir).Path.TrimEnd('\\', '/') -ieq $publishedDir.TrimEnd('\\', '/'))) -or ($OutDir.TrimEnd('\\', '/') -ieq $publishedDir.TrimEnd('\\', '/'))
if ($wantsPublished -and -not $AllowPublishedOutDir) { throw 'Measurement variant: -OutDir is the published _DASHBOARD folder. Use another (local) folder, or pass -AllowPublishedOutDir if that is really intended.' }
if (-not $AllowPublishedOutDir) { $BackupDays = 0 }   # no daily snapshot zip from a measurement run
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$OutDir = (Resolve-Path -LiteralPath $OutDir).Path
""", name='outdir guard')
P.rep("'MT4DashCache' })", "'MT4DashCache_measure' })", name='own cache folder')
P.rep("[Mt4DashV2.Builder]::MaxLogBytes = [long]$MaxLogMB * 1MB\n", "[Mt4DashV2.Builder]::MaxLogBytes = [long]$MaxLogMB * 1MB\n[Mt4DashV2.Builder]::BufferKB = $ReadBufferKB\n[Mt4DashV2.Builder]::Stage = [bool]$StageInputs\n[Mt4DashV2.Builder]::StageDir = (Join-Path $MeasureDir 'stage')\n", name='set switches')

# ------------------------------------------------------------------ scan with timings per folder (same matching, same exclusions)
P.between("while ($dirs.Count -gt 0) {\n  $d = $dirs.Pop()", "# stable order: older collector tags first (newest version wins anyway)", r'''$folderStats = New-Object System.Collections.Generic.List[object]
while ($dirs.Count -gt 0) {
  $d = $dirs.Pop()
  [Mt4DashV2.Watchdog]::Begin(('listing folder ' + $d))
  $fsw = [System.Diagnostics.Stopwatch]::StartNew()
  $fs = [pscustomobject]@{ Seconds = 0.0; Files = 0; Dirs = 0; Trades = 0; Open = 0; Snaps = 0; Status = 0; Sync = 0; Map = 0; Html = 0; Logs = 0; Error = ''; Path = $d }
  try {
    foreach ($f in [System.IO.Directory]::EnumerateFiles($d)) {
      $fs.Files++
      $n = [System.IO.Path]::GetFileName($f)
      if ($n -match $excludeRx) { continue }
      if ($n -like '*_DetailedStatementLive.csv') { $found['trades'].Add($f); $fs.Trades++ }
      elseif ($n -like '*_open_now.csv') { $found['open'].Add($f); $fs.Open++ }
      elseif ($n -like '*_account_snapshots.csv') { $found['snaps'].Add($f); $fs.Snaps++ }
      elseif ($n -like '*collector_status.txt') { $found['status'].Add($f); $fs.Status++ }
      elseif ($n -like '_sync_status*.txt') { $found['sync'].Add($f); $fs.Sync++ }
      elseif ($n -like '_terminal_identity_map*.txt') { $found['map'].Add($f); $fs.Map++ }
      elseif ($n -match '\.html?$') { if ($d -match '_HISTORY_IMPORT') { $found['trades'].Add($f); $fs.Html++ } }
      elseif ($n -like '*.log') { $found['logs'].Add($f); $fs.Logs++ }
    }
    foreach ($s in [System.IO.Directory]::EnumerateDirectories($d)) { $fs.Dirs++; if ([System.IO.Path]::GetFileName($s) -notmatch $excludeRx) { $dirs.Push($s) } }
  } catch { $fs.Error = $_.Exception.Message; [Mt4DashV2.Builder]::Log.Add('SKIP ' + $d + ' : ' + $_.Exception.Message) }
  $fs.Seconds = [math]::Round($fsw.Elapsed.TotalSeconds, 2); $folderStats.Add($fs)
}
''', name='scan with per-folder timings')
P.rep("Add-Timing 'scan'\n", """Add-Timing 'scan'
# what every folder cost and what it held (no folder is excluded by this variant: decide on exclusions only from several of these inventories, see the checklist)
try { $folderStats | Sort-Object Seconds -Descending | Export-Csv -LiteralPath (Join-Path $MeasureDir 'builder_folders.csv') -NoTypeInformation -Encoding UTF8 } catch { }
""", name='write folder inventory')

# ------------------------------------------------------------------ C#: buffer, staging, per-file records, totals
P.rep("""    static StreamReader OpenText(string path) {
      FileStream fs = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
      return new StreamReader(fs, Detect(fs), true);
    }""", """    // measurement variant: how the inputs are read (4 KB = the deployed builder) and optional local staging; none of it changes what is parsed
    public static int BufferKB = 4; public static bool Stage = false; public static string StageDir = "";
    public static double CopyMs = 0; public static long CopyBytes = 0;
    public static List<string> FileStats = new List<string>();      // one line per input file: kind, path, size, cache hit, ms, rows
    public static List<string> TotalsByAccount = new List<string>(); // unique closed trades and net per account of this run
    static string Q(string s) { return "\\"" + (s ?? "").Replace("\\"", "\\"\\"") + "\\""; }
    static void Stat(string kind, string f, bool cached, DateTime t0, int rows) {
      long size = 0; string mt = ""; try { FileInfo fi = new FileInfo(f); size = fi.Length; mt = fi.LastWriteTimeUtc.ToString("yyyy-MM-dd HH:mm:ss"); } catch (Exception) { }
      FileStats.Add(Q(kind) + "," + Q(f) + "," + size + "," + Q(mt) + "," + (cached ? "yes" : "no") + "," + ((int)(DateTime.UtcNow - t0).TotalMilliseconds) + "," + rows);
    }
    static StreamReader OpenText(string path) {
      FileStream fs = BufferKB <= 4 ? new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete)
                                    : new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete, BufferKB * 1024, FileOptions.SequentialScan);
      return new StreamReader(fs, Detect(fs), true);
    }""", name='buffer and stat helpers')
P.rep("""    public static Csv Read(string path) {
      Csv csv = new Csv();""", """    public static Csv Read(string path) {
      string tmp = null, src = path;
      if (Stage && !string.IsNullOrEmpty(StageDir)) {   // copy first (a file that cannot be copied is read in place, as the deployed builder does)
        try { Directory.CreateDirectory(StageDir); tmp = Path.Combine(StageDir, Guid.NewGuid().ToString("N") + ".csv"); DateTime t0 = DateTime.UtcNow; File.Copy(path, tmp, true); CopyMs += (DateTime.UtcNow - t0).TotalMilliseconds; CopyBytes += new FileInfo(tmp).Length; src = tmp; }
        catch (Exception) { if (tmp != null) { try { File.Delete(tmp); } catch (Exception) { } } tmp = null; src = path; }
      }
      try { return ReadFrom(src); } finally { if (tmp != null) { try { File.Delete(tmp); } catch (Exception) { } } }
    }
    static Csv ReadFrom(string path) {
      Csv csv = new Csv();""", name='staged read wrapper')
P.rep('        Watchdog.Begin("reading statement " + f);\n', '        Watchdog.Begin("reading statement " + f); DateTime fT0 = DateTime.UtcNow;\n', name='trades timer')
P.rep('''        Log.Add("trades " + Path.GetFileName(f) + " rows=" + rowCount + " used=" + recs.Count + (cached ? " (reused)" : ""));''',
      '''        Log.Add("trades " + Path.GetFileName(f) + " rows=" + rowCount + " used=" + recs.Count + (cached ? " (reused)" : "")); Stat("trades", f, cached, fT0, rowCount);''', name='trades stat')
P.rep('''      total = map.Count;
      ClosedAt.Clear();''', '''      total = map.Count;
      { Dictionary<string, long> nAcc = new Dictionary<string, long>(); Dictionary<string, decimal> netAcc = new Dictionary<string, decimal>();   // unique tickets and net per account of this run (to compare two runs)
        foreach (Rec r in map.Values) { string a = r.Out[0]; decimal nv; if (!decimal.TryParse(r.Out[22], NumberStyles.Float, CultureInfo.InvariantCulture, out nv)) nv = 0; long c0; nAcc.TryGetValue(a, out c0); nAcc[a] = c0 + 1; decimal s0; netAcc.TryGetValue(a, out s0); netAcc[a] = s0 + nv; }
        TotalsByAccount.Clear(); foreach (KeyValuePair<string, long> kv in nAcc) TotalsByAccount.Add(Q(kv.Key) + "," + kv.Value + "," + netAcc[kv.Key].ToString(CultureInfo.InvariantCulture)); }
      ClosedAt.Clear();''', name='totals by account')
P.rep('''        Watchdog.Begin("reading open file " + f);
        Csv c;
        try { c = Read(f); } catch (Exception e) { Log.Add("SKIP " + f + " : " + e.Message); continue; }''', '''        Watchdog.Begin("reading open file " + f); DateTime fT0 = DateTime.UtcNow;
        Csv c;
        try { c = Read(f); } catch (Exception e) { Log.Add("SKIP " + f + " : " + e.Message); continue; }
        Stat("open", f, false, fT0, c.Rows.Count);''', name='open stat')
P.rep('''        Watchdog.Begin("reading snapshot file " + f);
        Dictionary<string, SortedDictionary<string, Slot>> part = null;''', '''        Watchdog.Begin("reading snapshot file " + f); DateTime fT0 = DateTime.UtcNow;
        Dictionary<string, SortedDictionary<string, Slot>> part = null;''', name='snapshot timer')
P.rep('''        Log.Add("snapshots " + Path.GetFileName(f) + " rows=" + rowCount + (cached ? " (reused)" : ""));''', '''        Log.Add("snapshots " + Path.GetFileName(f) + " rows=" + rowCount + (cached ? " (reused)" : "")); Stat("snapshots", f, cached, fT0, rowCount);''', name='snapshot stat')

# ------------------------------------------------------------------ write the records at the end
P.rep("""Add-Timing 'write'
Write-RunLog ('OK - ' + $result)""", """Add-Timing 'write'
try {
  [System.IO.File]::WriteAllText((Join-Path $MeasureDir 'builder_files.csv'), ('kind,path,size_bytes,modified_utc,cache_hit,ms,rows' + "`r`n" + (([Mt4DashV2.Builder]::FileStats) -join "`r`n") + "`r`n"), (New-Object System.Text.UTF8Encoding($false)))
  [System.IO.File]::WriteAllText((Join-Path $MeasureDir 'builder_totals.csv'), ('account,unique_tickets,net' + "`r`n" + (([Mt4DashV2.Builder]::TotalsByAccount | Sort-Object) -join "`r`n") + "`r`n"), (New-Object System.Text.UTF8Encoding($false)))
} catch { $skipped += ('Measurement files could not be written: ' + $_.Exception.Message) }
$measureLines = @('Measure:  ' + $MeasureDir, ('Staging:  {0:n1}s copying {1:n1} MB (StageInputs {2})' -f ([Mt4DashV2.Builder]::CopyMs / 1000), ([Mt4DashV2.Builder]::CopyBytes / 1MB), [bool]$StageInputs), ('Folders:  {0} listed, slowest {1}' -f $folderStats.Count, (@($folderStats | Sort-Object Seconds -Descending | Select-Object -First 1 | ForEach-Object { ('{0:n1}s {1}' -f $_.Seconds, $_.Path) }) -join '')))
Write-RunLog ('OK - ' + $result)""", name='write records')
P.rep("@('Timing:   ' + ($timing -join ', ')) + @('Cache:    '", "@($measureLines) + @('Timing:   ' + ($timing -join ', ')) + @('Cache:    '", name='run log lines')
P.save()
