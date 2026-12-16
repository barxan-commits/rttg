param([string]$Project,[string]$Out,[string]$Enroll,[string]$Started,[string]$Script)
. $Script
$r = Build-RosterSidecar -ProjectRoot $Project -OutDir $Out -EnrollFile $Enroll -Started ([datetime]::Parse($Started, [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::AssumeUniversal -bor [Globalization.DateTimeStyles]::AdjustToUniversal))
$r | ConvertTo-Json -Depth 6
