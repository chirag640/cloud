Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

. "$PSScriptRoot\_homevault.ps1"

$projectRoot = Get-HomeVaultProjectRoot
$envValues = Read-HomeVaultEnv -ProjectRoot $projectRoot
$port = [int]$envValues['PORT']

Write-HomeVaultSection 'HomeVault Remote Access Status'
Write-Host "Local backend expected: 127.0.0.1:$port"
Write-Host "HomeVault local health: $(if (Test-HomeVaultLocalHealth -Port $port) { 'running' } else { 'down' })"

if (-not (Test-CloudflaredInstalled)) {
  Write-Host 'Cloudflare Tunnel installed: no'
  Write-Host 'Tunnel running: no'
  exit 0
}

Write-Host 'Cloudflare Tunnel installed: yes'

$processes = Get-Process -Name 'cloudflared' -ErrorAction SilentlyContinue
$isRunning = $null -ne $processes
Write-Host "Tunnel running: $(if ($isRunning) { 'yes' } else { 'no' })"

$tunnelUrl = $null
$logDir = Get-HomeVaultLogDirectory -EnvValues $envValues
$logFile = Join-Path $logDir 'cloudflared.log'
if (Test-Path -LiteralPath $logFile) {
  $logContent = Get-Content -LiteralPath $logFile -Raw -ErrorAction SilentlyContinue
  $match = [regex]::Match($logContent, 'https://[a-zA-Z0-9-]+\.trycloudflare\.com')
  if ($match.Success) {
    $tunnelUrl = $match.Value
  }
}

if ($tunnelUrl) {
  Write-Host "Public Secure HTTPS URL: $tunnelUrl"
}

