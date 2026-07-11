Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

. "$PSScriptRoot\_homevault.ps1"

$projectRoot = Get-HomeVaultProjectRoot
$processes = @(Get-HomeVaultProcess -ProjectRoot $projectRoot)

if ($processes.Count -eq 0) {
  Write-Host 'No HomeVault production server process was found.'
  exit 0
}

foreach ($process in $processes) {
  Write-Host "Stopping HomeVault process $($process.ProcessId)"
  Stop-Process -Id $process.ProcessId -Force
}

Write-Host 'HomeVault stopped.'
