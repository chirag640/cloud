Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

. "$PSScriptRoot\_homevault.ps1"

$projectRoot = Get-HomeVaultProjectRoot
$envValues = Read-HomeVaultEnv -ProjectRoot $projectRoot
$port = [int]$envValues['PORT']

Write-HomeVaultSection 'Cloudflare Tunnel Access Check'

if (-not (Test-CloudflaredInstalled)) {
  Write-Host 'Cloudflare Tunnel (cloudflared.exe) is not installed or not on PATH.'
  Write-Host 'Download cloudflared from: https://github.com/cloudflare/cloudflared/releases'
  Write-Host 'Place cloudflared.exe in C:\Program Files\cloudflared\ or add it to PATH.'
  exit 1
}

Write-Host 'Cloudflare Tunnel CLI detected.'

if (-not (Test-HomeVaultLocalHealth -Port $port)) {
  throw "HomeVault is not reachable at http://127.0.0.1:$port. Start HomeVault first."
}
Write-Host "HomeVault is running on 127.0.0.1:$port."

Write-Host ''
Write-Host 'Ready. Enable secure remote access with:'
Write-Host '  .\scripts\enable-remote-access.ps1'
Write-Host ''
