param([switch]$Install)
$ErrorActionPreference = 'Stop'
$secretPath = Join-Path $PSScriptRoot 'viewer.dpapi'
if ($Install) {
    $secret = Read-Host 'Credencial somente leitura (armazenamento protegido do Windows)' -AsSecureString
    $secret | ConvertFrom-SecureString | Set-Content -LiteralPath $secretPath
    Write-Output 'Credencial de leitura protegida para este usuário do Windows.'
    exit
}
$secret = (Get-Content -LiteralPath $secretPath -Raw).Trim() | ConvertTo-SecureString
$token = [System.Net.NetworkCredential]::new('', $secret).Password
try {
    $response = Invoke-WebRequest -Uri 'https://openlifter-placar-live.spunky-rat-8474.chatgpt.site/api/state' -Headers @{Authorization="Bearer $token"} -TimeoutSec 20
} finally { $token = $null; $secret.Dispose() }
if ($response.StatusCode -ne 200) { throw "Placar ainda sem dados: HTTP $($response.StatusCode)" }
$snapshot = $response.Content | ConvertFrom-Json
if (-not $snapshot.state.registration.entries.Count) { throw 'Snapshot vazio; não alterar a planilha.' }
$snapshotPath = Join-Path $PSScriptRoot 'received.json'
$temporaryPath = Join-Path $PSScriptRoot 'received.tmp'
$response.Content | Set-Content -LiteralPath $temporaryPath -Encoding utf8
Move-Item -LiteralPath $temporaryPath -Destination $snapshotPath -Force
$checkpointPath = Join-Path $PSScriptRoot 'checkpoint.json'
$checkpoint = if (Test-Path -LiteralPath $checkpointPath) { Get-Content -LiteralPath $checkpointPath -Raw | ConvertFrom-Json } else { $null }
$unchanged = $checkpoint -and $checkpoint.hash -eq $snapshot.hash
$summary = [ordered]@{revision=$snapshot.revision;hash=$snapshot.hash;receivedAtUtc=$snapshot.receivedAtUtc;unchanged=[bool]$unchanged;athletes=$snapshot.state.registration.entries.Count;groups=@($snapshot.state.registration.entries | Group-Object flight | Select-Object Name,Count)}
if (-not $unchanged) {
    $summary.entries = @($snapshot.state.registration.entries | Select-Object id,name,sex,lot,flight,age,bodyweightKg,squatKg,squatStatus,benchKg,benchStatus,deadliftKg,deadliftStatus)
}
$summary | ConvertTo-Json -Depth 8 -Compress
