param(
  [Parameter(Mandatory = $true)]
  [string]$BackupPath,

  [string]$ConfirmPhrase = ''
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

. "$PSScriptRoot\_homevault.ps1"

$projectRoot = Get-HomeVaultProjectRoot
$envValues = Read-HomeVaultEnv -ProjectRoot $projectRoot
$dataRoot = $envValues['DATA_ROOT']
$backupRoot = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($BackupPath)
$timestamp = (Get-Date).ToString('yyyyMMdd-HHmmss')
$parent = Split-Path -Parent $dataRoot
if (-not $parent) {
  throw "Cannot determine parent directory for DATA_ROOT: $dataRoot"
}
$safetyBackup = Join-Path $parent "HomeVault-Safety-Before-Restore-$timestamp"

Write-Host 'Restore will replace HomeVault storage, database, config, and logs.'
Write-Host "Target DATA_ROOT: $dataRoot"
Write-Host "Backup source: $backupRoot"
Write-Host "Safety backup: $safetyBackup"
Write-Host 'Recovery method: stop HomeVault, move restored folders aside, then move the safety backup folders back into DATA_ROOT.'

if ($ConfirmPhrase -ne 'RESTORE HOMEVAULT') {
  $ConfirmPhrase = Read-Host "Type RESTORE HOMEVAULT to continue"
}
if ($ConfirmPhrase -ne 'RESTORE HOMEVAULT') {
  throw 'Restore cancelled.'
}

& "$PSScriptRoot\verify-backup.ps1" -BackupPath $backupRoot

$wasRunning = (Get-HomeVaultProcess -ProjectRoot $projectRoot).Count -gt 0
if ($wasRunning) {
  & "$PSScriptRoot\stop.ps1"
}

try {
  if (-not (Test-Path -LiteralPath $dataRoot)) {
    New-Item -ItemType Directory -Path $dataRoot | Out-Null
  }
  New-Item -ItemType Directory -Path $safetyBackup | Out-Null

  foreach ($name in @('storage', 'database', 'config', 'logs')) {
    $current = Join-Path $dataRoot $name
    if (Test-Path -LiteralPath $current) {
      Move-Item -LiteralPath $current -Destination (Join-Path $safetyBackup $name)
    }
  }

  foreach ($name in @('storage', 'database', 'config', 'logs')) {
    $source = Join-Path $backupRoot $name
    if (Test-Path -LiteralPath $source) {
      Copy-Item -LiteralPath $source -Destination (Join-Path $dataRoot $name) -Recurse -Force
    }
  }

  Ensure-HomeVaultDataDirectories -EnvValues $envValues
  Write-Host "Restore complete. Safety backup preserved at $safetyBackup"
} finally {
  if ($wasRunning) {
    & "$PSScriptRoot\start.ps1"
  }
}
