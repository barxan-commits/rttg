<#
.SYNOPSIS
  Builds compact, gzip-compressed copies of MT4Collector_Quant data and MT4
  logs for the online MT4 Dashboard.

.DESCRIPTION
  Reads (never modifies) everything under ProjectRoot and writes only into
  OutDir (default <ProjectRoot>\_DASHBOARD):

    trades_<account>_<yyyy-MM>[_pN].csv.gz   closed trades, deduplicated by
                                             account + ticket (newest collector
                                             version wins)
    open_now.csv.gz                          open positions, newest file per account
    equity_<account>.csv.gz                  balance/equity per N minutes, with the
                                             lowest/highest equity inside each slot
    health_events.csv.gz                     EA errors, warnings and activity from
                                             the Experts and Journal logs
    status_all.txt                           all collector status files
    sync_all.txt                             AutoSync status and identity-map files
    mt4dash_manifest.json                    build time and file list

  Files are rewritten only when their content changed, so Google Drive only
  syncs what is new. Each file stays far below the size the Google Drive
  connector can pass to the dashboard page.

  Run it on ONE machine only (the VPS is best: it is always on), e.g. every
  10 minutes with Task Scheduler. Works with Windows PowerShell 5.1 and 7.

  Automatic build: put this script in MT4_Terminals\_DASHBOARD_BUILD on Google
  Drive and run INSTALL_AUTO_UPDATE.bat from there once on the build PC. It
  writes BUILD_PC.txt (other PCs then skip the build), and every run writes
  last_build_<PC>.txt next to this script.

  More folders (e.g. another EA's terminals): -ExtraFolders, or one per line in
  EXTRA_FOLDERS.txt next to this script. A folder can be one terminal (it has
  Reports, Experts or Journal inside) or a folder of terminals.

  History import: save a terminal's Account History report (right-click, Save as
  Detailed Report, .htm) into MT4_Terminals\_HISTORY_IMPORT. Its closed trades are
  added; a trade the collector also recorded keeps the collector's row. This fills
  the time before the collector was attached.

  Snapshots: once a day the finished _DASHBOARD folder is zipped to
  <ProjectRoot>\_DASHBOARD_BACKUP\snapshot_yyyy-MM-dd.zip (last -BackupDays kept).
#>
[CmdletBinding()]
param(
  # default: the parent folder when this script is in MT4_Terminals\_DASHBOARD_BUILD,
  # otherwise I:\My Drive\MT4_Terminals
  [string]$ProjectRoot = '',
  [string]$OutDir = '',
  [ValidateRange(1, 240)]
  [int]$EquityMinutes = 15,
  [ValidateRange(1000, 100000)]
  [int]$MaxRowsPerFile = 10000,
  [ValidateRange(1, 30)]
  [int]$LogDays = 3,
  [string[]]$Exclude = @('ARCHIVE', '_DASHBOARD', '_MASTER', 'mastergpt'),
  # more data folders; a relative path is taken inside the folder that holds ProjectRoot (My Drive)
  [string[]]$ExtraFolders = @(),
  # keep this many daily snapshots of _DASHBOARD in <ProjectRoot>\_DASHBOARD_BACKUP (0 = no snapshots)
  [ValidateRange(0, 365)]
  [int]$BackupDays = 30,
  # a log bigger than this is read from its last MB only (a runaway EA can write a log of several GB)
  [ValidateRange(1, 4096)]
  [int]$MaxLogMB = 32,
  # build even when BUILD_PC.txt names another PC
  [switch]$Force,
  # AutoRoster (private staging): also write the saved-roster sidecar (mt4dash_roster_index.json + roster_<sha256>.json). Off by default: the output is then unchanged.
  [switch]$RosterSidecar,
  # read every file again instead of reusing what an earlier run remembers (kept in %LOCALAPPDATA%\MT4DashCache)
  [switch]$NoCache
)

$ErrorActionPreference = 'Stop'
$BuilderVersion = '2026-10-21'
$pc = if ($env:COMPUTERNAME) { $env:COMPUTERNAME } else { [Environment]::MachineName }
$here = $PSScriptRoot
$runLog = if ($here) { Join-Path $here ('last_build_' + $pc + '.txt') } else { '' }
$started = Get-Date
$sw = [System.Diagnostics.Stopwatch]::StartNew()
$timing = New-Object System.Collections.Generic.List[string]
function Add-Timing([string]$Step) { $timing.Add(('{0} {1:n0}s' -f $Step, $sw.Elapsed.TotalSeconds)); try { [Mt4DashV2.Watchdog]::StepDone($Step, $sw.Elapsed.TotalSeconds) } catch { }; $sw.Reset(); $sw.Start() }

# every run leaves a short note next to the script, so a failing scheduled run is visible on Drive
function Write-RunLog([string]$Result, [string[]]$More) {
  if (-not $runLog) { return }
  $lines = @(
    ('MT4 Dashboard build on ' + $pc),
    ('Started:  ' + $started.ToString('yyyy-MM-dd HH:mm:ss')),
    ('Finished: ' + (Get-Date).ToString('yyyy-MM-dd HH:mm:ss')),
    ('Result:   ' + $Result),
    ('Project:  ' + $ProjectRoot),
    ('Builder:  ' + $BuilderVersion)) + @($More)
  try { [Mt4DashV2.Watchdog]::StopBeat(); $lines += @(([Mt4DashV2.Watchdog]::Extra()) -split "`r?`n" | Where-Object { $_ }) } catch { }
  try { [System.IO.File]::WriteAllText($runLog, ($lines -join "`r`n") + "`r`n", (New-Object System.Text.UTF8Encoding($false))) } catch { }
}
trap {
  Write-RunLog ('FAILED - ' + $_.Exception.Message) @($_.InvocationInfo.PositionMessage)
  break
}

# only one PC builds: the one named in BUILD_PC.txt (written by INSTALL_AUTO_UPDATE.bat)
$buildPcFile = if ($here) { Join-Path $here 'BUILD_PC.txt' } else { '' }
if (-not $Force -and $buildPcFile -and (Test-Path -LiteralPath $buildPcFile)) {
  $buildPc = @(Get-Content -LiteralPath $buildPcFile | ForEach-Object { $_.Trim() } | Where-Object { $_ }) | Select-Object -First 1
  if ($buildPc -and $buildPc -ine $pc) {
    Write-Host ('Skipped: the dashboard data is built on {0} (BUILD_PC.txt), not on {1}. Run INSTALL_AUTO_UPDATE.bat here to move the build to this PC.' -f $buildPc, $pc)
    exit 0
  }
}
# scheduled runs (AUTO_BUILD.vbs passes -NonInteractive) leave the PC idle at least twice as long as
# the last build took, so a slow build never keeps the VPS busy more than about a third of the time
$scheduled = @([Environment]::GetCommandLineArgs() | Where-Object { $_ -ieq '-NonInteractive' }).Count -gt 0
if ($scheduled -and -not $Force -and $runLog -and (Test-Path -LiteralPath $runLog)) {
  $prev = @{}
  foreach ($l in @(Get-Content -LiteralPath $runLog -TotalCount 8)) { if ($l -match '^(Started|Finished|Result):\s+(.*)$') { $prev[$Matches[1]] = $Matches[2].Trim() } }
  $inv = [Globalization.CultureInfo]::InvariantCulture
  $s0 = [datetime]::MinValue; $f0 = [datetime]::MinValue
  if ([string]$prev['Result'] -like 'OK*' -and
      [datetime]::TryParseExact([string]$prev['Started'], 'yyyy-MM-dd HH:mm:ss', $inv, [Globalization.DateTimeStyles]::None, [ref]$s0) -and
      [datetime]::TryParseExact([string]$prev['Finished'], 'yyyy-MM-dd HH:mm:ss', $inv, [Globalization.DateTimeStyles]::None, [ref]$f0)) {
    $took = ($f0 - $s0).TotalSeconds; $idle = ($started - $f0).TotalSeconds
    if ($took -gt 0 -and $idle -ge 0 -and $idle -lt 2 * $took) {
      Write-Host ('Skipped: the last build took {0:n0}s and ended {1:n0}s ago.' -f $took, $idle)
      exit 0
    }
  }
}
# one build at a time on this PC (the scheduled task and a manual run could overlap)
$mutex = $null
try { $mutex = New-Object System.Threading.Mutex($false, 'Global\MT4DashboardBuild') } catch { $mutex = New-Object System.Threading.Mutex($false, 'MT4DashboardBuild') }
$owned = $false
try { $owned = $mutex.WaitOne(0) } catch [System.Threading.AbandonedMutexException] { $owned = $true }
if (-not $owned) { Write-Host 'Another dashboard build is running on this PC; this run was skipped.'; exit 0 }
# keep the MT4 terminals responsive
try { [System.Diagnostics.Process]::GetCurrentProcess().PriorityClass = [System.Diagnostics.ProcessPriorityClass]::BelowNormal } catch { }

if ([string]::IsNullOrWhiteSpace($ProjectRoot)) {
  $ProjectRoot = if ($here -and (Split-Path -Leaf $here) -ieq '_DASHBOARD_BUILD') { Split-Path -Parent $here } else { 'I:\My Drive\MT4_Terminals' }
}
if (-not (Test-Path -LiteralPath $ProjectRoot)) { throw "ProjectRoot does not exist: $ProjectRoot" }
$ProjectRoot = (Resolve-Path -LiteralPath $ProjectRoot).Path
if ([string]::IsNullOrWhiteSpace($OutDir)) { $OutDir = Join-Path $ProjectRoot '_DASHBOARD' }
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$OutDir = (Resolve-Path -LiteralPath $OutDir).Path

