Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

. "$PSScriptRoot\_homevault.ps1"

$installDir = Join-Path $env:LOCALAPPDATA 'homevault\cloudflared'
$installPath = Join-Path $installDir 'cloudflared.exe'
$downloadUrl = 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe'

Write-HomeVaultSection 'Cloudflare Tunnel Installer'

if (Test-CloudflaredInstalled) {
  $existing = Get-CloudflaredExe
  Write-Host "cloudflared is already installed at: $existing"
  Write-Host 'Nothing to do.'
  exit 0
}

Write-Host 'cloudflared not found. Downloading from Cloudflare GitHub releases...'
Write-Host "  URL  : $downloadUrl"
Write-Host "  Dest : $installPath"
Write-Host ''

if (-not (Test-Path -LiteralPath $installDir)) {
  New-Item -ItemType Directory -Path $installDir -Force | Out-Null
}

$webClient = [System.Net.WebClient]::new()
try {
  $webClient.DownloadFile($downloadUrl, $installPath)
} finally {
  $webClient.Dispose()
}

if (-not (Test-Path -LiteralPath $installPath)) {
  throw 'Download failed: cloudflared.exe was not created.'
}

$version = & $installPath --version 2>&1
Write-Host "Downloaded: $version"
Write-Host ''
Write-Host 'cloudflared installed successfully.'
Write-Host "Location: $installPath"
Write-Host ''
Write-Host 'Enable secure remote access with:'
Write-Host '  .\scripts\enable-remote-access.ps1'
