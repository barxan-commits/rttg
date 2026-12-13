<#
  Compare-DashboardOutputs.ps1 - compares two folders of dashboard output: the published _DASHBOARD (A, "before") and a staging / measurement output or the same folder after a build (B, "after").
  READ ONLY: it never writes into either folder. It answers, with numbers: same files? same content? same unique tickets and money? which tickets were lost, added or changed?

    .\Compare-DashboardOutputs.ps1 -A 'I:\My Drive\MT4_Terminals\_DASHBOARD' -B 'C:\Temp\mt4dash_measure_...\out'                  # must be identical (what the measurement builder is meant to produce)
    .\Compare-DashboardOutputs.ps1 -A <before> -B <after> -Mode NoLoss                                                            # a normal build: nothing lost or changed, new tickets allowed
    -ReportCsv <file>  also writes every difference as one CSV line.

  Compared: the file list; for every .csv.gz the SHA-256 of the DECOMPRESSED content (two compressions of the same text are the same content); for trades_*.csv.gz the rows, the market (BUY/SELL) rows and
  the unique (account, ticket) pairs with their net_profit, close_time and magic; the manifest (everything except its build time and machine). archive_ files are compared as files only: they are never
  added to the unique-ticket totals. Exit code 0 = verdict OK, 1 = not OK, 2 = the folders could not be read.
  Modes: Identical = no difference at all (the manifest may differ only in generatedAt / generatedUtc / machine / projectRoot). NoLoss = every ticket of A is in B with the same net_profit, close_time and magic;
  B may hold more tickets and more files; files of A that are missing in B fail unless all their tickets are in B.
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory)][string]$A,
  [Parameter(Mandatory)][string]$B,
  [ValidateSet('Identical', 'NoLoss')][string]$Mode = 'Identical',
  [string]$ReportCsv = ''
)
$ErrorActionPreference = 'Stop'
if (-not ('Mt4Cmp.Scan' -as [type])) {
Add-Type -Language CSharp -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text;

namespace Mt4Cmp {
  public class FileRec { public string Name; public long Size; public string RawSha = ""; public string ContentSha = ""; public long Rows; public long Market; public bool IsTrades; }
  public class TradeRec { public decimal Net; public string Close; public string Magic; public string File; }
  public class Scan {
    public Dictionary<string, FileRec> Files = new Dictionary<string, FileRec>(StringComparer.OrdinalIgnoreCase);
    public Dictionary<string, TradeRec> Trades = new Dictionary<string, TradeRec>();
    public long DuplicateKeys = 0;
    static string Sha(byte[] b) { using (SHA256 s = SHA256.Create()) return BitConverter.ToString(s.ComputeHash(b)).Replace("-", "").ToLowerInvariant(); }
    static string[] Split(string line) {
      if (line.IndexOf('"') < 0) return line.Split(',');
      List<string> f = new List<string>(); StringBuilder sb = new StringBuilder(); bool q = false;
      for (int i = 0; i < line.Length; i++) {
        char c = line[i];
        if (q) { if (c == '"') { if (i + 1 < line.Length && line[i + 1] == '"') { sb.Append('"'); i++; } else q = false; } else sb.Append(c); }
        else if (c == '"') q = true; else if (c == ',') { f.Add(sb.ToString()); sb.Length = 0; } else sb.Append(c);
      }
      f.Add(sb.ToString()); return f.ToArray();
    }
    static string Cell(string[] r, int i) { return i >= 0 && i < r.Length ? r[i].Trim() : ""; }
    public static Scan Run(string dir) {
      Scan s = new Scan();
      foreach (string path in Directory.GetFiles(dir)) {
        string name = Path.GetFileName(path);
        if (name.EndsWith(".tmp", StringComparison.OrdinalIgnoreCase)) continue;
        FileRec fr = new FileRec(); fr.Name = name; byte[] raw = File.ReadAllBytes(path); fr.Size = raw.Length; fr.RawSha = Sha(raw);
        byte[] content = raw;
        if (name.EndsWith(".gz", StringComparison.OrdinalIgnoreCase)) {
          using (MemoryStream ms = new MemoryStream(raw)) using (GZipStream gz = new GZipStream(ms, CompressionMode.Decompress)) using (MemoryStream o = new MemoryStream()) { gz.CopyTo(o); content = o.ToArray(); }
        }
        fr.ContentSha = Sha(content);
        bool cur = name.StartsWith("trades_", StringComparison.OrdinalIgnoreCase) && name.EndsWith(".csv.gz", StringComparison.OrdinalIgnoreCase);
        bool arch = name.StartsWith("archive_trades_", StringComparison.OrdinalIgnoreCase);
        if (cur || arch) {
          fr.IsTrades = true;
          using (StreamReader sr = new StreamReader(new MemoryStream(content), new UTF8Encoding(false), true)) {
            string l = sr.ReadLine(); if (l != null) {
              string[] h = Split(l); Dictionary<string, int> ix = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
              for (int i = 0; i < h.Length; i++) { string k = h[i].Trim(); if (!ix.ContainsKey(k)) ix[k] = i; }
              int iA = ix.ContainsKey("account") ? ix["account"] : -1, iT = ix.ContainsKey("ticket") ? ix["ticket"] : -1, iType = ix.ContainsKey("type") ? ix["type"] : -1;
              int iN = ix.ContainsKey("net_profit") ? ix["net_profit"] : -1, iC = ix.ContainsKey("close_time") ? ix["close_time"] : -1, iM = ix.ContainsKey("magic") ? ix["magic"] : -1;
              while ((l = sr.ReadLine()) != null) {
                if (l.Length == 0) continue; string[] r = Split(l); fr.Rows++;
                string type = Cell(r, iType).ToUpperInvariant(); if (type != "BUY" && type != "SELL") continue; fr.Market++;
                if (!cur) continue;   // archive copies are files only: never part of the unique-ticket totals
                decimal n; if (!decimal.TryParse(Cell(r, iN), NumberStyles.Float, CultureInfo.InvariantCulture, out n)) n = 0m;
                string key = Cell(r, iA) + "|" + Cell(r, iT); TradeRec t = new TradeRec(); t.Net = n; t.Close = Cell(r, iC); t.Magic = Cell(r, iM); t.File = name;
                if (s.Trades.ContainsKey(key)) s.DuplicateKeys++; s.Trades[key] = t;
              }
            }
          }
        }
        s.Files[name] = fr;
      }
      return s;
    }
  }
}
'@
}
foreach ($d in @($A, $B)) { if (-not (Test-Path -LiteralPath $d -PathType Container)) { Write-Host ('Folder not found: ' + $d); exit 2 } }
$report = New-Object System.Collections.Generic.List[string]
function Note([string]$kind, [string]$name, [string]$detail) { $script:report.Add(('"{0}","{1}","{2}"' -f $kind, ($name -replace '"', '""'), ($detail -replace '"', '""'))) }
try { $sa = [Mt4Cmp.Scan]::Run((Resolve-Path -LiteralPath $A).Path); $sb = [Mt4Cmp.Scan]::Run((Resolve-Path -LiteralPath $B).Path) } catch { Write-Host ('Could not read the folders: ' + $_.Exception.Message); exit 2 }
$bad = 0
function Fail([string]$text) { $script:bad++; Write-Host ('  DIFFERENT  ' + $text) }

