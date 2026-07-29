  param(
  [Parameter(Mandatory = $true)]
  [string]$BackupPath
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

. "$PSScriptRoot\_homevault.ps1"

$projectRoot = Get-HomeVaultProjectRoot
$backupRoot = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($BackupPath)
$destinationPath = Split-Path -Parent $backupRoot
$manifestSha256 = ''

function Write-BackupVerificationRecord {
  param(
    [Parameter(Mandatory = $true)]
    [ValidateSet('verified', 'failed')]
    [string]$Status,

    [string]$ErrorCode = '',
    [string]$VerifiedAt = ''
  )

  try {
    Invoke-HomeVaultBackupRecord -DestinationPath $destinationPath -BackupPath $backupRoot -Status $Status -ManifestSha256 $manifestSha256 -VerifiedAt $VerifiedAt -ErrorCode $ErrorCode
  } catch {
    Write-Warning "Backup verification finished, but history recording failed: $($_.Exception.Message)"
  }
}

if (-not (Test-Path -LiteralPath $backupRoot)) {
  throw "Backup path does not exist: $backupRoot"
}

$manifestPath = Join-Path $backupRoot 'manifest.json'
$metadataPath = Join-Path $backupRoot 'metadata.json'
if (-not (Test-Path -LiteralPath $manifestPath)) {
  Write-BackupVerificationRecord -Status 'failed' -ErrorCode 'MISSING_MANIFEST'
  throw "Missing manifest: $manifestPath"
}
if (-not (Test-Path -LiteralPath $metadataPath)) {
  Write-BackupVerificationRecord -Status 'failed' -ErrorCode 'MISSING_METADATA'
  throw "Missing metadata: $metadataPath"
}

$manifest = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
$manifestSha256 = (Get-FileHash -LiteralPath $manifestPath -Algorithm SHA256).Hash.ToLowerInvariant()
if ($manifest.format -ne 'homevault-manifest-v1') {
  Write-BackupVerificationRecord -Status 'failed' -ErrorCode 'UNSUPPORTED_MANIFEST'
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
  Write-BackupVerificationRecord -Status 'failed' -ErrorCode 'CHECKSUM_FAILED'
  throw 'Backup checksum verification failed.'
}

$databasePath = Join-Path $backupRoot 'database\homevault.db'
if (-not (Test-Path -LiteralPath $databasePath)) {
  Write-BackupVerificationRecord -Status 'failed' -ErrorCode 'MISSING_DATABASE'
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
  Write-BackupVerificationRecord -Status 'failed' -ErrorCode 'SQLITE_INTEGRITY_FAILED'
  throw 'SQLite integrity check failed.'
}

$verifiedAt = (Get-Date).ToString('o')
Write-BackupVerificationRecord -Status 'verified' -VerifiedAt $verifiedAt
Write-Host "Backup verified: $backupRoot"
Write-Host "Files checked: $(@($manifest.files).Count)"
