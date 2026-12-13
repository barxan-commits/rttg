param([string]$Path)
$enc = [Text.UTF8Encoding]::new($false)
$t = [IO.File]::ReadAllText($Path, $enc)
function Get-TextHash([string]$s) { $b = $enc.GetBytes($s); '{0}  ({1} bytes)' -f (-join ([Security.Cryptography.SHA256]::Create().ComputeHash($b) | ForEach-Object { $_.ToString('x2') })), $b.Length }
$main = $t.Split([string[]]@('<script id="mt4main">'), 2, [StringSplitOptions]::None)[1].Split([string[]]@('</script>'), 2, [StringSplitOptions]::None)[0]
$ros  = $t.Split([string[]]@('<script type="application/json" id="rosterData">'), 2, [StringSplitOptions]::None)[1].Split([string[]]@('</script>'), 2, [StringSplitOptions]::None)[0]
'file         ' + (Get-FileHash -Algorithm SHA256 -LiteralPath $Path).Hash.ToLower()
'main script  ' + (Get-TextHash $main)
'roster data  ' + (Get-TextHash $ros)
