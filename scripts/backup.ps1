param(
  [Parameter(Mandatory = $true)]
  [string]$Destination,

  [int]$RetentionDays = 0
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

. "$PSScriptRoot\_homevault.ps1"

function Write-BackupLog {
  param(
    [string]$Message,
    [string]$LogPath
  )

  $line = "[$((Get-Date).ToString('o'))] $Message"
  Write-Host $line
  Add-Content -LiteralPath $LogPath -Value $line
}

function Get-DirectorySizeBytes {
  param([string]$Path)

  if (-not (Test-Path -LiteralPath $Path)) {
    return 0
  }

  $sum = Get-ChildItem -LiteralPath $Path -Recurse -File -Force -ErrorAction SilentlyContinue |
    Measure-Object -Property Length -Sum

  if ($null -eq $sum.Sum) {
    return 0
  }

  return [int64]$sum.Sum
}

$projectRoot = Get-HomeVaultProjectRoot
$envValues = Read-HomeVaultEnv -ProjectRoot $projectRoot
$dataRoot = $envValues['DATA_ROOT']
$destinationPath = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Destination)

Ensure-HomeVaultDataDirectories -EnvValues $envValues
if (-not (Test-Path -LiteralPath $destinationPath)) {
  New-Item -ItemType Directory -Path $destinationPath | Out-Null
}

$sourceBytes = Get-DirectorySizeBytes -Path $dataRoot
$destinationItem = Get-Item -LiteralPath $destinationPath
$destinationDrive = Get-PSDrive -Name $destinationItem.PSDrive.Name
if ($destinationDrive.Free -lt [int64]($sourceBytes * 1.1)) {
  throw "Destination does not have enough free space. Need about $([math]::Ceiling($sourceBytes * 1.1 / 1GB)) GB."
}

$dataDrive = (Get-Item -LiteralPath $dataRoot).PSDrive.Name
if ($destinationItem.PSDrive.Name -eq $dataDrive) {
  Write-Warning 'Backup destination is on the same drive as DATA_ROOT. Use an external physical drive for real backups.'
}

$startedAt = (Get-Date).ToString('o')
$backupName = "HomeVault-Backup-$((Get-Date).ToString('yyyyMMdd-HHmmss'))"
$backupRoot = Join-Path $destinationPath $backupName
New-Item -ItemType Directory -Path $backupRoot | Out-Null
$logPath = Join-Path $backupRoot 'backup.log'
New-Item -ItemType File -Path $logPath | Out-Null
$manifestSha256 = ''

$wasRunning = (Get-HomeVaultProcess -ProjectRoot $projectRoot).Count -gt 0
if ($wasRunning) {
  Write-BackupLog -Message 'Stopping HomeVault before backup to quiesce SQLite writes.' -LogPath $logPath
  & "$PSScriptRoot\stop.ps1"
}

try {
  foreach ($name in @('storage', 'database', 'config', 'logs')) {
    $source = Join-Path $dataRoot $name
    $target = Join-Path $backupRoot $name
    if (Test-Path -LiteralPath $source) {
      Write-BackupLog -Message "Copying $source" -LogPath $logPath
      Copy-Item -LiteralPath $source -Destination $target -Recurse -Force
    }
  }

  $envPath = Get-HomeVaultEnvPath -ProjectRoot $projectRoot
  if (Test-Path -LiteralPath $envPath) {
    $safeEnv = Get-Content -LiteralPath $envPath |
      Where-Object { $_ -notmatch '^\s*SESSION_SECRET\s*=' }
    Set-Content -LiteralPath (Join-Path $backupRoot 'env.safe.txt') -Value $safeEnv -Encoding UTF8
  }

  $metadata = [pscustomobject]@{
    format = 'homevault-backup-v1'
    createdAt = $startedAt
    sourceDataRoot = $dataRoot
    databasePath = $envValues['DATABASE_PATH']
  }
  $metadata | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $backupRoot 'metadata.json') -Encoding UTF8

  Write-BackupLog -Message 'Generating checksum manifest.' -LogPath $logPath
  $manifestFiles = Get-ChildItem -LiteralPath $backupRoot -Recurse -File -Force |
    Where-Object { $_.Name -notin @('manifest.json', 'backup.log') } |
    ForEach-Object {
      $relative = $_.FullName.Substring($backupRoot.Length + 1).Replace('\', '/')
      $hash = Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256
      [pscustomobject]@{
        path = $relative
        size = $_.Length
        sha256 = $hash.Hash.ToLowerInvariant()
      }
    }

  $manifest = [pscustomobject]@{
    format = 'homevault-manifest-v1'
    createdAt = (Get-Date).ToString('o')
    files = @($manifestFiles)
  }
  $manifestPath = Join-Path $backupRoot 'manifest.json'
  $manifest | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $manifestPath -Encoding UTF8
  $manifestSha256 = (Get-FileHash -LiteralPath $manifestPath -Algorithm SHA256).Hash.ToLowerInvariant()

  if ($RetentionDays -gt 0) {
    Write-BackupLog -Message "RetentionDays was supplied as $RetentionDays, but automatic deletion is intentionally not implemented yet. No old backups were deleted." -LogPath $logPath
  }

  $completedAt = (Get-Date).ToString('o')
  Write-BackupLog -Message "Backup complete: $backupRoot" -LogPath $logPath
  try {
    Invoke-HomeVaultBackupRecord -DestinationPath $destinationPath -BackupPath $backupRoot -Status 'completed' -ManifestSha256 $manifestSha256 -StartedAt $startedAt -CompletedAt $completedAt -LogPath $logPath
  } catch {
    Write-Warning "Backup created, but history recording failed: $($_.Exception.Message)"
  }
} catch {
  $completedAt = (Get-Date).ToString('o')
  try {
    Invoke-HomeVaultBackupRecord -DestinationPath $destinationPath -BackupPath $backupRoot -Status 'failed' -ManifestSha256 $manifestSha256 -StartedAt $startedAt -CompletedAt $completedAt -ErrorCode 'BACKUP_FAILED' -LogPath $logPath
  } catch {
    Write-Warning "Backup failed, and history recording also failed: $($_.Exception.Message)"
  }
  throw
} finally {
  if ($wasRunning) {
    Write-BackupLog -Message 'Restarting HomeVault after backup.' -LogPath $logPath
    & "$PSScriptRoot\start.ps1"
  }
}

Write-Host "Backup created at $backupRoot"
