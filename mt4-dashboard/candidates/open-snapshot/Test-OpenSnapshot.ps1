# Run from a fresh Windows PowerShell 5.1 session. Data and gzip captures live in memory.
# Read only the staged text. Never invoke the dashboard script or open terminal files.
$ErrorActionPreference = 'Stop'
$source = Join-Path $PSScriptRoot 'Build-DashboardData.ps1'
$raw = [IO.File]::ReadAllText($source)
$tokens = $null
$parseErrors = $null
$null = [System.Management.Automation.Language.Parser]::ParseFile($source,[ref]$tokens,[ref]$parseErrors)
if ($parseErrors.Count) {throw ($parseErrors | Out-String)}
function Get-TestSlice([string]$From, [string]$To) {
    $a = $raw.IndexOf($From,[StringComparison]::Ordinal)
    if ($a -lt 0) { throw "Missing begin marker $From" }
    $b = $raw.IndexOf($To, $a + $From.Length,[StringComparison]::Ordinal)
    if ($b -lt 0) { throw "Missing end marker $To" }
    $raw.Substring($a,$b-$a)
}
if ($raw.IndexOf('$selectedOpen = [Mt4DashV2.Builder]::SelectOpen') -lt 0 -or
    $raw.IndexOf('$selectedOpen = [Mt4DashV2.Builder]::SelectOpen') -ge $raw.IndexOf('::BuildTrades(')) {
    throw 'Expected open preflight before trade publication'
}
$cs = @'
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Text;
using System.Text.RegularExpressions;

