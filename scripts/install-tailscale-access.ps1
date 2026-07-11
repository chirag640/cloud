Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

. "$PSScriptRoot\_homevault.ps1"

function Invoke-TailscaleCommand {
  param([string[]]$Arguments)

  $output = & tailscale @Arguments 2>&1
  return [pscustomobject]@{
    ExitCode = $LASTEXITCODE
    Output = ($output -join "`n")
  }
}

$projectRoot = Get-HomeVaultProjectRoot
$envValues = Read-HomeVaultEnv -ProjectRoot $projectRoot
$port = [int]$envValues['PORT']

Write-HomeVaultSection 'Tailscale Access Check'

if (-not (Get-Command tailscale -ErrorAction SilentlyContinue)) {
  Write-Host 'Tailscale is not installed or tailscale.exe is not on PATH.'
  Write-Host 'Install Tailscale for Windows, sign in to your tailnet, then rerun this script.'
  Write-Host 'Download: https://tailscale.com/download/windows'
  exit 1
}

$version = Invoke-TailscaleCommand -Arguments @('version')
if ($version.ExitCode -ne 0) {
  throw "Tailscale did not respond: $($version.Output)"
}
Write-Host 'Tailscale CLI detected.'

$status = Invoke-TailscaleCommand -Arguments @('status', '--json')
if ($status.ExitCode -ne 0 -or $status.Output -notmatch '"BackendState"\s*:\s*"Running"') {
  throw 'This device is not connected to a tailnet. Open Tailscale and sign in first.'
}
Write-Host 'Tailnet connection detected.'

if (-not (Test-HomeVaultLocalHealth -Port $port)) {
  throw "HomeVault is not reachable at http://127.0.0.1:$port. Start HomeVault first."
}
Write-Host "HomeVault is running on 127.0.0.1:$port."

Write-Host ''
Write-Host 'Ready. Enable private remote access with:'
Write-Host '  .\scripts\enable-remote-access.ps1'
Write-Host ''
Write-Host 'This setup stores no Tailscale passwords or authentication tokens and does not enable Funnel.'
