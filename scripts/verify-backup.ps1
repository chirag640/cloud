param(
  [Parameter(Mandatory = $true)]
  [string]$BackupPath
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

. "$PSScriptRoot\_homevault.ps1"

$projectRoot = Get-HomeVaultProjectRoot
$backupRoot = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($BackupPath)

if (-not (Test-Path -LiteralPath $backupRoot)) {
  throw "Backup path does not exist: $backupRoot"
}

$manifestPath = Join-Path $backupRoot 'manifest.json'
$metadataPath = Join-Path $backupRoot 'metadata.json'
if (-not (Test-Path -LiteralPath $manifestPath)) {
  throw "Missing manifest: $manifestPath"
}
if (-not (Test-Path -LiteralPath $metadataPath)) {
  throw "Missing metadata: $metadataPath"
}

$manifest = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
if ($manifest.format -ne 'homevault-manifest-v1') {
  throw "Unsupported manifest format: $($manifest.format)"
}

$missing = @()
$corrupt = @()
foreach ($entry in @($manifest.files)) {
  $relativePath = ([string]$entry.path).Replace('/', '\')
  $filePath = Join-Path $backupRoot $relativePath
  if (-not (Test-Path -LiteralPath $filePath)) {
    $missing += $entry.path
    continue
  }

  $item = Get-Item -LiteralPath $filePath
  $hash = Get-FileHash -LiteralPath $filePath -Algorithm SHA256
  if ($item.Length -ne [int64]$entry.size -or $hash.Hash.ToLowerInvariant() -ne [string]$entry.sha256) {
    $corrupt += $entry.path
  }
}

if ($missing.Count -gt 0 -or $corrupt.Count -gt 0) {
  Write-Host 'Missing files:'
  $missing | ForEach-Object { Write-Host "  $_" }
  Write-Host 'Corrupt files:'
  $corrupt | ForEach-Object { Write-Host "  $_" }
  throw 'Backup checksum verification failed.'
}

$databasePath = Join-Path $backupRoot 'database\homevault.db'
if (-not (Test-Path -LiteralPath $databasePath)) {
  throw "Backup database is missing: $databasePath"
}

$integrityScript = Join-Path $projectRoot 'apps\backend\dist\database\checkIntegrity.js'
if (-not (Test-Path -LiteralPath $integrityScript)) {
  Push-Location $projectRoot
  try {
    & npm.cmd run build
    if ($LASTEXITCODE -ne 0) { throw 'Backend build failed; cannot run SQLite integrity check.' }
  } finally {
    Pop-Location
  }
}

& node $integrityScript $databasePath
if ($LASTEXITCODE -ne 0) {
  throw 'SQLite integrity check failed.'
}

Write-Host "Backup verified: $backupRoot"
Write-Host "Files checked: $(@($manifest.files).Count)"
