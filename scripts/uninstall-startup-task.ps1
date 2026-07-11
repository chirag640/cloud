Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

. "$PSScriptRoot\_homevault.ps1"

Assert-HomeVaultAdmin

$task = Get-ScheduledTask -TaskName $script:HomeVaultTaskName -ErrorAction SilentlyContinue
if (-not $task) {
  Write-Host "Scheduled task not found: $script:HomeVaultTaskName"
  exit 0
}

Unregister-ScheduledTask -TaskName $script:HomeVaultTaskName -Confirm:$false
Write-Host "Removed scheduled task: $script:HomeVaultTaskName"
