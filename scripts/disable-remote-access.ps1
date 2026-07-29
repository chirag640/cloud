Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

. "$PSScriptRoot\_homevault.ps1"

$processes = Get-Process -Name 'cloudflared' -ErrorAction SilentlyContinue

if ($processes) {
  $processes | Stop-Process -Force
  Write-Host 'Disabled Cloudflare Tunnel for HomeVault.'
} else {
  Write-Host 'No active Cloudflare Tunnel process found.'
}
