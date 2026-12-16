#requires -Version 5.1
<#
Test-OpenRecords.ps1 - the open-selection records that the AutoRoster builder adds to the manifest (audit of v162-a, Fix 8). The C# open section of the builder text is compiled in isolation, like
candidates/open-snapshot/Test-OpenSnapshot.ps1 does; no project tree, no terminal file and no Drive file is touched. Every case runs on in-memory fixtures.
  * an account whose newest VALID snapshot is flat (#END with zero rows) gets a record with status "flat": an explicit zero, kept apart from "missing" (no record) and from "positions"
  * an older 18-row file never survives a newer valid flat file, and the record names the selected file, its collector tag, its run id and its written time
  * a legacy snapshot (no #END) is recorded with trailer = false; a rejected or conflicting snapshot publishes nothing
  * the manifest block (the same text the builder runs) turns the records into mt4.open.selection.v1 and leaves the manifest alone when the switch is off
#>
[CmdletBinding()]
param([string]$Builder = '')
# Windows PowerShell 5.1 does not always evaluate $PSScriptRoot inside a parameter default: resolve it here, in the body
$here = if ($PSScriptRoot) { $PSScriptRoot } elseif ($MyInvocation.MyCommand.Path) { Split-Path -Parent $MyInvocation.MyCommand.Path } else { (Get-Location).Path }
if (-not $Builder) { $Builder = Join-Path $here 'Build-DashboardData.autoroster.ps1' }
$ErrorActionPreference = 'Stop'
$raw = [IO.File]::ReadAllText($Builder)
function Get-TestSlice([string]$From, [string]$To) {
    $a = $raw.IndexOf($From, [StringComparison]::Ordinal); if ($a -lt 0) { throw "Missing begin marker $From" }
    $b = $raw.IndexOf($To, $a + $From.Length, [StringComparison]::Ordinal); if ($b -lt 0) { throw "Missing end marker $To" }
    $raw.Substring($a, $b - $a)
}
$cs = @'
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Text;
using System.Text.RegularExpressions;
namespace IsolatedOpenRecords {
  static class Watchdog { public static void Begin(string ignored) { } }
  public static class Builder {
    public static Dictionary<string, string> Files = new Dictionary<string, string>();
    public static List<string> Log = new List<string>();
    public static string Published = "";
    static StreamReader OpenText(string f) { return new StreamReader(new MemoryStream(Encoding.UTF8.GetBytes(Files[f])), Encoding.UTF8); }
    static bool WriteIfChanged(string f, byte[] data) {
      using (var sr = new StreamReader(new GZipStream(new MemoryStream(data), CompressionMode.Decompress))) { string rows = sr.ReadToEnd(); if (rows == Published) return false; Published = rows; return true; }
    }
'@
$cs += Get-TestSlice 'public static readonly string[] OpenCols' 'public static readonly string[] SnapCols'
$cs += Get-TestSlice 'static readonly string[] TimeFormats' '// ---------------- reading'
$cs += Get-TestSlice 'public static string[] SplitLine' '// Lines starting with'
$cs += Get-TestSlice 'static string Cell(' 'static double Num('
$cs += Get-TestSlice 'static string Esc(' '// Writes only when'
$cs += Get-TestSlice '// ---------------- open positions' '// ---------------- equity'
$cs += ' } }'
$oldTmp = $env:TMP; $oldTemp = $env:TEMP
try { $env:TMP = $here; $env:TEMP = $here; Add-Type -TypeDefinition $cs -Language CSharp } finally { $env:TMP = $oldTmp; $env:TEMP = $oldTemp }
$header = 'machine_label,terminal_label,campaign,account,ticket,type,lots,symbol,open_time,open_price,initial_sl,initial_tp,last_sl,last_tp,initial_sl_points,flag_no_initial_tp,flag_wide_initial_sl,magic,comment,base_comment,mfe_points,mae_points,max_spread_points,last_seen,profit,swap,commission'
function New-OpenFixture([int]$Count, [int]$Hour, [string]$Account = '12345', [switch]$Legacy, [string]$Terminal = 'Terminal_A') {
    $stamp = '2026.12.15 {0:00}:12:03' -f $Hour; $rows = @($header)
    for ($i = 1; $i -le $Count; $i++) { $t = 300000 + $i; $rows += "HOME,$Terminal,study,$Account,$t,BUY,0.01,EURUSD,2026.12.14 02:13:14,1.1200,0.00,0.00,1.1,1.2,0,1,0,22,group,base,7.0,0.0,2.0,$stamp,1.23,0.00,-0.10" }
    if (!$Legacy) { $rows += "#END,rows,$Count,run,1797347614_$Account,written,$stamp" }
    return [string]::Join([Environment]::NewLine, $rows)
}
function Invoke-Select([hashtable]$Inputs) {
    [IsolatedOpenRecords.Builder]::Files.Clear(); [IsolatedOpenRecords.Builder]::Log.Clear()
    [string[]]$names = @($Inputs.Keys | Sort-Object); foreach ($f in $names) { [IsolatedOpenRecords.Builder]::Files[$f] = $Inputs[$f] }
    $null = [IsolatedOpenRecords.Builder]::SelectOpen($names)
    $out = New-Object System.Collections.ArrayList; foreach ($rec in [IsolatedOpenRecords.Builder]::OpenSelected) { [void]$out.Add($rec) }
    return ,$out   # the comma keeps a single record from being unrolled into its fields
}
$script:passed = 0
function Confirm-Case([bool]$Ok, [string]$Name) { if (!$Ok) { throw "FAIL $Name" }; $script:passed++; Write-Output "PASS $Name" }
$a = 'HOME_Terminal_A_12345_QuantV204_open_now.csv'; $c = 'HOME_Terminal_A_12345_QuantV211_open_now.csv'; $d = 'HOME_Terminal_B_45678_QuantV211_open_now.csv'; $old = 'HOME_Terminal_A_12345_QuantV2_open_now.csv'
# a flat account: one record, an explicit zero
$r = Invoke-Select @{ $c = (New-OpenFixture 0 12) }
Confirm-Case ($r.Count -eq 1 -and $r[0][0] -eq '12345' -and $r[0][1] -eq 'HOME' -and $r[0][2] -eq 'Terminal_A' -and $r[0][3] -eq $c -and $r[0][4] -eq '211' -and $r[0][5] -eq '1797347614_12345' -and $r[0][6] -eq '2026.12.15 12:12:03' -and $r[0][7] -eq '0' -and $r[0][8] -eq '1') 'F1 a valid flat snapshot is recorded with account, machine, terminal, file, collector tag, run id, written time, zero rows and its trailer'
# T40: 18 stale rows from an older collector file, a newer valid flat file: the flat one is selected, the old rows are not recorded
$r = Invoke-Select @{ $a = (New-OpenFixture 18 10); $c = (New-OpenFixture 0 12) }
Confirm-Case ($r.Count -eq 1 -and $r[0][3] -eq $c -and $r[0][7] -eq '0') 'F2 a newer valid flat file is selected over 18 older rows: ONE record, zero rows, naming the flat file'
# positions
$r = Invoke-Select @{ $a = (New-OpenFixture 3 11) }
Confirm-Case ($r.Count -eq 1 -and $r[0][7] -eq '3' -and $r[0][8] -eq '1') 'F3 an account with positions is recorded with its row count'
# two accounts: neither record erases the other
$r = Invoke-Select @{ $c = (New-OpenFixture 0 12); $d = (New-OpenFixture 2 13 '45678' -Terminal 'Terminal_B') }
Confirm-Case ($r.Count -eq 2 -and (($r | ForEach-Object { $_[0] + ':' + $_[7] }) -join ',') -eq '12345:0,45678:2' -and $r[1][2] -eq 'Terminal_B') 'F4 two accounts give two records (flat and with positions), in account order'
# legacy: no trailer, no run id, written = the newest last_seen
$r = Invoke-Select @{ $old = (New-OpenFixture 2 8 -Legacy) }
Confirm-Case ($r.Count -eq 1 -and $r[0][8] -eq '0' -and $r[0][5] -eq '' -and $r[0][6] -eq '2026.12.15 08:12:03') 'F5 a snapshot of an older collector (no #END) is recorded as such: no run id, trailer false, time = newest last_seen'
# rejected input: the previous records are cleared and nothing is half published
$null = Invoke-Select @{ $c = (New-OpenFixture 0 12) }
$failed = $false; try { $null = Invoke-Select @{ $c = (New-OpenFixture 0 12).Replace('rows,0', 'rows,2') } } catch { $failed = $true }
Confirm-Case ($failed -and [IsolatedOpenRecords.Builder]::OpenSelected.Count -eq 0) 'F6 a rejected snapshot stops the selection and leaves no record behind'
$failed = $false; try { $null = Invoke-Select @{ ('HOME_Terminal_A_12345_QuantV210_open_now.csv') = (New-OpenFixture 0 12); $c = (New-OpenFixture 1 12) } } catch { $failed = $true }
Confirm-Case $failed 'F7 two different newest snapshots with the same written time are a conflict (no record, no publication)'
# the manifest block the builder runs, evaluated against the isolated type
$ps0 = $raw.IndexOf('# AutoRoster (private staging): the open snapshot the build SELECTED', [StringComparison]::Ordinal); $ps1 = $raw.IndexOf('$json = $manifest | ConvertTo-Json', $ps0, [StringComparison]::Ordinal)
if ($ps0 -lt 0 -or $ps1 -lt 0) { throw 'the manifest block was not found in the builder' }
$block = $raw.Substring($ps0, $ps1 - $ps0).Replace('Mt4DashV2.Builder', 'IsolatedOpenRecords.Builder')
$null = Invoke-Select @{ $c = (New-OpenFixture 0 12); $d = (New-OpenFixture 2 13 '45678' -Terminal 'Terminal_B') }
$manifest = [ordered]@{ trades = 1 }; $rosterBlock = $null; Invoke-Expression $block
Confirm-Case (!$manifest.Contains('open')) 'M1 the switch is off: the manifest is not touched'
$manifest = [ordered]@{ trades = 1 }; $rosterBlock = [ordered]@{ schema = 'x' }; Invoke-Expression $block
$j = ConvertTo-Json -InputObject $manifest -Depth 4 | ConvertFrom-Json
Confirm-Case ($j.open.schema -eq 'mt4.open.selection.v1' -and $j.open.accounts -eq 2 -and $j.open.flat -eq 1 -and $j.open.records[0].status -eq 'flat' -and $j.open.records[1].status -eq 'positions' -and $j.open.records[0].runId -eq '1797347614_12345' -and $j.open.records[0].trailer -eq $true) 'M2 the manifest names every selected snapshot with its status (flat / positions), run id and trailer, and counts the flat accounts'
Write-Output "PASS $script:passed checks. PowerShell $($PSVersionTable.PSVersion). No production I/O."
