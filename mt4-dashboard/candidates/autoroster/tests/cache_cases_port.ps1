# PORT of tests/audit/cache_cases.ps1 (unchanged original next to it): the three paths written as "$root\..." strings are written with Join-Path, so that the same steps run on Linux/macOS PowerShell too.
# Nothing else is changed. usage: pwsh -NoProfile -File cache_cases_port.ps1 -Candidate <candidate folder that holds producer/Export-SavedRoster.ps1 and producer/Export-SavedRoster.codex-1.1.ps1>
param([Parameter(Mandatory=$true)][string]$Candidate)
# Offline synthetic cache regression checks. The EX4 below is an inert byte fixture.
$ErrorActionPreference='Stop'
$lab=Join-Path $PSScriptRoot 'scratch'
$fixture=Join-Path $lab ('synthetic_'+[guid]::NewGuid().ToString('N').Substring(0,6))
$root=Join-Path $fixture 'mock'
$dest=Join-Path $fixture 'stage'
$charts=Join-Path $root 'profiles\Default'
$reports=Join-Path $root 'MQL4\Files\GPT_REPORTS'
$bin=Join-Path $root 'MQL4\Experts'
$export=Join-Path $Candidate 'producer\Export-SavedRoster.ps1'
$old=Join-Path $Candidate 'producer\Export-SavedRoster.codex-1.1.ps1'
$map=Join-Path $fixture 'fixture.txt'
$params=@{ DataDirectory=$root; StageDirectory=$dest; PrivateDemoStaging=$true; Terminal='Terminal_7'; MachineId='LAB'; Account='100001'; Server='Example-Demo' }
function Get-TestLatest { $f=Get-ChildItem -LiteralPath $params.StageDirectory -Filter '*.snapshot.json'|Sort-Object Name|Select-Object -Last 1; ConvertFrom-Json -InputObject ([IO.File]::ReadAllText($f.FullName)) }
function New-TestChart([string]$Name,[string]$Expert,[string[]]$Inputs) {
    $lines=@('<chart>','symbol=XAUUSD','period=5','<window>','</window>','<expert>',"name=$Expert",'flags=279','window_num=0','<inputs>')+$Inputs+@('</inputs>','</expert>','</chart>')
    [IO.File]::WriteAllLines((Join-Path $charts "$Name.chr"),[string[]]$lines,[Text.Encoding]::ASCII)
}
foreach($path in $dest,$reports,$charts,$bin){$null=New-Item -ItemType Directory -Path $path}
[IO.File]::WriteAllText((Join-Path $root 'profiles\lastprofile.ini'),'Default',[Text.Encoding]::Unicode)
[IO.File]::WriteAllLines((Join-Path $reports 'demo_collector_status.txt'),@('Terminal: Terminal_7','Account: 100001','Server: Example-Demo'))
New-TestChart 'chart01' 'ZUPPER_Master' @('ExpertMagicNumber=600','EnableEntries=true')
New-TestChart 'chart02' 'Example_Matrix_Controller' @('EnableEntries=true')
$ex4=Join-Path $bin 'Example_Matrix_Controller.ex4'
[IO.File]::WriteAllBytes($ex4,[byte[]](1..30))
$oldSha=(Get-FileHash $ex4).Hash.ToLowerInvariant()
$tm=[IO.File]::GetLastWriteTimeUtc($ex4)
[IO.File]::WriteAllText($map,"100001 | Example_Matrix_Controller | $oldSha | 701,702")
$null=& $old @params
$prior=(Get-TestLatest).rows[0].role
$params.ControllerMapFile=$map
$warm=& $export @params
$after=(Get-TestLatest).rows[0].role
$cold=& $export @params -FullCheck
$full=(Get-TestLatest).rows[0].role
$beforeN=(Get-TestLatest).rows.Count
[IO.File]::WriteAllBytes($ex4,[byte[]](31..60))
[IO.File]::SetLastWriteTimeUtc($ex4,$tm)
$newSha=(Get-FileHash $ex4).Hash.ToLowerInvariant()
$swap=& $export @params -FullCheck
$afterN=(Get-TestLatest).rows.Count
$staleSha=(Get-TestLatest).rows[1].binary_sha256
$params.StageDirectory=Join-Path $fixture 'fresh'
$null=New-Item -ItemType Directory -Path $params.StageDirectory
$null=& $export @params -FullCheck
$fresh=(Get-TestLatest).rows[1]
$case=[ordered]@{ps=$PSVersionTable.PSVersion.ToString();oldRole=$prior;afterUpgrade=$after;afterForcedScan=$full;upgradeRowsParsed=$warm.parsed;priorRows=$beforeN;postSwapRows=$afterN;differentBinary=($oldSha -ne $newSha);fullScanDetectedChange=$swap.changed;fullScanUsesObsoleteHash=($staleSha -eq $oldSha);coldCacheFlags=$fresh.flags;coldCacheRows=(Get-TestLatest).rows.Count}
$case|ConvertTo-Json |Set-Content -LiteralPath (Join-Path $PSScriptRoot 'cache_cases.json') -Encoding utf8
$case|ConvertTo-Json -Compress


