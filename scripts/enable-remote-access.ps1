Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

. "$PSScriptRoot\_homevault.ps1"

$projectRoot = Get-HomeVaultProjectRoot
$envValues = Read-HomeVaultEnv -ProjectRoot $projectRoot
$port = [int]$envValues['PORT']

if ($envValues['HOST'] -ne '127.0.0.1') {
  throw 'Refusing remote access because HomeVault is not configured for HOST=127.0.0.1.'
}
if ($port -ne 5050) {
  throw 'Refusing remote access because HomeVault is not configured for PORT=5050.'
}

if (-not (Test-CloudflaredInstalled)) {
  throw 'Cloudflare Tunnel (cloudflared.exe) is not installed or not on PATH. Download from https://github.com/cloudflare/cloudflared/releases'
}

if (-not (Test-HomeVaultLocalHealth -Port $port)) {
  throw "HomeVault is not reachable at http://127.0.0.1:$port. Start HomeVault first."
}

$cloudflaredExe = Get-CloudflaredExe
$logDir = Get-HomeVaultLogDirectory -EnvValues $envValues
if (-not (Test-Path -LiteralPath $logDir)) {
  New-Item -ItemType Directory -Path $logDir | Out-Null
}
$logFile = Join-Path $logDir 'cloudflared.log'

Write-Host "Enabling Cloudflare Tunnel for HomeVault on localhost port $port..."

# Stop any previous cloudflared processes
Get-Process -Name 'cloudflared' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue

# Start cloudflared background process
$process = Start-Process -FilePath $cloudflaredExe -ArgumentList "tunnel", "--url", "http://127.0.0.1:$port" -RedirectStandardError $logFile -PassThru -NoNewWindow

Start-Sleep -Seconds 3

$tunnelUrl = $null
if (Test-Path -LiteralPath $logFile) {
  $logContent = Get-Content -LiteralPath $logFile -Raw -ErrorAction SilentlyContinue
  $match = [regex]::Match($logContent, 'https://[a-zA-Z0-9-]+\.trycloudflare\.com')
  if ($match.Success) {
    $tunnelUrl = $match.Value
  }
}

Write-Host ''
Write-Host 'Cloudflare Tunnel is enabled for HomeVault.'
if ($tunnelUrl) {
  Write-Host "Public Secure HTTPS URL: $tunnelUrl"
  Write-Host 'Open this link on your iPhone, Android, or any device anywhere in the world!'
} else {
  Write-Host "Tunnel process started (PID: $($process.Id)). Log file: $logFile"
  Write-Host 'Check log file or run .\scripts\remote-access-status.ps1 for the URL.'
}