namespace IsolatedOpenTest {
  static class Watchdog { public static void Begin(string ignored) { } }
  public static class Builder {
    public static Dictionary<string, string> Files = new Dictionary<string, string>();
    public static List<string> Log = new List<string>();
    public static string Published = "";
    static StreamReader OpenText(string f) {
      return new StreamReader(new MemoryStream(Encoding.UTF8.GetBytes(Files[f])), Encoding.UTF8);
    }
    static bool WriteIfChanged(string f, byte[] data) {
      using (var sr = new StreamReader(new GZipStream(new MemoryStream(data), CompressionMode.Decompress))) {
        string rows = sr.ReadToEnd();
        if (rows == Published) return false;
        Published = rows;
        return true;
      }
    }
'@
$cs += Get-TestSlice 'public static readonly string[] OpenCols' 'public static readonly string[] SnapCols'
$cs += Get-TestSlice 'static readonly string[] TimeFormats' '// ---------------- reading'
$cs += Get-TestSlice 'public static string[] SplitLine' '// Lines starting with'
$cs += Get-TestSlice 'static string Cell(' 'static double Num('
$cs += Get-TestSlice 'static string Esc(' '// Writes only when'
$cs += Get-TestSlice '// ---------------- open positions' '// ---------------- equity'
$cs += ' } }'
$oldTmp = $env:TMP
$oldTemp = $env:TEMP
try {
    $env:TMP = $PSScriptRoot
    $env:TEMP = $PSScriptRoot
    Add-Type -TypeDefinition $cs -Language CSharp
} finally {
    $env:TMP = $oldTmp
    $env:TEMP = $oldTemp
}
function Invoke-OpenFixture([hashtable]$Inputs,[switch]$Reverse) {
    [IsolatedOpenTest.Builder]::Files.Clear()
    [IsolatedOpenTest.Builder]::Log.Clear()
    [string[]]$names = @($Inputs.Keys | Sort-Object)
    if ($Reverse) {[Array]::Reverse($names)}
    foreach ($f in $names) {[IsolatedOpenTest.Builder]::Files[$f] = $Inputs[$f]}
    $selected = [IsolatedOpenTest.Builder]::SelectOpen($names)
    $written = [IsolatedOpenTest.Builder]::BuildOpen($selected,'memory')
    if ($written.Count -ne 1 -or $written[0] -cne 'open_now.csv.gz') { throw 'Incorrect output name' }
}
$header = 'machine_label,terminal_label,campaign,account,ticket,type,lots,symbol,open_time,open_price,initial_sl,initial_tp,last_sl,last_tp,initial_sl_points,flag_no_initial_tp,flag_wide_initial_sl,magic,comment,base_comment,mfe_points,mae_points,max_spread_points,last_seen,profit,swap,commission'
function New-OpenFixture([int]$Count,[int]$Hour,[string]$Account='12345',[switch]$Legacy) {
    $stamp = '2026.12.15 {0:00}:12:03' -f $Hour
    $rows = @($header)
    for ($i=1; $i -le $Count; $i++) {
        $t = 300000 + $i
        $rows += "HOME,Terminal_A,study,$Account,$t,BUY,0.01,EURUSD,2026.12.14 02:13:14,1.1200,0.00,0.00,1.1,1.2,0,1,0,22,group,base,7.0,0.0,2.0,$stamp,1.23,0.00,-0.10"
    }
    if (!$Legacy) { $rows += "#END,rows,$Count,run,1797347614_$Account,written,$stamp" }
    return [string]::Join([Environment]::NewLine,$rows)
}
$script:passed = 0
function Confirm-Fixture([bool]$Result,[string]$Name) {
    if (!$Result) { throw "FAIL $Name" }
    $script:passed++
    Write-Output "PASS $Name"
}
function Get-PositionCount {
    return ([IsolatedOpenTest.Builder]::Published.TrimEnd().Split([char]10).Length - 1)
}
function Confirm-Rejected([hashtable]$Inputs,[string]$Pattern,[string]$Name) {
    $before = [IsolatedOpenTest.Builder]::Published
    $failure = ''
    try { Invoke-OpenFixture $Inputs } catch { $failure = $_.Exception.ToString() }
    Confirm-Fixture (($failure -match $Pattern) -and ($before -ceq [IsolatedOpenTest.Builder]::Published)) $Name
}
$a = 'HOME_Terminal_A_12345_QuantV204_open_now.csv'
$b = 'HOME_Terminal_A_12345_QuantV210_open_now.csv'
$c = 'HOME_Terminal_A_12345_QuantV211_open_now.csv'
$d = 'HOME_Terminal_B_45678_QuantV211_open_now.csv'
$old = 'HOME_Terminal_A_12345_QuantV2_open_now.csv'
$other = 'HOME_Terminal_A_12345_open_now.csv'
$first = New-OpenFixture 18 10
$next = New-OpenFixture 3 11
$zero = New-OpenFixture 0 12
$one = New-OpenFixture 1 12
Invoke-OpenFixture @{$a=$first}
Confirm-Fixture ((Get-PositionCount) -eq 18) 'v204 produces 18 positions'
Invoke-OpenFixture @{$a=$first;$b=$next}
Confirm-Fixture ((Get-PositionCount) -eq 3) 'v210 replaces all 18 with 3'
Invoke-OpenFixture @{$a=$first;$b=$next;$c=$zero}
Confirm-Fixture ((Get-PositionCount) -eq 0) 'v211 flat supersedes both older files'
Confirm-Fixture (([IsolatedOpenTest.Builder]::Log -join ' ') -match 'account=12345 rows=0 written=2026.12.15 12:12:03 file=HOME') 'flat snapshot identity and timestamp logged'
Invoke-OpenFixture @{$a=$first;$b=$next;$c=$zero} -Reverse
Confirm-Fixture (((Get-PositionCount) -eq 0) -and [IsolatedOpenTest.Builder]::Log.Count -eq 1) 'reversed enumeration is idempotent'
Invoke-OpenFixture @{$a=$first;$b=$next;$c=$zero;$d=(New-OpenFixture 2 13 '45678')}
Confirm-Fixture (((Get-PositionCount) -eq 2) -and ([IsolatedOpenTest.Builder]::Published -match '45678,HOME') -and ([IsolatedOpenTest.Builder]::Published -notmatch '12345,')) 'a flat account does not erase a second account'
Invoke-OpenFixture @{$a=$first;$c=(New-OpenFixture 0 9)}
Confirm-Fixture ((Get-PositionCount) -eq 18) 'older zero and higher version cannot clear a newer dated file'
Invoke-OpenFixture @{$a=$first;$b=$next;$c=$one.Replace('2.0,2026.12.15 12:','2.0,2026.12.15 08:')}
Confirm-Fixture ((Get-PositionCount) -eq 1) 'written time takes priority over stale ticket last_seen'
Invoke-OpenFixture @{$old=(New-OpenFixture 2 8 -Legacy);$other=(New-OpenFixture 4 9 -Legacy)}
Confirm-Fixture (((Get-PositionCount) -eq 4) -and (([IsolatedOpenTest.Builder]::Log -join ' ') -match 'legacy_last_seen')) 'old QuantV2 and untagged data use dated positions'
Invoke-OpenFixture @{$old=$header;$b=$next}
Confirm-Fixture ((Get-PositionCount) -eq 3) 'undated legacy header cannot erase valid positions'
Invoke-OpenFixture @{$a=(New-OpenFixture 405 7);$b=$zero;$d=(New-OpenFixture 0 13 '45678')}
Confirm-Fixture ((Get-PositionCount) -eq 0) '405 obsolete rows and two valid empty accounts'
Invoke-OpenFixture @{$c=$one.Replace('group,base','"group,info",base')}
Confirm-Fixture ([IsolatedOpenTest.Builder]::Published.Contains('"group,info",base')) 'quoted commas survive the output round trip'
Invoke-OpenFixture @{$a=$first;$b=$next}
Confirm-Rejected @{$a=$first;$c=(New-OpenFixture 1 12 -Legacy)} 'missing required #END' 'truncated modern file cannot silently restore old positions'
Confirm-Rejected @{$c=$zero.Replace('rows,0','rows,2')} 'invalid #END' 'wrong trailer count'
Confirm-Rejected @{$c=$zero.Replace('_12345','_98765')} 'invalid #END' 'wrong account in empty trailer'
Confirm-Rejected @{$c=$zero.Replace('2026.12.15','2026.02.31')} 'invalid #END' 'invalid trailer date'
Confirm-Rejected @{$c=$one.Replace(',12345,',',45678,')} 'invalid account' 'mixed account rows'
Confirm-Rejected @{$c=(New-OpenFixture 2 12).Replace('300002','300001')} 'duplicate/invalid' 'duplicate ticket'
Confirm-Rejected @{$c=($zero+[Environment]::NewLine+'unexpected')} 'after #END' 'trailer is final'
Confirm-Rejected @{$c=$one.Replace(',-0.10','')} 'incomplete open row' 'short position record'
Confirm-Rejected @{$b=$zero;$c=$one} 'conflicting newest' 'equal timestamp with different positions'
Confirm-Rejected @{$old=$header} 'no dated open snapshot' 'empty legacy file is not proof of flat'
Confirm-Rejected @{} 'no open snapshot files' 'no open files cannot publish a false zero'
$badName = 'EA_PATCH/TERMINAL15_open_now.csv'
$evidence = 'EA_EVIDENCE/' + $a
$canonical = 'reports/' + $c
$quant = 'GPT_REPORTS/' + $d
Invoke-OpenFixture @{$badName=$first;$evidence=(New-OpenFixture 18 15);$canonical=$zero;$quant=(New-OpenFixture 1 13 '45678')}
Confirm-Fixture (((Get-PositionCount) -eq 1) -and (@([IsolatedOpenTest.Builder]::Log | Where-Object { $_ -like 'SKIP *' }).Count -eq 2)) 'only canonical report folders enter the election and exclusions are logged'
Confirm-Rejected @{$badName=$first;$evidence=$zero} 'no eligible open snapshot' 'evidence folders alone cannot publish empty positions'
Confirm-Rejected @{'Reports/TERMINAL15_open_now.csv'=$first} 'unrecognized account' 'bad name in authoritative Reports still stops publication'
Write-Output "PASS $script:passed checks. Windows PowerShell $($PSVersionTable.PSVersion). No production I/O."