# folders to scan: the project, plus -ExtraFolders and EXTRA_FOLDERS.txt (one per line, # starts a comment).
# Base is where the relative path starts, so its first part names the terminal (used for logs and sync files).
$roots = New-Object System.Collections.Generic.List[object]
$roots.Add([pscustomobject]@{ Path = $ProjectRoot.TrimEnd('\', '/'); Base = $ProjectRoot.TrimEnd('\', '/') })
$extraList = @($ExtraFolders)
$extraFile = if ($here) { Join-Path $here 'EXTRA_FOLDERS.txt' } else { '' }
if ($extraFile -and (Test-Path -LiteralPath $extraFile)) {
  $extraList += @(Get-Content -LiteralPath $extraFile | ForEach-Object { $_.Trim().Trim('"').Trim() } | Where-Object { $_ -and -not $_.StartsWith('#') })
}
$extraNotes = New-Object System.Collections.Generic.List[string]
foreach ($x in $extraList) {
  $p = if ([System.IO.Path]::IsPathRooted($x)) { $x } else { Join-Path (Split-Path -Parent $ProjectRoot) $x }
  if (-not (Test-Path -LiteralPath $p -PathType Container)) { $extraNotes.Add('SKIP extra folder not found: ' + $x); continue }
  $p = (Resolve-Path -LiteralPath $p).Path.TrimEnd('\', '/')
  if (@($roots | Where-Object { ($p + '\').StartsWith($_.Path + '\', [StringComparison]::OrdinalIgnoreCase) -or ($p + '/').StartsWith($_.Path + '/', [StringComparison]::OrdinalIgnoreCase) }).Count) { continue }
  # one terminal (Reports, Experts, Journal, MQL4 or logs inside): name it after the folder; else a folder of terminals
  $isTerminal = @(Get-ChildItem -LiteralPath $p -Directory -ErrorAction SilentlyContinue | Where-Object { $_.Name -match '^(Reports|Experts|Journal|MQL4|logs)$' }).Count -gt 0
  $roots.Add([pscustomobject]@{ Path = $p; Base = $(if ($isTerminal) { Split-Path -Parent $p } else { $p }) })
}

if (-not ('Mt4DashV2.Builder' -as [type])) {
Add-Type -Language CSharp -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Text;
using System.Text.RegularExpressions;

namespace Mt4DashV2 {
  // ends a run that hangs (e.g. a file Google Drive cannot fetch), so the next scheduled run can start
  public static class Watchdog {
    static System.Threading.Timer timer, beat;
    static readonly object sync = new object();
    // what the build is doing right now; written to the run log when the watchdog ends a hung run
    public static volatile string Where = "starting";
    static DateTime whereSince = DateTime.UtcNow;
    static List<string> steps = new List<string>(), slow = new List<string>();
    static string beatPath, beatHead;
    public static void Start(int minutes, string logPath, string logText) {
      timer = new System.Threading.Timer(delegate(object o) {
        try { if (!string.IsNullOrEmpty(logPath)) File.WriteAllText(logPath, logText + Progress() + "Stuck at: " + Where + "\r\n"); } catch (Exception) { }
        Environment.Exit(3);
      }, null, (long)minutes * 60000L, System.Threading.Timeout.Infinite);
    }
    // a new piece of work starts; the one before it is remembered when it took 5 seconds or more
    public static void Begin(string what) {
      lock (sync) {
        double sec = (DateTime.UtcNow - whereSince).TotalSeconds;
        if (sec >= 5 && Where != "starting") slow.Add(Where + "  " + sec.ToString("n0") + "s");
        Where = what; whereSince = DateTime.UtcNow;
      }
    }
    public static void StepDone(string name, double sec) { lock (sync) { steps.Add(name + "  " + sec.ToString("n0") + "s"); } }
    // the step list, the slow items and what is happening now, as lines of the run log
    public static string Progress() {
      lock (sync) {
        StringBuilder sb = new StringBuilder();
        foreach (string x in steps) sb.Append("Step:     ").Append(x).Append("\r\n");
        foreach (string x in slow) sb.Append("Slow:     ").Append(x).Append("\r\n");
        sb.Append("Now:      ").Append(Where).Append("  (").Append(((int)(DateTime.UtcNow - whereSince).TotalSeconds).ToString()).Append("s)\r\n");
        return sb.ToString();
      }
    }
    public static string Extra() {
      lock (sync) {
        StringBuilder sb = new StringBuilder();
        foreach (string x in steps) sb.Append("Step:     ").Append(x).Append("\r\n");
        foreach (string x in slow) sb.Append("Slow:     ").Append(x).Append("\r\n");
        return sb.ToString();
      }
    }
    // while the build runs, the run log shows every 20 seconds which step it is in and how long each took
    public static void StartBeat(string logPath, string head) {
      beatPath = logPath; beatHead = head;
      beat = new System.Threading.Timer(delegate(object o) { Beat(); }, null, 5000L, 20000L);
    }
    static void Beat() {
      try { if (!string.IsNullOrEmpty(beatPath)) lock (sync) { File.WriteAllText(beatPath, beatHead + Progress()); } } catch (Exception) { }
    }
    public static void StopBeat() { lock (sync) { if (beat != null) { beat.Dispose(); beat = null; } } }
  }
  public class Csv {
    public string[] Header;
    public Dictionary<string, int> Index;
    public List<string[]> Rows = new List<string[]>();
    public int Get(string name) { int i; return Index.TryGetValue(name, out i) ? i : -1; }
  }

  // Remembers what was read from a file that has not changed (same path, size and write time), so only new or
  // changed files are read again. Lives on the build PC (not in Google Drive); any problem simply means "read the file".
  public static class Cache {
    public static string Dir = "";
    public static string Salt = "";
    public static long Hits, Misses;
    static readonly HashSet<string> used = new HashSet<string>();
    static string PathFor(string kind, string f, string extra) {
      if (string.IsNullOrEmpty(Dir)) return null;
      try {
        FileInfo fi = new FileInfo(f);
        string key = kind + "|" + Salt + "|" + extra + "|" + f.ToLowerInvariant() + "|" + fi.Length + "|" + fi.LastWriteTimeUtc.Ticks;
        using (System.Security.Cryptography.SHA1 sha = System.Security.Cryptography.SHA1.Create())
          return Path.Combine(Dir, kind + "_" + BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(key))).Replace("-", "") + ".bin");
      } catch (Exception) { return null; }
    }
    public static BinaryReader Open(string kind, string f, string extra, out string path) {
      path = PathFor(kind, f, extra);
      if (path == null || !File.Exists(path)) { Misses++; return null; }
      try { BinaryReader r = new BinaryReader(new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read, 65536)); used.Add(path); Hits++; return r; }
      catch (Exception) { Misses++; return null; }
    }
    // write to a temp name and rename, so a half-written cache file is never used
    public static void Save(string path, Action<BinaryWriter> write) {
      if (path == null) return;
      string tmp = path + ".tmp";
      try {
        Directory.CreateDirectory(Dir);
        using (BinaryWriter w = new BinaryWriter(new FileStream(tmp, FileMode.Create, FileAccess.Write, FileShare.None, 65536))) write(w);
        if (File.Exists(path)) File.Delete(path);
        File.Move(tmp, path); used.Add(path);
      } catch (Exception) { try { if (File.Exists(tmp)) File.Delete(tmp); } catch (Exception) { } }
    }
    // cache files of files that changed or no longer exist are not needed any more
    public static void Prune() {
      if (string.IsNullOrEmpty(Dir) || !Directory.Exists(Dir)) return;
      try { foreach (string f in Directory.GetFiles(Dir, "*.bin")) if (!used.Contains(f)) File.Delete(f); } catch (Exception) { }
    }
  }

  public static class Builder {
    // New columns are always appended at the end; code below uses fixed indexes for the first ones.
    public static readonly string[] TradeCols = new string[] {
      "account","ticket","machine_label","terminal_label","campaign","account_currency","server",
      "open_time","close_time","type","lots","symbol","digits","open_price","close_price",
      "magic","comment","base_comment","exit_reason","profit","commission","swap","net_profit",
      "duration_seconds","avg_spread_points","max_spread_points","mfe_points","mae_points",
      "open_spread_cost_estimate_account_ccy","close_spread_cost_estimate_account_ccy",
      "basket_id","basket_leg_seq","collector_version","recorded_at",
      "initial_sl","initial_tp","initial_sl_points","initial_tp_points","point_size",
      "flag_no_initial_tp","flag_wide_initial_sl","first_seen_balance" };
    public static readonly string[] OpenCols = new string[] {
      "account","machine_label","terminal_label","campaign","ticket","type","lots","symbol",
      "open_time","open_price","last_sl","last_tp","magic","comment","base_comment",
      "mfe_points","mae_points","max_spread_points","last_seen",
      "initial_sl_points","profit","swap","commission" };
    public static readonly string[] SnapCols = new string[] {
      "account","machine_label","terminal_label","campaign","server","time","balance","equity",
      "floating_net","margin_level_pct","open_market_orders","total_market_lots" };

    public static List<string> Log = new List<string>();
    // ticket -> close time of every closed trade, filled by BuildTrades and used by BuildHealth
    public static Dictionary<string, DateTime> ClosedAt = new Dictionary<string, DateTime>();
    static readonly string[] TimeFormats = new string[] { "yyyy.MM.dd HH:mm:ss", "yyyy.MM.dd HH:mm", "yyyy-MM-dd HH:mm:ss", "yyyy-MM-dd HH:mm" };
    static bool TryTime(string s, out DateTime t) {
      return DateTime.TryParseExact(s, TimeFormats, CultureInfo.InvariantCulture, DateTimeStyles.None, out t);
    }

    // ---------------- reading ----------------
    static Encoding Detect(Stream s) {
      byte[] b = new byte[4]; int n = s.Read(b, 0, 4); s.Position = 0;
      if (n >= 2 && b[0] == 0xFF && b[1] == 0xFE) return Encoding.Unicode;
      if (n >= 2 && b[0] == 0xFE && b[1] == 0xFF) return Encoding.BigEndianUnicode;
      if (n >= 4 && b[1] == 0 && b[3] == 0 && b[0] != 0) return Encoding.Unicode;  // UTF-16LE without BOM
      return new UTF8Encoding(false);
    }
    static StreamReader OpenText(string path) {
      FileStream fs = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
      return new StreamReader(fs, Detect(fs), true);
    }
    public static long MaxLogBytes = 32L * 1024 * 1024;
    // Like OpenText, but a file bigger than MaxLogBytes is read from its last MaxLogBytes only (first partial line dropped).
    static StreamReader OpenTail(string path, out bool cut) {
      cut = false;
      FileStream fs = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
      Encoding enc = Detect(fs);
      if (fs.Length <= MaxLogBytes) return new StreamReader(fs, enc, true);
      cut = true;
      long pos = fs.Length - MaxLogBytes;
      if (!(enc is UTF8Encoding)) pos &= ~1L;      // UTF-16: stay on a character boundary
      fs.Position = pos;
      StreamReader sr = new StreamReader(fs, enc, false);
      sr.ReadLine();
      return sr;
    }
    static string ReadAllText(string path) { using (StreamReader sr = OpenText(path)) return sr.ReadToEnd(); }

    public static string[] SplitLine(string line) {
      if (line.IndexOf('"') < 0) return line.Split(',');
      List<string> f = new List<string>(); StringBuilder sb = new StringBuilder(); bool q = false;
      for (int i = 0; i < line.Length; i++) {
        char c = line[i];
        if (q) {
          if (c == '"') { if (i + 1 < line.Length && line[i + 1] == '"') { sb.Append('"'); i++; } else q = false; }
          else sb.Append(c);
        } else if (c == '"') q = true;
        else if (c == ',') { f.Add(sb.ToString()); sb.Length = 0; }
        else sb.Append(c);
      }
      f.Add(sb.ToString());
      return f.ToArray();
    }

    // Unquoted comments can contain commas: glue extra fields back into comment (and base_comment).
    static string[] FixRow(string[] r, int n, int ci, int bi) {
      if (r.Length == n) return r;
      if (r.Length < n) { string[] p = new string[n]; for (int i = 0; i < n; i++) p[i] = i < r.Length ? r[i] : ""; return p; }
      int extra = r.Length - n;
      if (ci < 0) { string[] t = new string[n]; Array.Copy(r, t, n); return t; }
      List<string> o = new List<string>();
      for (int i = 0; i < ci; i++) o.Add(r[i]);
      if (bi == ci + 1 && extra % 2 == 0) {
        int h = extra / 2;
        o.Add(string.Join(",", r, ci, h + 1));
        o.Add(string.Join(",", r, ci + h + 1, h + 1));
        for (int i = ci + extra + 2; i < r.Length; i++) o.Add(r[i]);
      } else {
        o.Add(string.Join(",", r, ci, extra + 1));
        for (int i = ci + extra + 1; i < r.Length; i++) o.Add(r[i]);
      }
      return o.ToArray();
    }

    // Lines starting with '#' are collector trailers (#END,rows,...) and are skipped.
    public static Csv Read(string path) {
      Csv csv = new Csv();
      csv.Index = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
      int ci = -1, bi = -1;
      using (StreamReader sr = OpenText(path)) {
        string l;
        while ((l = sr.ReadLine()) != null) {
          if (l.Trim().Length == 0 || l.StartsWith("#")) continue;
          if (csv.Header == null) {
            csv.Header = SplitLine(l);
            for (int i = 0; i < csv.Header.Length; i++) { string h = csv.Header[i].Trim(); if (!csv.Index.ContainsKey(h)) csv.Index[h] = i; }
            ci = csv.Get("comment"); bi = csv.Get("base_comment");
            continue;
          }
          csv.Rows.Add(FixRow(SplitLine(l), csv.Header.Length, ci, bi));
        }
      }
      if (csv.Header == null) csv.Header = new string[0];
      return csv;
    }

    // MT4 "Detailed Report" (.htm) of the Account History: closed trades, comment row under each trade.
    static readonly Regex RxTr = new Regex(@"<tr[^>]*>(.*?)</tr>", RegexOptions.Singleline | RegexOptions.IgnoreCase);
    static readonly Regex RxTd = new Regex(@"<t[dh][^>]*>(.*?)</t[dh]>", RegexOptions.Singleline | RegexOptions.IgnoreCase);
    static readonly Regex RxTags = new Regex(@"<[^>]+>");
    static string Plain(string h) { return RxTags.Replace(h, "").Replace("&nbsp;", " ").Replace("&amp;", "&").Trim(); }
    static string NumTxt(string t) { return t.Replace(" ", "").Replace("\u00a0", ""); }
    public static Csv ReadHtml(string path) {
      string s = ReadAllText(path);
      Csv csv = new Csv(); csv.Index = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
      csv.Header = TradeCols;
      for (int i = 0; i < TradeCols.Length; i++) csv.Index[TradeCols[i]] = i;
      string account = "", currency = "";
      Match am = Regex.Match(s, @"Account:\s*(?:<[^>]+>\s*)*(\d{4,})"); if (am.Success) account = am.Groups[1].Value;
      Match cm = Regex.Match(s, @"Currency:\s*(?:<[^>]+>\s*)*([A-Za-z]{3})"); if (cm.Success) currency = cm.Groups[1].Value.ToUpperInvariant();
      if (account.Length == 0) return csv;
      List<string[]> rows = new List<string[]>();
      foreach (Match m in RxTr.Matches(s)) {
        List<string> c = new List<string>();
        foreach (Match d in RxTd.Matches(m.Groups[1].Value)) c.Add(Plain(d.Groups[1].Value));
        if (c.Count == 3 && c[0].Length == 0 && rows.Count > 0) {   // magic + comment of the trade above
          string[] last = rows[rows.Count - 1];
          last[csv.Index["magic"]] = c[1]; last[csv.Index["comment"]] = c[2]; last[csv.Index["base_comment"]] = c[2];
          continue;
        }
        if (c.Count != 14 || !Regex.IsMatch(c[0], @"^\d{5,}$")) continue;
        string type = c[2].ToUpperInvariant(); if (type != "BUY" && type != "SELL") continue;
        string[] r = new string[TradeCols.Length]; for (int i = 0; i < r.Length; i++) r[i] = "";
        double pr = Num(NumTxt(c[13])), co = Num(NumTxt(c[10])), sw = Num(NumTxt(c[12]));
        int dot = c[5].IndexOf('.'); int digits = dot < 0 ? 0 : c[5].Length - dot - 1;
        r[csv.Index["account"]] = account; r[csv.Index["ticket"]] = c[0]; r[csv.Index["account_currency"]] = currency;
        r[csv.Index["open_time"]] = c[1]; r[csv.Index["close_time"]] = c[8]; r[csv.Index["type"]] = type;
        r[csv.Index["lots"]] = NumTxt(c[3]); r[csv.Index["symbol"]] = c[4].ToUpperInvariant();
        r[csv.Index["digits"]] = digits.ToString(CultureInfo.InvariantCulture);
        r[csv.Index["point_size"]] = Math.Pow(10, -digits).ToString("0.##########", CultureInfo.InvariantCulture);
        r[csv.Index["open_price"]] = NumTxt(c[5]); r[csv.Index["close_price"]] = NumTxt(c[9]);
        r[csv.Index["magic"]] = "0";
        r[csv.Index["profit"]] = F(pr); r[csv.Index["commission"]] = F(co); r[csv.Index["swap"]] = F(sw); r[csv.Index["net_profit"]] = F(pr + co + sw);
        r[csv.Index["collector_version"]] = "0";
        rows.Add(r);
      }
      csv.Rows = rows;
      return csv;
    }

    // ---------------- writing ----------------
    static string Cell(string[] r, int i) { return i < 0 || i >= r.Length ? "" : r[i].Trim(); }
    static double Num(string s) { double d; return double.TryParse(s, NumberStyles.Float, CultureInfo.InvariantCulture, out d) ? d : 0; }
    static bool TryNum(string s, out double d) { return double.TryParse(s, NumberStyles.Float, CultureInfo.InvariantCulture, out d); }
    static string F(double d) { return d.ToString("0.##", CultureInfo.InvariantCulture); }
    static string Esc(string s) {
      if (s.IndexOfAny(new char[] { ',', '"', '\n', '\r' }) < 0) return s;
      return "\"" + s.Replace("\"", "\"\"") + "\"";
    }
    static string Join(string[] cols, IList<string[]> rows) {
      StringBuilder sb = new StringBuilder();
      sb.Append(string.Join(",", cols)).Append('\n');
      foreach (string[] r in rows) {
        for (int i = 0; i < r.Length; i++) { if (i > 0) sb.Append(','); sb.Append(Esc(r[i] ?? "")); }
        sb.Append('\n');
      }
      return sb.ToString();
    }
    static byte[] Gzip(string text) {
      byte[] raw = new UTF8Encoding(false).GetBytes(text);
      using (MemoryStream ms = new MemoryStream()) {
        using (GZipStream gz = new GZipStream(ms, CompressionMode.Compress, true)) gz.Write(raw, 0, raw.Length);
        return ms.ToArray();
      }
    }
    // Writes only when the bytes differ; temp file + move so Drive never syncs a half-written file.
    public static bool WriteIfChanged(string path, byte[] data) {
      if (File.Exists(path)) {
        byte[] old = File.ReadAllBytes(path);
        if (old.Length == data.Length) {
          bool same = true;
          for (int i = 0; i < old.Length; i++) if (old[i] != data[i]) { same = false; break; }
          if (same) return false;
        }
      }
      string tmp = path + ".tmp";
      File.WriteAllBytes(tmp, data);
      if (File.Exists(path)) File.Delete(path);
      File.Move(tmp, path);
      return true;
    }
    static string TagOf(string name) {
      Match m = Regex.Match(name, @"_(Quant[A-Za-z]*\d+)_", RegexOptions.IgnoreCase);
      return m.Success ? m.Groups[1].Value : "untagged";
    }

    // ---------------- closed trades ----------------
    class Rec { public string[] Out; public double Version; public string Recorded; }

    public static List<string> BuildTrades(string[] files, string outDir, int maxRows, out int total) {
      Dictionary<string, Rec> map = new Dictionary<string, Rec>();
      foreach (string f in files) {
        Watchdog.Begin("reading statement " + f);
        List<Rec> recs = new List<Rec>(); int rowCount = 0;
        string cpath; BinaryReader cr = Cache.Open("trades", f, TradeCols.Length.ToString(), out cpath);
        bool cached = false;
        if (cr != null) {
          try {
            using (cr) {
              rowCount = cr.ReadInt32(); int n = cr.ReadInt32();
              for (int k = 0; k < n; k++) {
                Rec rec = new Rec(); rec.Out = new string[TradeCols.Length + 1];
                for (int i = 0; i < rec.Out.Length; i++) rec.Out[i] = cr.ReadString();
                rec.Version = cr.ReadDouble(); rec.Recorded = cr.ReadString(); recs.Add(rec);
              }
            }
            cached = true;
          } catch (Exception) { recs.Clear(); }
        }
        if (!cached) {
          Csv c;
          bool isImport = f.EndsWith(".htm", StringComparison.OrdinalIgnoreCase) || f.EndsWith(".html", StringComparison.OrdinalIgnoreCase);
          try { c = isImport ? ReadHtml(f) : Read(f); } catch (Exception e) { Log.Add("SKIP " + f + " : " + e.Message); continue; }
          int[] ix = new int[TradeCols.Length];
          for (int i = 0; i < TradeCols.Length; i++) ix[i] = c.Get(TradeCols[i]);
          int iType = c.Get("type"), iAcc = c.Get("account"), iTicket = c.Get("ticket"), iClose = c.Get("close_time");
          int iVer = c.Get("collector_version"), iRec = c.Get("recorded_at");
          string tag = isImport ? "import" : TagOf(Path.GetFileName(f));
          rowCount = c.Rows.Count;
          foreach (string[] r in c.Rows) {
            string type = Cell(r, iType).ToUpperInvariant();
            if (type != "BUY" && type != "SELL") continue;
            string acc = Cell(r, iAcc), ticket = Cell(r, iTicket);
            if (acc.Length == 0 || ticket.Length == 0 || Cell(r, iClose).Length < 10) continue;
            string[] o = new string[TradeCols.Length + 1];
            for (int i = 0; i < TradeCols.Length; i++) o[i] = Cell(r, ix[i]);
            o[TradeCols.Length] = tag;
            Rec rec = new Rec(); rec.Out = o; rec.Version = Num(Cell(r, iVer)); rec.Recorded = Cell(r, iRec);
            recs.Add(rec);
          }
          List<Rec> toSave = recs; int rc = rowCount;
          Cache.Save(cpath, delegate(BinaryWriter w) {
            w.Write(rc); w.Write(toSave.Count);
            foreach (Rec rec in toSave) { foreach (string x in rec.Out) w.Write(x ?? ""); w.Write(rec.Version); w.Write(rec.Recorded ?? ""); }
          });
        }
        foreach (Rec rec in recs) {
          string key = rec.Out[0] + "|" + rec.Out[1]; Rec prev;
          if (!map.TryGetValue(key, out prev) || rec.Version > prev.Version ||
              (rec.Version == prev.Version && string.CompareOrdinal(rec.Recorded, prev.Recorded) > 0)) map[key] = rec;
        }
        Log.Add("trades " + Path.GetFileName(f) + " rows=" + rowCount + " used=" + recs.Count + (cached ? " (reused)" : ""));
      }
      // imported history has no machine / terminal / campaign: take them from the account's collector rows
      Dictionary<string, string[]> latest = new Dictionary<string, string[]>();
      foreach (Rec r in map.Values) {
        if (r.Out[TradeCols.Length] == "import") continue;
        string[] prevOut; if (!latest.TryGetValue(r.Out[0], out prevOut) || string.CompareOrdinal(r.Out[8], prevOut[8]) > 0) latest[r.Out[0]] = r.Out;
      }
      foreach (Rec r in map.Values) {
        string[] src; if (r.Out[TradeCols.Length] != "import" || !latest.TryGetValue(r.Out[0], out src)) continue;
        r.Out[2] = src[2]; r.Out[3] = src[3]; r.Out[4] = src[4]; r.Out[6] = src[6];
      }
      total = map.Count;
      ClosedAt.Clear();
      foreach (Rec r in map.Values) { DateTime ct; if (TryTime(r.Out[8], out ct)) ClosedAt[r.Out[1]] = ct; }
      Dictionary<string, List<string[]>> groups = new Dictionary<string, List<string[]>>();
      foreach (Rec r in map.Values) {
        string acc = r.Out[0]; string close = r.Out[8];
        string month = close.Substring(0, 4) + "-" + close.Substring(5, 2);
        string g = acc + "_" + month; List<string[]> l;
        if (!groups.TryGetValue(g, out l)) { l = new List<string[]>(); groups[g] = l; }
        l.Add(r.Out);
      }
      string[] cols = new string[TradeCols.Length + 1];
      Array.Copy(TradeCols, cols, TradeCols.Length); cols[TradeCols.Length] = "file_tag";
      List<string> produced = new List<string>();
      foreach (KeyValuePair<string, List<string[]>> kv in groups) {
        kv.Value.Sort(delegate(string[] a, string[] b) {
          int x = string.CompareOrdinal(a[8], b[8]); return x != 0 ? x : string.CompareOrdinal(a[1], b[1]); });
        int parts = (kv.Value.Count + maxRows - 1) / maxRows;
        for (int p = 0; p < parts; p++) {
          List<string[]> slice = kv.Value.GetRange(p * maxRows, Math.Min(maxRows, kv.Value.Count - p * maxRows));
          string name = "trades_" + kv.Key + (parts > 1 ? "_p" + (p + 1) : "") + ".csv.gz";
          if (WriteIfChanged(Path.Combine(outDir, name), Gzip(Join(cols, slice)))) Log.Add("wrote " + name);
          produced.Add(name);
        }
      }
      return produced;
    }

    // ---------------- open positions ----------------
    // Keep this reader separate. A valid #END can describe a flat account with no data rows.
    sealed class OpenSnapshot {
      internal string Account, FileName;
      internal string Run = "", Tag = "", Machine = "", Terminal = "";   // AutoRoster: what the manifest says about the selected snapshot
      internal DateTime At;
      internal bool HasTrailer;
      internal List<string[]> Rows = new List<string[]>();
    }
    static OpenSnapshot ReadOpenSnapshot(string path) {
      string name = Path.GetFileName(path);
      Match id = Regex.Match(name, @"_([1-9][0-9]*)(?:_QuantV([0-9]+))?_open_now\.csv$", RegexOptions.IgnoreCase);
      if (!id.Success) throw new InvalidDataException("unrecognized account or collector filename");
      string tag = id.Groups[2].Value;
      bool legacy = tag == "" || tag == "2" || tag == "201" || tag == "202" || tag == "203";
      OpenSnapshot snap = new OpenSnapshot();
      snap.Account = id.Groups[1].Value; snap.FileName = name; snap.Tag = tag;
      { Match nm = Regex.Match(name, @"^([^_]+)_(.+)_" + snap.Account + @"(?:_QuantV[0-9]+)?_open_now\.csv$", RegexOptions.IgnoreCase); if (nm.Success) { snap.Machine = nm.Groups[1].Value; snap.Terminal = nm.Groups[2].Value; } }
      Dictionary<string, int> header = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
      Dictionary<string, bool> tickets = new Dictionary<string, bool>();
      using (StreamReader sr = OpenText(path)) {
        string line = sr.ReadLine();
        if (String.IsNullOrEmpty(line)) throw new InvalidDataException("missing open header");
        string[] columns = SplitLine(line);
        for (int i = 0; i < columns.Length; i++) header.Add(columns[i].Trim(), i);
        foreach (string key in new string[] {"account", "ticket", "last_seen", "symbol", "type", "lots", "open_time"})
          if (!header.ContainsKey(key)) throw new InvalidDataException("missing open column " + key);
        int[] ix = new int[OpenCols.Length];
        for (int i = 0; i < ix.Length; i++) if (!header.TryGetValue(OpenCols[i], out ix[i])) ix[i] = -1;
        while ((line = sr.ReadLine()) != null) {
          if (line.Trim().Length == 0) continue;
          if (snap.HasTrailer) throw new InvalidDataException("data after #END");
          string[] r = SplitLine(line);
          if (r[0] == "#END") {
            int count;
            if (r.Length != 7 || r[1] != "rows" || r[3] != "run" || r[5] != "written" ||
                !Int32.TryParse(r[2], NumberStyles.None, CultureInfo.InvariantCulture, out count) ||
                count != snap.Rows.Count || !Regex.IsMatch(r[4], @"^[0-9]+_" + snap.Account + "$") ||
                !DateTime.TryParseExact(r[6], "yyyy.MM.dd HH:mm:ss", CultureInfo.InvariantCulture, DateTimeStyles.None, out snap.At))
              throw new InvalidDataException("invalid #END count, run account or written timestamp");
            snap.HasTrailer = true; snap.Run = r[4];
            continue;
          }
          if (r.Length < columns.Length || (r.Length > columns.Length && ix[13] < 0))
            throw new InvalidDataException("incomplete open row");
          r = FixRow(r, columns.Length, ix[13], ix[14]);
          string[] o = new string[ix.Length];
          for (int i = 0; i < o.Length; i++) o[i] = Cell(r, ix[i]);
          DateTime seen;
          if (o[0] != snap.Account || !Regex.IsMatch(o[4], @"^[1-9][0-9]*$") || tickets.ContainsKey(o[4]) ||
              !TryTime(o[18], out seen)) throw new InvalidDataException("invalid account, duplicate/invalid ticket or last_seen");
          tickets.Add(o[4], true);
          snap.Rows.Add(o);
          if (seen > snap.At) snap.At = seen; // fallback only for collectors predating #END
        }
      }
      if (!snap.HasTrailer && !legacy) throw new InvalidDataException("missing required #END");
      return snap;
    }

    // Validate before the first output is published. Do not silently fall back to obsolete positions.
    // AutoRoster: one record per account for the snapshot the build selected (flat accounts included): account, machine, terminal, file, collector tag, run id, written, rows, trailer 1/0
    public static List<string[]> OpenSelected = new List<string[]>();
    public static List<string[]> SelectOpen(string[] files) {
      OpenSelected.Clear();
      if (files == null || files.Length == 0) throw new InvalidDataException("no open snapshot files discovered");
      SortedDictionary<string, OpenSnapshot> best = new SortedDictionary<string, OpenSnapshot>(StringComparer.Ordinal);
      Dictionary<string, bool> conflict = new Dictionary<string, bool>();
      foreach (string f in files) {
        // The project root also holds archived EA test evidence with identical filenames.
        string parent = Path.GetFileName(Path.GetDirectoryName(f));
        if (!String.IsNullOrEmpty(parent) && !String.Equals(parent, "Reports", StringComparison.OrdinalIgnoreCase) &&
            !String.Equals(parent, "GPT_REPORTS", StringComparison.OrdinalIgnoreCase)) {
          Log.Add("SKIP open evidence outside Reports/GPT_REPORTS " + f);
          continue;
        }
        Watchdog.Begin("reading open file " + f);
        OpenSnapshot s, prior;
        try { s = ReadOpenSnapshot(f); }
        catch (Exception e) { throw new InvalidDataException("invalid open snapshot " + f + ": " + e.Message, e); }
        string a = s.Account;
        if (!best.TryGetValue(a, out prior) || s.At > prior.At || (s.At == prior.At && s.HasTrailer && !prior.HasTrailer)) {
          best[a] = s;
          conflict.Remove(a);
        } else if (s.At == prior.At && s.HasTrailer == prior.HasTrailer &&
                   Join(OpenCols, s.Rows) != Join(OpenCols, prior.Rows)) {
          conflict[a] = true;
        }
      }
      if (best.Count == 0) throw new InvalidDataException("no eligible open snapshot files");
      List<string[]> all = new List<string[]>();
      foreach (OpenSnapshot s in best.Values) {
        if (conflict.ContainsKey(s.Account)) throw new InvalidDataException("conflicting newest open snapshots for account " + s.Account);
        if (!s.HasTrailer && s.Rows.Count == 0) throw new InvalidDataException("no dated open snapshot for account " + s.Account);
        Log.Add("open selected account=" + s.Account + " rows=" + s.Rows.Count + (s.HasTrailer ? " written=" : " legacy_last_seen=") +
                s.At.ToString("yyyy.MM.dd HH:mm:ss", CultureInfo.InvariantCulture) + " file=" + s.FileName);
        all.AddRange(s.Rows);
        OpenSelected.Add(new string[] { s.Account, s.Machine, s.Terminal, s.FileName, s.Tag, s.Run, s.At.ToString("yyyy.MM.dd HH:mm:ss", CultureInfo.InvariantCulture), s.Rows.Count.ToString(CultureInfo.InvariantCulture), s.HasTrailer ? "1" : "0" });
      }
      return all;
    }
    public static List<string> BuildOpen(List<string[]> all, string outDir) {
      if (WriteIfChanged(Path.Combine(outDir, "open_now.csv.gz"), Gzip(Join(OpenCols, all)))) Log.Add("wrote open_now.csv.gz");
      List<string> produced = new List<string>(); produced.Add("open_now.csv.gz");
      return produced;
    }

    // ---------------- equity ----------------
    class Slot { public string[] Last; public double MinEq = double.MaxValue, MaxEq = double.MinValue, MinFloat = double.MaxValue; public string MinEqTime = ""; }

    static void WriteSlots(BinaryWriter w, Dictionary<string, SortedDictionary<string, Slot>> part, int rows) {
      w.Write(rows); w.Write(part.Count);
      foreach (KeyValuePair<string, SortedDictionary<string, Slot>> kv in part) {
        w.Write(kv.Key); w.Write(kv.Value.Count);
        foreach (KeyValuePair<string, Slot> sk in kv.Value) {
          w.Write(sk.Key); Slot s = sk.Value;
          w.Write(s.Last != null); if (s.Last != null) foreach (string x in s.Last) w.Write(x ?? "");
          w.Write(s.MinEq); w.Write(s.MaxEq); w.Write(s.MinFloat); w.Write(s.MinEqTime ?? "");
        }
      }
    }
    static Dictionary<string, SortedDictionary<string, Slot>> ReadSlots(BinaryReader r, out int rows) {
      Dictionary<string, SortedDictionary<string, Slot>> part = new Dictionary<string, SortedDictionary<string, Slot>>();
      rows = r.ReadInt32(); int na = r.ReadInt32();
      for (int a = 0; a < na; a++) {
        string acc = r.ReadString(); int nb = r.ReadInt32();
        SortedDictionary<string, Slot> d = new SortedDictionary<string, Slot>(StringComparer.Ordinal); part[acc] = d;
        for (int b = 0; b < nb; b++) {
          string bucket = r.ReadString(); Slot s = new Slot();
          if (r.ReadBoolean()) { s.Last = new string[SnapCols.Length]; for (int i = 0; i < s.Last.Length; i++) s.Last[i] = r.ReadString(); }
          s.MinEq = r.ReadDouble(); s.MaxEq = r.ReadDouble(); s.MinFloat = r.ReadDouble(); s.MinEqTime = r.ReadString();
          d[bucket] = s;
        }
      }
      return part;
    }

    public static List<string> BuildEquity(string[] files, string outDir, int minutes) {
      Dictionary<string, SortedDictionary<string, Slot>> per = new Dictionary<string, SortedDictionary<string, Slot>>();
      foreach (string f in files) {
        Watchdog.Begin("reading snapshot file " + f);
        Dictionary<string, SortedDictionary<string, Slot>> part = null; int rowCount = 0; bool cached = false;
        string cpath; BinaryReader cr = Cache.Open("equity", f, minutes.ToString() + "|" + SnapCols.Length, out cpath);
        if (cr != null) { try { using (cr) part = ReadSlots(cr, out rowCount); cached = true; } catch (Exception) { part = null; } }
        if (part == null) {
          Csv c;
          try { c = Read(f); } catch (Exception e) { Log.Add("SKIP " + f + " : " + e.Message); continue; }
          part = new Dictionary<string, SortedDictionary<string, Slot>>();
          rowCount = c.Rows.Count;
          int[] ix = new int[SnapCols.Length];
          for (int i = 0; i < SnapCols.Length; i++) ix[i] = c.Get(SnapCols[i]);
          int iEq = ix[7], iFl = ix[8];
          foreach (string[] r in c.Rows) {
            string acc = Cell(r, ix[0]), t = Cell(r, ix[5]);
            if (acc.Length == 0 || t.Length < 16) continue;
            int hh, mm;
            if (!int.TryParse(t.Substring(11, 2), out hh) || !int.TryParse(t.Substring(14, 2), out mm)) continue;
            int slotNo = (hh * 60 + mm) / minutes;
            string bucket = t.Substring(0, 10) + "#" + slotNo.ToString("0000");
            SortedDictionary<string, Slot> d;
            if (!part.TryGetValue(acc, out d)) { d = new SortedDictionary<string, Slot>(StringComparer.Ordinal); part[acc] = d; }
            Slot s;
            if (!d.TryGetValue(bucket, out s)) { s = new Slot(); d[bucket] = s; }
            double eq, fl;
            if (TryNum(Cell(r, iEq), out eq)) {
              if (eq < s.MinEq) { s.MinEq = eq; s.MinEqTime = t; }
              if (eq > s.MaxEq) s.MaxEq = eq;
            }
            if (TryNum(Cell(r, iFl), out fl) && fl < s.MinFloat) s.MinFloat = fl;
            if (s.Last == null || string.CompareOrdinal(s.Last[5], t) < 0) {
              string[] o = new string[SnapCols.Length];
              for (int i = 0; i < SnapCols.Length; i++) o[i] = Cell(r, ix[i]);
              s.Last = o;
            }
          }
          Dictionary<string, SortedDictionary<string, Slot>> toSave = part; int rc = rowCount;
          Cache.Save(cpath, delegate(BinaryWriter w) { WriteSlots(w, toSave, rc); });
        }
        // combine with what the other files said about the same account and time slot (files in order, same rules as one pass)
        foreach (KeyValuePair<string, SortedDictionary<string, Slot>> pk in part) {
          SortedDictionary<string, Slot> d;
          if (!per.TryGetValue(pk.Key, out d)) { per[pk.Key] = pk.Value; continue; }
          foreach (KeyValuePair<string, Slot> sk in pk.Value) {
            Slot dst, src = sk.Value;
            if (!d.TryGetValue(sk.Key, out dst)) { d[sk.Key] = src; continue; }
            if (src.MinEq < dst.MinEq) { dst.MinEq = src.MinEq; dst.MinEqTime = src.MinEqTime; }
            if (src.MaxEq > dst.MaxEq) dst.MaxEq = src.MaxEq;
            if (src.MinFloat < dst.MinFloat) dst.MinFloat = src.MinFloat;
            if (src.Last != null && (dst.Last == null || string.CompareOrdinal(dst.Last[5], src.Last[5]) < 0)) dst.Last = src.Last;
          }
        }
        Log.Add("snapshots " + Path.GetFileName(f) + " rows=" + rowCount + (cached ? " (reused)" : ""));
      }
      string[] cols = new string[SnapCols.Length + 4];
      Array.Copy(SnapCols, cols, SnapCols.Length);
      cols[SnapCols.Length] = "equity_min"; cols[SnapCols.Length + 1] = "equity_min_time";
      cols[SnapCols.Length + 2] = "equity_max"; cols[SnapCols.Length + 3] = "floating_min";
      List<string> produced = new List<string>();
      foreach (KeyValuePair<string, SortedDictionary<string, Slot>> kv in per) {
        List<string[]> rows = new List<string[]>();
        foreach (Slot s in kv.Value.Values) {
          if (s.Last == null) continue;
          string[] o = new string[cols.Length];
          Array.Copy(s.Last, o, SnapCols.Length);
          o[SnapCols.Length] = s.MinEq == double.MaxValue ? "" : F(s.MinEq);
          o[SnapCols.Length + 1] = s.MinEqTime;
          o[SnapCols.Length + 2] = s.MaxEq == double.MinValue ? "" : F(s.MaxEq);
          o[SnapCols.Length + 3] = s.MinFloat == double.MaxValue ? "" : F(s.MinFloat);
          rows.Add(o);
        }
        string name = "equity_" + kv.Key + ".csv.gz";
        if (WriteIfChanged(Path.Combine(outDir, name), Gzip(Join(cols, rows)))) Log.Add("wrote " + name);
        produced.Add(name);
      }
      return produced;
    }

    // ---------------- text bundles ----------------
    public static List<string> BuildBundle(string[] files, string[] labels, string outDir, string name) {
      StringBuilder sb = new StringBuilder();
      for (int i = 0; i < files.Length; i++) {
        Watchdog.Begin("reading " + name + " source " + files[i]);
        try { sb.Append("#FILE: ").Append(labels[i]).Append('\n').Append(ReadAllText(files[i]).Replace("\r", "")).Append('\n'); }
        catch (Exception e) { Log.Add("SKIP " + files[i] + " : " + e.Message); }
      }
      if (WriteIfChanged(Path.Combine(outDir, name), new UTF8Encoding(false).GetBytes(sb.ToString()))) Log.Add("wrote " + name);
      List<string> produced = new List<string>(); produced.Add(name);
      return produced;
    }

    // ---------------- logs: errors, warnings, activity ----------------
    class Agg {
      public string Terminal, Kind, Date, Source, Chart, Category, Severity, First = "", Last = "", Sample = "", Magic = "";
      public long Count; public double Max = double.MinValue, Sum;
    }
    static readonly Regex RxLine = new Regex(@"^\s*(\d+)\s+(\d{2}:\d{2}:\d{2}(?:\.\d+)?)\s+(.*)$");
    static readonly Regex RxChart = new Regex(@"^(.*?)\s+([^\s,]+),(M1|M5|M15|M30|H1|H4|D1|W1|MN1|MN)(:\s?|\s+inputs:\s?)(.*)$");
    static readonly Regex RxMagic = new Regex(@"(?:^|;\s*)(?:MagicNumber|InpMagic|InpMagicNumber|Magic)=(\d+)", RegexOptions.IgnoreCase);
    static readonly Regex RxFade = new Regex(@"(?:^|;\s*)(InpFadeBeforeFilters|InpReverseAfterFilters)=(\w+)", RegexOptions.IgnoreCase);
    static readonly Regex RxErrCode = new Regex(@"\berror\b\W{0,3}(\d{1,5})\b", RegexOptions.IgnoreCase);
    static readonly Regex RxUninit = new Regex(@"^uninit reason (\d+)", RegexOptions.IgnoreCase);
    static readonly Regex RxFailed = new Regex(@"failed \[([^\]]+)\]", RegexOptions.IgnoreCase);
    static readonly Regex RxPing = new Regex(@"ping to current access point (.+?) is ([\d.]+) ms", RegexOptions.IgnoreCase);
    static readonly Regex RxAccount = new Regex(@"^'(\d+)':\s*(.*)$");
    static readonly Regex RxTicket = new Regex(@"ticket #?(\d{5,})", RegexOptions.IgnoreCase);
    static readonly Regex RxOrderClose = new Regex(@"^order #(\d{5,})\b.*\bclosing\b", RegexOptions.IgnoreCase);
    const string LateClose = "Late close attempt (order already closed)";
    // An EA that closes a ticket the broker already closed by SL/TP gets "unknown ticket" (4108) or a close at
    // price 0. True when the trade's close time (broker time) is at most 2 minutes after the log line (PC time).
    static bool ClosedBefore(string ticket, string time) {
      DateTime closed, at;
      return !string.IsNullOrEmpty(ticket) && ClosedAt.TryGetValue(ticket, out closed) && TryTime(time, out at) && closed <= at.AddMinutes(2);
    }
    static string TicketOf(string msg) { Match m = RxTicket.Match(msg); return m.Success ? m.Groups[1].Value : ""; }
    static readonly string[] UninitNames = new string[] { "program", "removed", "recompiled", "symbol or timeframe changed", "chart closed",
      "inputs changed", "account changed", "template applied", "init failed", "terminal closed" };

    static void Add(Dictionary<string, Agg> aggs, string terminal, string kind, string date, string source, string chart,
                    string category, string severity, string time, string sample, double value, string magic) {
      string key = terminal + "|" + kind + "|" + date + "|" + source + "|" + chart + "|" + category;
      Agg a;
      if (!aggs.TryGetValue(key, out a)) {
        a = new Agg(); a.Terminal = terminal; a.Kind = kind; a.Date = date; a.Source = source; a.Chart = chart;
        a.Category = category; a.Severity = severity; a.First = time; aggs[key] = a;
      }
      a.Count++; a.Last = time;
      if (sample != null) a.Sample = sample.Length > 240 ? sample.Substring(0, 240) : sample;
      if (!double.IsNaN(value)) { a.Sum += value; if (value > a.Max) a.Max = value; }
      if (!string.IsNullOrEmpty(magic)) a.Magic = magic;
    }

    static void ClassifyExpert(Dictionary<string, Agg> aggs, Dictionary<string, string> magics, string term, string date,
                               string level, string time, string rest) {
      string source = "", chart = "", msg = rest; bool isInputs = false;
      Match m = RxChart.Match(rest);
      if (m.Success) {
        source = m.Groups[1].Value.Trim(); chart = m.Groups[2].Value + "," + m.Groups[3].Value; msg = m.Groups[5].Value;
        isInputs = m.Groups[4].Value.Contains("inputs");
      }
      bool isExpertTag = source.StartsWith("Expert ");
      if (isExpertTag) source = source.Substring(7).Trim();
      if (source.StartsWith("Custom indicator ")) source = source.Substring(17).Trim();
      string instKey = term + "|" + source + "|" + chart;
      string magic; magics.TryGetValue(instKey, out magic);
      string cat = null, sev = "info";
      if (isInputs) {
        Match mm = RxMagic.Match(msg);
        if (mm.Success) { magic = mm.Groups[1].Value; magics[instKey] = magic; }
        StringBuilder sb = new StringBuilder();
        if (mm.Success) sb.Append("MagicNumber=").Append(mm.Groups[1].Value);
        foreach (Match fm in RxFade.Matches(msg)) { if (sb.Length > 0) sb.Append("; "); sb.Append(fm.Groups[1].Value).Append('=').Append(fm.Groups[2].Value); }
        Add(aggs, term, "experts", date, source, chart, "EA started (inputs)", "info", time, sb.Length > 0 ? sb.ToString() : msg, double.NaN, magic);
        return;
      }
      string low = msg.ToLowerInvariant();
      Match um = RxUninit.Match(msg);
      if (isExpertTag && low.StartsWith("loaded successfully")) cat = "EA loaded";
      else if (isExpertTag && low.StartsWith("removed")) cat = "EA removed";
      else if (um.Success) { int code = int.Parse(um.Groups[1].Value); cat = "EA stopped: " + (code >= 0 && code < UninitNames.Length ? UninitNames[code] : "reason " + code); }
      // the EA's own hard-stop exit: a stop-out, not a terminal fault (shown with "Everything incl. info")
      else if (low.Contains("emergency exit")) { cat = "Emergency exit"; sev = "info"; }
      else if (low.Contains("aep close") && (low.Contains("exhausted") || low.Contains("retry"))) {
        if (ClosedBefore(TicketOf(msg), time)) { cat = LateClose; sev = "info"; }
        else if (low.Contains("exhausted")) { cat = "AEP close exhausted"; sev = "critical"; }
        else { cat = "AEP close retry failed"; sev = "warning"; }
      }
      else if (low.Contains("aep sync") && low.Contains("exhausted")) { cat = "AEP sync exhausted"; sev = "warning"; }
      else if (low.Contains("aep sync retry")) { cat = "AEP sync retry failed"; sev = "warning"; }
      else if (low.Contains("unknown ticket")) {
        if (ClosedBefore(TicketOf(msg), time)) { cat = LateClose; sev = "info"; } else { cat = "Unknown ticket"; sev = "warning"; }
      }
      else if (low.StartsWith("alert:") && low.Contains("take profit hit")) { cat = "Take profit hit"; sev = "info"; }
      else if (low.StartsWith("alert:")) { cat = "Alert"; sev = "warning"; }
      else if (low.Contains("pair_blocked") && low.Contains("not connected")) { cat = "Mirror copier blocked: terminal not connected"; sev = "warning"; }
      else if (low.Contains("pair_blocked")) { cat = "Mirror copier waiting"; sev = "info"; }
      else if (low.Contains("spread too wide")) { cat = "Entry blocked: spread too wide"; sev = "info"; }
      else if (low.Contains("timer gap")) { cat = "Collector timer stall"; sev = "info"; }
      else if (low.StartsWith("open #")) cat = "Order opened";
      else if (low.StartsWith("close #")) cat = "Order closed";
      else if (low.StartsWith("modify #")) cat = "Order modified";
      else if (low.StartsWith("delete #")) cat = "Order deleted";
      else {
        Match em = RxErrCode.Match(msg);
        if (em.Success) { cat = "Error " + em.Groups[1].Value; sev = "error"; }
        else if (low.Contains("cannot open file")) { cat = "Cannot open file"; sev = "error"; }
        else if (low.Contains("trade operations not allowed")) { cat = "Trading not allowed (AutoTrading off or not allowed in EA settings)"; sev = "error"; }
        else if (level == "3") { cat = "Terminal error"; sev = "error"; }
      }
      if (cat != null) Add(aggs, term, "experts", date, source, chart, cat, sev, time, msg, double.NaN, magic);
      Add(aggs, term, "experts", date, source, chart, "_activity", "activity", time, msg, double.NaN, magic);
    }

    static void ClassifyJournal(Dictionary<string, Agg> aggs, Dictionary<string, string> accounts, string term, string date,
                                string level, string time, string rest) {
      string msg = rest; string source = "terminal";
      Match am = RxAccount.Match(rest);
      if (am.Success) { accounts[term] = am.Groups[1].Value; source = am.Groups[1].Value; msg = am.Groups[2].Value; }
      string low = msg.ToLowerInvariant();
      Match pm = RxPing.Match(msg);
      if (pm.Success) { double v = Num(pm.Groups[2].Value); Add(aggs, term, "journal", date, source, "", "Ping (ms)", "info", time, pm.Groups[1].Value + " " + F(v) + " ms", v, ""); return; }
      Match fm = RxFailed.Match(msg);
      if (low.Contains("connect failed") || (low.Contains("connection to") && low.Contains("lost"))) {
        Add(aggs, term, "journal", date, source, "", "Connection failed" + (fm.Success ? ": " + fm.Groups[1].Value : ""), "warning", time, msg, double.NaN, "");
      } else if (fm.Success) {
        Match om = RxOrderClose.Match(msg);
        if (om.Success && ClosedBefore(om.Groups[1].Value, time)) Add(aggs, term, "journal", date, source, "", LateClose, "info", time, msg, double.NaN, "");
        else Add(aggs, term, "journal", date, source, "", "Order failed: " + fm.Groups[1].Value, "error", time, msg, double.NaN, "");
      } else if (low.StartsWith("login on ")) {
        Add(aggs, term, "journal", date, source, "", "Login", "info", time, msg, double.NaN, "");
      } else if (low.Contains("requote")) {
        Add(aggs, term, "journal", date, source, "", "Requote", "warning", time, msg, double.NaN, "");
      } else if (low.Contains("trade context is busy")) {
        Add(aggs, term, "journal", date, source, "", "Trade context busy", "warning", time, msg, double.NaN, "");
      } else if (low.Contains(": loaded successfully") || low.EndsWith(": removed") || low.Contains(": initialized") || low.Contains(": uninit reason")) {
        // EA and indicator load/unload lines carry a high level in the journal but are not errors
      } else if (level == "2" || level == "3") {
        Add(aggs, term, "journal", date, source, "", "Terminal error", "error", time, msg, double.NaN, "");
      }
    }

    public static List<string> BuildHealth(string[] files, string[] terminals, string[] kinds, string outDir) {
      Dictionary<string, Agg> aggs = new Dictionary<string, Agg>();
      Dictionary<string, string> magics = new Dictionary<string, string>();
      Dictionary<string, string> accounts = new Dictionary<string, string>();
      // read oldest first so the latest MagicNumber per EA instance wins
      int[] order = new int[files.Length];
      for (int i = 0; i < order.Length; i++) order[i] = i;
      Array.Sort(order, delegate(int a, int b) { return string.CompareOrdinal(Path.GetFileName(files[a]), Path.GetFileName(files[b])); });
      foreach (int k in order) {
        string f = files[k]; string fn = Path.GetFileNameWithoutExtension(f);
        Watchdog.Begin("reading log " + f);
        if (fn.Length != 8) continue;
        string date = fn.Substring(0, 4) + "." + fn.Substring(4, 2) + "." + fn.Substring(6, 2);
        long lines = 0;
        try {
          bool cut;
          using (StreamReader sr = OpenTail(f, out cut)) {
            if (cut) Log.Add("SKIP big log, only its last " + (MaxLogBytes / 1048576) + " MB read: " + f);
            string l;
            while ((l = sr.ReadLine()) != null) {
              Match m = RxLine.Match(l);
              if (!m.Success) continue;
              lines++;
              string time = date + " " + m.Groups[2].Value.Substring(0, 8);
              if (kinds[k] == "journal") ClassifyJournal(aggs, accounts, terminals[k], date, m.Groups[1].Value, time, m.Groups[3].Value);
              else ClassifyExpert(aggs, magics, terminals[k], date, m.Groups[1].Value, time, m.Groups[3].Value);
            }
          }
        } catch (Exception e) { Log.Add("SKIP " + f + " : " + e.Message); continue; }
        Log.Add("log " + terminals[k] + "/" + kinds[k] + "/" + Path.GetFileName(f) + " lines=" + lines);
      }
      string[] cols = new string[] { "terminal","kind","date","source","chart","category","severity","count",
        "first_time","last_time","value_max","value_sum","magic","account","sample" };
      List<string[]> rows = new List<string[]>();
      foreach (Agg a in aggs.Values) {
        string acc; accounts.TryGetValue(a.Terminal, out acc);
        string magic = a.Magic; string m2;
        if (string.IsNullOrEmpty(magic) && magics.TryGetValue(a.Terminal + "|" + a.Source + "|" + a.Chart, out m2)) magic = m2;
        rows.Add(new string[] { a.Terminal, a.Kind, a.Date, a.Source, a.Chart, a.Category, a.Severity, a.Count.ToString(CultureInfo.InvariantCulture),
          a.First, a.Last, a.Max == double.MinValue ? "" : F(a.Max), a.Sum == 0 ? "" : F(a.Sum), magic ?? "", acc ?? "", a.Sample });
      }
      rows.Sort(delegate(string[] a, string[] b) {
        int x = string.CompareOrdinal(a[0], b[0]); if (x != 0) return x;
        x = string.CompareOrdinal(a[2], b[2]); if (x != 0) return x;
        return string.CompareOrdinal(a[5] + a[3] + a[4], b[5] + b[3] + b[4]); });
      if (WriteIfChanged(Path.Combine(outDir, "health_events.csv.gz"), Gzip(Join(cols, rows)))) Log.Add("wrote health_events.csv.gz");
      List<string> produced = new List<string>(); produced.Add("health_events.csv.gz");
      return produced;
    }
  }
}
'@
}

# remember what was read from files that have not changed; the memory lives on this PC, not in Google Drive
[Mt4DashV2.Cache]::Salt = $BuilderVersion
[Mt4DashV2.Cache]::Dir = $(if ($NoCache) { '' } else { Join-Path $(if ($env:LOCALAPPDATA) { $env:LOCALAPPDATA } else { [System.IO.Path]::GetTempPath() }) 'MT4DashCache' })

[Mt4DashV2.Watchdog]::Start(30, $runLog, (@(
  ('MT4 Dashboard build on ' + $pc),
  ('Started:  ' + $started.ToString('yyyy-MM-dd HH:mm:ss')),
  'Result:   FAILED - stopped after 30 minutes. Is Google Drive running and online on this PC?',
  ('Project:  ' + $ProjectRoot),
  ('Builder:  ' + $BuilderVersion)) -join "`r`n") + "`r`n")

# live progress: every 20 seconds the run log says which step the build is in, how long each step took and which items were slow
[Mt4DashV2.Watchdog]::StartBeat($runLog, ((@(
  ('MT4 Dashboard build on ' + $pc),
  ('Started:  ' + $started.ToString('yyyy-MM-dd HH:mm:ss')),
  ('RunStartUtc: ' + $started.ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')),
  'Result:   RUNNING - build in progress',
  ('Project:  ' + $ProjectRoot),
  ('Builder:  ' + $BuilderVersion)) -join "`r`n") + "`r`n"))
[Mt4DashV2.Builder]::MaxLogBytes = [long]$MaxLogMB * 1MB
Add-Timing 'start'
[Mt4DashV2.Builder]::Log.Clear()

# One walk over the project instead of one per file type (listing folders on Google Drive is slow).
# Folders and files whose name starts with an -Exclude entry are skipped; an unreadable folder is skipped.
$excludeRx = '^(' + (@($Exclude | ForEach-Object { [regex]::Escape($_) }) -join '|') + ')'
$found = @{}
foreach ($k in @('trades', 'open', 'snaps', 'status', 'sync', 'map', 'logs')) { $found[$k] = New-Object System.Collections.Generic.List[string] }
$dirs = New-Object System.Collections.Generic.Stack[string]
foreach ($r in $roots) { $dirs.Push($r.Path) }
while ($dirs.Count -gt 0) {
  $d = $dirs.Pop()
  [Mt4DashV2.Watchdog]::Begin(('listing folder ' + $d))
  try {
    foreach ($f in [System.IO.Directory]::EnumerateFiles($d)) {
      $n = [System.IO.Path]::GetFileName($f)
      if ($n -match $excludeRx) { continue }
      if ($n -like '*_DetailedStatementLive.csv') { $found['trades'].Add($f) }
      elseif ($n -like '*_open_now.csv') { $found['open'].Add($f) }
      elseif ($n -like '*_account_snapshots.csv') { $found['snaps'].Add($f) }
      elseif ($n -like '*collector_status.txt') { $found['status'].Add($f) }
      elseif ($n -like '_sync_status*.txt') { $found['sync'].Add($f) }
      elseif ($n -like '_terminal_identity_map*.txt') { $found['map'].Add($f) }
      elseif ($n -match '\.html?$') { if ($d -match '_HISTORY_IMPORT') { $found['trades'].Add($f) } }
      elseif ($n -like '*.log') { $found['logs'].Add($f) }
    }
    foreach ($s in [System.IO.Directory]::EnumerateDirectories($d)) { if ([System.IO.Path]::GetFileName($s) -notmatch $excludeRx) { $dirs.Push($s) } }
  } catch { [Mt4DashV2.Builder]::Log.Add('SKIP ' + $d + ' : ' + $_.Exception.Message) }
}
# stable order: older collector tags first (newest version wins anyway)
function Get-Found([string]$Kind) { return @($found[$Kind] | Sort-Object) }
function Get-RelativeParts([string]$Path) {
  $best = $null
  foreach ($r in $roots) {
    $inside = $Path.StartsWith($r.Path + '\', [StringComparison]::OrdinalIgnoreCase) -or $Path.StartsWith($r.Path + '/', [StringComparison]::OrdinalIgnoreCase)
    if ($inside -and (-not $best -or $r.Path.Length -gt $best.Path.Length)) { $best = $r }
  }
  $base = if ($best) { $best.Base } else { $ProjectRoot }
  return @($Path.Substring($base.Length).TrimStart('\', '/') -split '[\\/]')
}

$tradeFiles = Get-Found 'trades'
$openFiles = Get-Found 'open'
$snapFiles = Get-Found 'snaps'
$statusFiles = Get-Found 'status'
$syncFiles = @(Get-Found 'sync') + @(Get-Found 'map')

# MT4 logs: <terminal>\Experts\yyyymmdd.log and <terminal>\Journal\yyyymmdd.log (also MQL4\Logs and logs)
$logCandidates = foreach ($f in (Get-Found 'logs')) {
  $name = [System.IO.Path]::GetFileName($f)
  if ($name -notmatch '^\d{8}\.log$') { continue }
  $parts = Get-RelativeParts $f
  if ($parts.Count -lt 3) { continue }
  $folder = $parts[$parts.Count - 2]
  $parentFolder = if ($parts.Count -ge 3) { $parts[$parts.Count - 3] } else { '' }
  $kind = $null
  if ($folder -ieq 'Experts') { $kind = 'experts' }
  elseif ($folder -ieq 'Journal') { $kind = 'journal' }
  elseif ($folder -ieq 'Logs' -and $parentFolder -ieq 'MQL4') { $kind = 'experts' }
  elseif ($folder -ieq 'logs') { $kind = 'journal' }
  if (-not $kind) { continue }
  [pscustomobject]@{ Path = $f; Terminal = $parts[0]; Kind = $kind; Date = $name.Substring(0, 8) }
}
# the last LogDays calendar days up to today, so terminals that stopped logging drop out
$logCut = $started.AddDays(1 - $LogDays).ToString('yyyyMMdd')
$logFiles = @($logCandidates | Where-Object { $_.Date -ge $logCut })
Write-Host ("Found {0} statement, {1} open, {2} snapshot, {3} status, {4} sync, {5} log files" -f `
  $tradeFiles.Count, $openFiles.Count, $snapFiles.Count, $statusFiles.Count, $syncFiles.Count, $logFiles.Count)
Add-Timing 'scan'

# DATA SAFETY: keep a copy of what is published now. A build that produces less (a retired terminal, a trimmed statement file) can then never lose data:
# such files are kept as archive_<name> (the dashboard reads archive_ files too and ignores duplicate trades).
$preDir = Join-Path ([System.IO.Path]::GetTempPath()) 'mt4dash_prebuild'
try {
  if (Test-Path -LiteralPath $preDir) { Remove-Item -LiteralPath $preDir -Recurse -Force }
  New-Item -ItemType Directory -Force -Path $preDir | Out-Null
  Get-ChildItem -LiteralPath $OutDir -File | Where-Object { $_.Name -like 'trades_*.csv.gz' -or $_.Name -like 'equity_*.csv.gz' } |
    ForEach-Object { Copy-Item -LiteralPath $_.FullName -Destination $preDir -Force }
} catch { Write-Warning "Pre-build copy failed (archive safety skipped this run): $($_.Exception.Message)"; $preDir = $null }

$selectedOpen = [Mt4DashV2.Builder]::SelectOpen([string[]]$openFiles)
[Mt4DashV2.Watchdog]::Begin('building trades')
$total = 0
$produced = New-Object System.Collections.Generic.List[string]
$produced.AddRange([Mt4DashV2.Builder]::BuildTrades([string[]]$tradeFiles, $OutDir, $MaxRowsPerFile, [ref]$total))
Add-Timing 'trades'
$produced.AddRange([Mt4DashV2.Builder]::BuildOpen($selectedOpen, $OutDir))
Add-Timing 'open'
$produced.AddRange([Mt4DashV2.Builder]::BuildEquity([string[]]$snapFiles, $OutDir, $EquityMinutes))
Add-Timing 'equity'
$statusLabels = @($statusFiles | ForEach-Object { [System.IO.Path]::GetFileName($_) })
$produced.AddRange([Mt4DashV2.Builder]::BuildBundle([string[]]$statusFiles, [string[]]$statusLabels, $OutDir, 'status_all.txt'))
$syncLabels = @($syncFiles | ForEach-Object { (Get-RelativeParts $_) -join '/' })
$produced.AddRange([Mt4DashV2.Builder]::BuildBundle([string[]]$syncFiles, [string[]]$syncLabels, $OutDir, 'sync_all.txt'))
Add-Timing 'status+sync'
$produced.AddRange([Mt4DashV2.Builder]::BuildHealth([string[]]@($logFiles | ForEach-Object { $_.Path }),
  [string[]]@($logFiles | ForEach-Object { $_.Terminal }), [string[]]@($logFiles | ForEach-Object { $_.Kind }), $OutDir))
Add-Timing 'logs'
[Mt4DashV2.Cache]::Prune()

# DATA SAFETY: nothing is deleted any more. An output that is no longer produced, or that came out clearly smaller than before,
# is kept as archive_<name> (a different size gets a timestamped name, so older versions are never overwritten).
function Save-Archive([string]$SourcePath, [string]$Name) {
  $dst = Join-Path $OutDir ('archive_' + $Name)
  if (Test-Path -LiteralPath $dst) {
    if ((Get-Item -LiteralPath $dst).Length -eq (Get-Item -LiteralPath $SourcePath).Length) { return $true }
    $dst = Join-Path $OutDir ('archive_' + ($Name -replace '\.csv\.gz$', ('_' + (Get-Date).ToString('yyyyMMddHHmm') + '.csv.gz')))
  }
  try { Copy-Item -LiteralPath $SourcePath -Destination $dst -Force -ErrorAction Stop } catch { return $false }
  if (Test-Path -LiteralPath $dst) { [Mt4DashV2.Builder]::Log.Add('archived ' + $Name + ' as ' + (Split-Path -Leaf $dst)); return $true }
  return $false
}
try {
  # (a) trades_/equity_ files that are not produced any more: archive first, then take them out of the live names
  foreach ($f in @(Get-ChildItem -LiteralPath $OutDir -File | Where-Object { ($_.Name -like 'trades_*.csv.gz' -or $_.Name -like 'equity_*.csv.gz') -and -not $produced.Contains($_.Name) })) {
    if (Save-Archive $f.FullName $f.Name) { Remove-Item -LiteralPath $f.FullName -Force } else { Write-Warning ("Could not archive {0}: left in place" -f $f.Name) }
  }
  # (b) files that came out clearly smaller than before (more than 10% smaller): keep the previous version
  if ($preDir -and (Test-Path -LiteralPath $preDir)) {
    foreach ($old in @(Get-ChildItem -LiteralPath $preDir -File)) {
      $new = Join-Path $OutDir $old.Name
      if ((Test-Path -LiteralPath $new) -and ((Get-Item -LiteralPath $new).Length -lt ($old.Length * 0.9))) { [void](Save-Archive $old.FullName $old.Name) }
    }
  }
} catch { Write-Warning "Archive step failed (nothing was deleted by it): $($_.Exception.Message)" }
Get-ChildItem -LiteralPath $OutDir -File -Filter '*.tmp' -ErrorAction SilentlyContinue | ForEach-Object { Remove-Item -LiteralPath $_.FullName -Force -ErrorAction SilentlyContinue }

# AutoRoster (private staging): the saved-roster sidecar. Off unless -RosterSidecar or a ROSTER_SIDECAR_ON.txt next to this script, so the output is otherwise unchanged.
# Data first (roster_<sha256>.json, mt4dash_roster_index.json); the manifest below stays last. A failure here is reported in the manifest and never fails the build.
$rosterBlock = $null
if ($RosterSidecar -or ($here -and (Test-Path -LiteralPath (Join-Path $here 'ROSTER_SIDECAR_ON.txt')))) {
  $rosterNow = $started.ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
  try {
    $rosterScript = if ($here) { Join-Path $here 'Roster-Sidecar.ps1' } else { '' }
    if ($rosterScript -and (Test-Path -LiteralPath $rosterScript)) { . $rosterScript; $rosterBlock = Build-RosterSidecar -ProjectRoot $ProjectRoot -OutDir $OutDir -EnrollFile (Join-Path $here 'ROSTER_ENROLLED.txt') -Started $started }
    else { $rosterBlock = [ordered]@{ schema = 'mt4.roster.manifest.v1'; error = 'Roster-Sidecar.ps1 not found next to the builder'; generatedUtc = $rosterNow } }
  } catch { $rosterBlock = [ordered]@{ schema = 'mt4.roster.manifest.v1'; error = 'roster sidecar failed: ' + $_.Exception.Message; generatedUtc = $rosterNow } }
  Add-Timing 'roster'
}
$manifest = [ordered]@{
  generatedAt = $started.ToString('yyyy-MM-dd HH:mm:ss')
  generatedUtc = $started.ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
  builder     = $BuilderVersion
  machine     = $pc
  projectRoot = $ProjectRoot
  extraFolders = @($roots | Select-Object -Skip 1 | ForEach-Object { $_.Path })
  trades      = $total
  logDays     = $LogDays
  sources     = [ordered]@{ statements = $tradeFiles.Count; open = $openFiles.Count; snapshots = $snapFiles.Count; status = $statusFiles.Count; sync = $syncFiles.Count; logs = $logFiles.Count }
  files       = @($produced)
}
if ($rosterBlock) { $manifest['roster'] = $rosterBlock }
# AutoRoster (private staging): the open snapshot the build SELECTED for every account, flat accounts included (a valid #END with zero rows is an explicit zero, not a missing file).
# Only with the roster switch, and only when this builder has the open-snapshot selection (the staged builder); nothing else in the output changes.
if ($rosterBlock) {
  try {
    $selField = [Mt4DashV2.Builder].GetField('OpenSelected')
    if ($selField) {
      $selRecs = @($selField.GetValue($null) | ForEach-Object { [ordered]@{ account = $_[0]; machine = $_[1]; terminal = $_[2]; file = $_[3]; collector = $_[4]; runId = $_[5]; written = $_[6]; rows = [int]$_[7]; trailer = ($_[8] -eq '1'); status = $(if ([int]$_[7] -eq 0) { 'flat' } else { 'positions' }) } })
      if ($selRecs.Count) { $manifest['open'] = [ordered]@{ schema = 'mt4.open.selection.v1'; accounts = $selRecs.Count; flat = @($selRecs | Where-Object { $_.status -eq 'flat' }).Count; records = $selRecs } }
    }
  } catch { $manifest['open'] = [ordered]@{ schema = 'mt4.open.selection.v1'; error = 'open selection records failed: ' + $_.Exception.Message } }
}
$json = $manifest | ConvertTo-Json -Depth 4
[void][Mt4DashV2.Builder]::WriteIfChanged((Join-Path $OutDir 'mt4dash_manifest.json'), [System.Text.UTF8Encoding]::new($false).GetBytes($json))

[Mt4DashV2.Watchdog]::Begin('writing manifest / daily snapshot zip')
# one snapshot of the finished _DASHBOARD per day, so a bad build or a lost collector file can be undone
$backupNotes = New-Object System.Collections.Generic.List[string]
if ($BackupDays -gt 0) {
  try {
    $bdir = Join-Path $ProjectRoot '_DASHBOARD_BACKUP'
    New-Item -ItemType Directory -Force -Path $bdir | Out-Null
    $zip = Join-Path $bdir ('snapshot_' + $started.ToString('yyyy-MM-dd') + '.zip')
    if (-not (Test-Path -LiteralPath $zip)) {
      Add-Type -AssemblyName System.IO.Compression.FileSystem
      $tmpZip = $zip + '.tmp'
      if (Test-Path -LiteralPath $tmpZip) { Remove-Item -LiteralPath $tmpZip -Force }
      [System.IO.Compression.ZipFile]::CreateFromDirectory($OutDir, $tmpZip)
      Move-Item -LiteralPath $tmpZip -Destination $zip
      $backupNotes.Add('Snapshot written: ' + (Split-Path -Leaf $zip))
    }
    @(Get-ChildItem -LiteralPath $bdir -Filter 'snapshot_*.zip' | Sort-Object Name -Descending | Select-Object -Skip $BackupDays) | ForEach-Object { Remove-Item -LiteralPath $_.FullName -Force }
  } catch { $backupNotes.Add('Snapshot failed: ' + $_.Exception.Message) }
}
$changed = @([Mt4DashV2.Builder]::Log | Where-Object { $_ -like 'wrote *' -or $_ -like 'removed *' }).Count
$skipped = @($backupNotes) + @($extraNotes) + @([Mt4DashV2.Builder]::Log | Where-Object { $_ -like 'SKIP *' })
$result = '{0} unique closed trades. {1} output files, {2} changed. {3:n1}s' -f $total, $produced.Count, $changed, ((Get-Date) - $started).TotalSeconds
Write-Host $result
foreach ($s in $skipped) { if ($s -notlike 'Snapshot written*') { Write-Warning $s } }
Add-Timing 'write'
Write-RunLog ('OK - ' + $result) (@('Timing:   ' + ($timing -join ', ')) + @('Cache:    ' + [Mt4DashV2.Cache]::Hits + ' files reused, ' + [Mt4DashV2.Cache]::Misses + ' read again') + @($skipped) + @([Mt4DashV2.Builder]::Log | Where-Object { $_ -like 'open selected *' }))
$mutex.ReleaseMutex()
if ($VerbosePreference -eq 'Continue') { [Mt4DashV2.Builder]::Log | ForEach-Object { Write-Verbose $_ } }
