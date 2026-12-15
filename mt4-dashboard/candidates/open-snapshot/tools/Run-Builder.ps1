# Runs the C# of ONE builder script (old or staged) exactly as written, on one input tree, into one output directory. Nothing outside -Root (read) and -Out (write) is touched.
# The C# block of Build-DashboardData.ps1 is compiled unchanged (no Windows API is used by the parts exercised: BuildTrades, SelectOpen, BuildOpen); the file discovery mirrors the script:
# *_DetailedStatementLive.csv -> trades, *_open_now.csv -> open snapshots, both in the script's stable (ordinal) order. -Reverse enumerates the open files backwards.
#   pwsh -NoProfile -File Run-Builder.ps1 -Builder <Build-DashboardData.ps1> -Root <tree> -Out <dir> [-Reverse] [-Name label] [-NoTrades]
param([Parameter(Mandatory)][string]$Builder, [Parameter(Mandatory)][string]$Root, [Parameter(Mandatory)][string]$Out, [switch]$Reverse, [string]$Name = 'run', [switch]$NoTrades)
$ErrorActionPreference = 'Stop'
$raw = [IO.File]::ReadAllText($Builder)
$begin = "Add-Type -Language CSharp -TypeDefinition @'"
$a = $raw.IndexOf($begin, [StringComparison]::Ordinal); if ($a -lt 0) { throw 'C# block not found' }
$a = $raw.IndexOf("`n", $a) + 1
$b = $raw.IndexOf("`n'@", $a, [StringComparison]::Ordinal); if ($b -lt 0) { throw 'end of the C# block not found' }
Add-Type -TypeDefinition $raw.Substring($a, $b - $a) -Language CSharp
New-Item -ItemType Directory -Force -Path $Out | Out-Null
$tradeFiles = New-Object System.Collections.Generic.List[string]; $openFiles = New-Object System.Collections.Generic.List[string]
foreach ($f in [System.IO.Directory]::EnumerateFiles($Root, '*', [System.IO.SearchOption]::AllDirectories)) {
  $n = [System.IO.Path]::GetFileName($f)
  if ($n -like '*_DetailedStatementLive.csv') { $tradeFiles.Add($f) } elseif ($n -like '*_open_now.csv') { $openFiles.Add($f) }
}
$tradeFiles = @($tradeFiles | Sort-Object); $openFiles = @($openFiles | Sort-Object)
if ($Reverse) { [array]::Reverse($openFiles) }
$staged = $null -ne ([Mt4DashV2.Builder].GetMethod('SelectOpen'))
$res = [ordered]@{ name = $Name; builder = (Get-FileHash -Algorithm SHA256 -LiteralPath $Builder).Hash.ToLower(); staged = $staged; tradeInputs = $tradeFiles.Count; openInputs = $openFiles.Count; reversed = [bool]$Reverse; error = ''; total = 0; published = @() }
try {
  $sel = $null
  if ($staged) { $sel = [Mt4DashV2.Builder]::SelectOpen([string[]]$openFiles) }   # as in the script: before the first output is written
  $produced = New-Object System.Collections.Generic.List[string]
  if (-not $NoTrades -and $tradeFiles.Count) { $total = 0; $produced.AddRange([Mt4DashV2.Builder]::BuildTrades([string[]]$tradeFiles, $Out, 200000, [ref]$total)); $res.total = $total }
  if ($staged) { $produced.AddRange([Mt4DashV2.Builder]::BuildOpen($sel, $Out)) } else { $produced.AddRange([Mt4DashV2.Builder]::BuildOpen([string[]]$openFiles, $Out)) }
} catch { $res.error = $_.Exception.GetType().Name + ': ' + $_.Exception.Message; if ($_.Exception.InnerException) { $res.error += ' <- ' + $_.Exception.InnerException.Message } }
$res.log = @([Mt4DashV2.Builder]::Log)
$res.published = @(Get-ChildItem -LiteralPath $Out -File | Sort-Object Name | ForEach-Object { [ordered]@{ name = $_.Name; sha256 = (Get-FileHash -Algorithm SHA256 -LiteralPath $_.FullName).Hash.ToLower(); bytes = $_.Length } })
$res | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath (Join-Path $Out ('..' + [IO.Path]::DirectorySeparatorChar + $Name + '.run.json')) -Encoding UTF8
Write-Output ($Name + ': ' + $(if ($res.error) { 'STOPPED ' + $res.error } else { 'ok' }) + ' | published ' + $res.published.Count + ' file(s)')
