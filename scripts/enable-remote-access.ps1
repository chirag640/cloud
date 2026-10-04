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
  Write-Host 'cloudflared not found. Running installer to download it automatically...'
  Write-Host ''
  & "$PSScriptRoot\install-cloudflared-access.ps1"
  if ($LASTEXITCODE -ne 0) {
    throw 'cloudflared installation failed. See output above.'
  }
  # Re-check after install
  if (-not (Test-CloudflaredInstalled)) {
    throw 'cloudflared still not found after install. Check the error above.'
  }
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

# Start cloudflared background process with http2 protocol for maximum ISP compatibility
$process = Start-Process -FilePath $cloudflaredExe -ArgumentList "tunnel", "--protocol", "http2", "--url", "http://127.0.0.1:$port" -RedirectStandardError $logFile -PassThru -NoNewWindow

Write-Host 'Waiting for Cloudflare to establish a tunnel (up to 20s)...'

$tunnelUrl = $null
$deadline = (Get-Date).AddSeconds(20)
while ((Get-Date) -lt $deadline) {
  Start-Sleep -Seconds 2
  if (Test-Path -LiteralPath $logFile) {
    $logContent = Get-Content -LiteralPath $logFile -Raw -ErrorAction SilentlyContinue
    $match = [regex]::Match($logContent, 'https://[a-zA-Z0-9-]+\.trycloudflare\.com')
    if ($match.Success) {
      $tunnelUrl = $match.Value
      break
    }
  }
}

Write-Host ''
if ($tunnelUrl) {
  Write-Host 'Cloudflare Tunnel process started.'
  Write-Host "Assigned Tunnel URL: $tunnelUrl"
  Write-Host 'Verifying global DNS propagation & HTTPS connectivity (up to 30s)...'

  $tunnelReady = $false
  $verifyDeadline = (Get-Date).AddSeconds(30)
  while ((Get-Date) -lt $verifyDeadline) {
    try {
      $response = Invoke-WebRequest -Uri $tunnelUrl -UseBasicParsing -TimeoutSec 5 -ErrorAction Stop
      if ($response.StatusCode -ge 200 -and $response.StatusCode -lt 500) {
        $tunnelReady = $true
        break
      }
    } catch {
      # DNS propagation or connection setup in progress
    }
    Start-Sleep -Seconds 2
  }

  Write-Host ''
  if ($tunnelReady) {
    Write-Host 'Cloudflare Tunnel is ACTIVE and VERIFIED READY.'
    Write-Host "Public Secure HTTPS URL: $tunnelUrl"
    Write-Host 'Open this link on your iPhone, Android, or any device anywhere in the world!'
  } else {
    Write-Host "Public Secure HTTPS URL: $tunnelUrl"
    Write-Host 'Notice: Cloudflare DNS is taking a few extra seconds to propagate globally.'
    Write-Host 'Please wait 10-15 seconds before opening the link in your browser.'
  }
} else {
  Write-Host "Tunnel process started (PID: $($process.Id)). Log file: $logFile"
  Write-Host 'URL not yet visible — run .\scripts\remote-access-status.ps1 in a few seconds for the URL.'
}
