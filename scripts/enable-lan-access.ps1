# Enable HomeVault LAN Access for iPhone and Local Network Devices
# This script sets the current Wi-Fi connection to Private, creates the firewall rule, and sets up portproxy.

param(
  [switch]$Force
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

. "$PSScriptRoot\_homevault.ps1"

# Check administrator
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = [Security.Principal.WindowsPrincipal]::new($identity)
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  Write-Host "Requesting Administrator privileges..." -ForegroundColor Yellow
  Start-Process powershell.exe -Verb RunAs -ArgumentList "-NoExit -ExecutionPolicy Bypass -File `"$PSCommandPath`""
  exit 0
}

Write-Host "=== HomeVault iPhone / LAN Setup ===" -ForegroundColor Cyan

# 1. Check and set Wi-Fi network profile to Private
$wifiProfile = Get-NetConnectionProfile -InterfaceAlias "Wi-Fi" -ErrorAction SilentlyContinue
if ($wifiProfile) {
  if ($wifiProfile.NetworkCategory -ne 'Private') {
    Write-Host "Switching Wi-Fi '$($wifiProfile.Name)' from $($wifiProfile.NetworkCategory) to Private..." -ForegroundColor Yellow
    Set-NetConnectionProfile -InterfaceIndex $wifiProfile.InterfaceIndex -NetworkCategory Private
    Write-Host "Wi-Fi '$($wifiProfile.Name)' is now set to Private." -ForegroundColor Green
  } else {
    Write-Host "Wi-Fi '$($wifiProfile.Name)' is already Private." -ForegroundColor Green
  }
}

# 2. Run create-firewall-rule.ps1
Write-Host "Updating Windows Firewall and Portproxy..." -ForegroundColor Cyan
& "$PSScriptRoot\create-firewall-rule.ps1"

# 3. Get current IP address
$activeIps = @(Get-NetIPAddress -AddressFamily IPv4 -InterfaceAlias "Wi-Fi" -ErrorAction SilentlyContinue |
  Where-Object { $_.IPAddress -notlike '127.*' -and $_.AddressState -eq 'Preferred' })

$ip = if ($activeIps.Count -gt 0) { $activeIps[0].IPAddress } else { "192.168.1.35" }

Write-Host ""
Write-Host "==========================================================" -ForegroundColor Green
Write-Host "  SUCCESS! HOMEVAULT IS READY FOR IPHONE" -ForegroundColor Green
Write-Host "==========================================================" -ForegroundColor Green
Write-Host ""
Write-Host "  On your iPhone Safari, open this exact URL:" -ForegroundColor White
Write-Host ""
Write-Host "      http://$($ip):5050" -ForegroundColor Yellow
Write-Host ""
Write-Host "  IMPORTANT:" -ForegroundColor Cyan
Write-Host "  1. You MUST include :5050 at the end (not just $ip)."
Write-Host "  2. Use http://, NOT https://"
Write-Host "  3. Make sure your iPhone is connected to Wi-Fi '$($wifiProfile.Name)'"
Write-Host ""
Write-Host "==========================================================" -ForegroundColor Green
Write-Host ""