Write-Host ('A (before): {0}  {1} files' -f $A, $sa.Files.Count); Write-Host ('B (after):  {0}  {1} files' -f $B, $sb.Files.Count); Write-Host ('Mode: ' + $Mode)
# ---- the file list and the content of each file
$names = @($sa.Files.Keys) + @($sb.Files.Keys) | Sort-Object -Unique
$onlyA = @(); $onlyB = @(); $changed = @(); $sameBytes = 0; $sameContent = 0
foreach ($n in $names) {
  $fa = $sa.Files[$n]; $fb = $sb.Files[$n]
  if ($fa -and -not $fb) { $onlyA += $n; continue }
  if ($fb -and -not $fa) { $onlyB += $n; continue }
  if ($n -ieq 'mt4dash_manifest.json') { continue }
  if ($fa.RawSha -eq $fb.RawSha) { $sameBytes++ }
  elseif ($fa.ContentSha -eq $fb.ContentSha) { $sameContent++; Note 'same content, different bytes' $n 'compressed bytes differ, decompressed content identical' }
  else { $changed += $n; Note 'content differs' $n ('rows {0}->{1}, market rows {2}->{3}' -f $fa.Rows, $fb.Rows, $fa.Market, $fb.Market) }
}
Write-Host ('Files: {0} byte-identical, {1} same content with other bytes, {2} with different content, {3} only in A, {4} only in B' -f $sameBytes, $sameContent, $changed.Count, $onlyA.Count, $onlyB.Count)
foreach ($n in $onlyA) { Note 'only in A' $n ''; }
foreach ($n in $onlyB) { Note 'only in B' $n '' }
# ---- unique tickets and money (trades_*.csv.gz only; archives are never added)
$lost = 0; $added = 0; $chg = 0; $netLost = [decimal]0; $netAdded = [decimal]0; $netChg = [decimal]0; $first = New-Object System.Collections.Generic.List[string]
foreach ($k in $sa.Trades.Keys) {
  $ta = $sa.Trades[$k]; $tb = $null
  if (-not $sb.Trades.TryGetValue($k, [ref]$tb)) { $lost++; $netLost += $ta.Net; Note 'ticket lost' $k ('net ' + $ta.Net + ' in ' + $ta.File); if ($first.Count -lt 5) { $first.Add('lost ' + $k) }; continue }
  if ($ta.Net -ne $tb.Net -or $ta.Close -ne $tb.Close -or $ta.Magic -ne $tb.Magic) { $chg++; $netChg += ($tb.Net - $ta.Net); Note 'ticket changed' $k ('net {0}->{1}, close {2}->{3}, magic {4}->{5}' -f $ta.Net, $tb.Net, $ta.Close, $tb.Close, $ta.Magic, $tb.Magic); if ($first.Count -lt 5) { $first.Add('changed ' + $k) } }
}
foreach ($k in $sb.Trades.Keys) { if (-not $sa.Trades.ContainsKey($k)) { $added++; $netAdded += $sb.Trades[$k].Net; Note 'ticket added' $k ('net ' + $sb.Trades[$k].Net + ' in ' + $sb.Trades[$k].File) } }
$netA = [decimal]0; foreach ($t in $sa.Trades.Values) { $netA += $t.Net }; $netB = [decimal]0; foreach ($t in $sb.Trades.Values) { $netB += $t.Net }
Write-Host ('Unique tickets (current trade files): A {0:n0}, B {1:n0} | lost {2}, added {3}, changed {4}' -f $sa.Trades.Count, $sb.Trades.Count, $lost, $added, $chg)
Write-Host ('Net (sum of net_profit, accounts of different currencies added as they are): A {0:n2}, B {1:n2} | lost {2:n2}, added {3:n2}, changed {4:n2}' -f $netA, $netB, $netLost, $netAdded, $netChg)
# ---- the manifest
$ma = Join-Path $A 'mt4dash_manifest.json'; $mb = Join-Path $B 'mt4dash_manifest.json'
if ((Test-Path -LiteralPath $ma) -and (Test-Path -LiteralPath $mb)) {
  $ja = Get-Content -LiteralPath $ma -Raw | ConvertFrom-Json; $jb = Get-Content -LiteralPath $mb -Raw | ConvertFrom-Json
  $skip = @('generatedAt', 'generatedUtc', 'machine', 'projectRoot'); $mdiff = @()
  foreach ($p in @($ja.PSObject.Properties.Name) + @($jb.PSObject.Properties.Name) | Sort-Object -Unique) {
    if ($skip -contains $p) { continue }
    $va = ($ja.$p | ConvertTo-Json -Depth 5 -Compress); $vb = ($jb.$p | ConvertTo-Json -Depth 5 -Compress)
    if ($va -ne $vb) { $mdiff += $p; Note 'manifest field differs' $p ('A ' + ($va + '').Substring(0, [math]::Min(80, ($va + '').Length)) + ' | B ' + ($vb + '').Substring(0, [math]::Min(80, ($vb + '').Length))) }
  }
  Write-Host ('Manifest: A built {0} on {1}, declares {2} trades | B built {3} on {4}, declares {5} trades | fields that differ (build time and machine ignored): {6}' -f $ja.generatedUtc, $ja.machine, $ja.trades, $jb.generatedUtc, $jb.machine, $jb.trades, $(if ($mdiff.Count) { $mdiff -join ', ' } else { 'none' }))
  $manifestDiff = $mdiff.Count
} else { Write-Host 'Manifest: missing in one of the folders'; $manifestDiff = 1; Note 'manifest missing' 'mt4dash_manifest.json' '' }
# ---- verdict
if ($Mode -eq 'Identical') {
  if ($onlyA.Count -or $onlyB.Count) { Fail ('file list differs: only in A [{0}], only in B [{1}]' -f (($onlyA | Select-Object -First 4) -join ', '), (($onlyB | Select-Object -First 4) -join ', ')) }
  if ($changed.Count) { Fail ($changed.Count.ToString() + ' file(s) with different content, e.g. ' + (($changed | Select-Object -First 4) -join ', ')) }
  if ($lost -or $added -or $chg) { Fail ('tickets: lost {0}, added {1}, changed {2} (' -f $lost, $added, $chg + ($first -join '; ') + ')') }
  if ($manifestDiff) { Fail 'manifest differs' }
} else {
  if ($lost) { Fail ($lost.ToString() + ' ticket(s) of A are missing in B, net ' + $netLost.ToString('n2') + ' (' + ($first -join '; ') + ')') }
  if ($chg) { Fail ($chg.ToString() + ' ticket(s) changed value, net effect ' + $netChg.ToString('n2')) }
  $gone = @($onlyA | Where-Object { $_ -match '^(trades|equity)_' }); if ($gone.Count) { Write-Host ('  note       {0} trades_/equity_ file(s) of A are not in B (a retired account or month is archived by the builder as archive_<name>): {1}' -f $gone.Count, (($gone | Select-Object -First 4) -join ', ')) }
}
if ($ReportCsv) { [System.IO.File]::WriteAllText($ReportCsv, ('kind,name,detail' + "`r`n" + ($report -join "`r`n") + "`r`n"), (New-Object System.Text.UTF8Encoding($false))); Write-Host ('Report: ' + $ReportCsv + ' (' + $report.Count + ' lines)') }
if ($bad) { Write-Host ('VERDICT: NOT OK (' + $bad + ' difference(s)) - mode ' + $Mode); exit 1 }
Write-Host ('VERDICT: OK - mode ' + $Mode); exit 0
