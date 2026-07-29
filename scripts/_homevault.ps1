Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$script:HomeVaultTaskName = 'HomeVault Server'
$script:HomeVaultFirewallRuleName = 'HomeVault LAN 5050 Private Only'
$script:HomeVaultLanRelayConfigName = 'lan-relay.json'

function Get-HomeVaultProjectRoot {
  return (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
}

function Get-HomeVaultEnvPath {
  param([string]$ProjectRoot = (Get-HomeVaultProjectRoot))
  return Join-Path $ProjectRoot '.env'
}

function Read-HomeVaultEnv {
  param([string]$ProjectRoot = (Get-HomeVaultProjectRoot))

  $envPath = Get-HomeVaultEnvPath -ProjectRoot $ProjectRoot
  $values = [ordered]@{}

  if (Test-Path -LiteralPath $envPath) {
    foreach ($line in Get-Content -LiteralPath $envPath) {
      $trimmed = $line.Trim()
      if ($trimmed.Length -eq 0 -or $trimmed.StartsWith('#')) {
        continue
      }

      $separator = $trimmed.IndexOf('=')
      if ($separator -le 0) {
        continue
      }

      $key = $trimmed.Substring(0, $separator).Trim()
      $value = $trimmed.Substring($separator + 1).Trim()
      if (($value.StartsWith('"') -and $value.EndsWith('"')) -or ($value.StartsWith("'") -and $value.EndsWith("'"))) {
        $value = $value.Substring(1, $value.Length - 2)
      }

      $values[$key] = $value
    }
  }

  if (-not $values.Contains('PORT')) { $values['PORT'] = '5050' }
  if (-not $values.Contains('HOST')) { $values['HOST'] = '127.0.0.1' }
  if (-not $values.Contains('DATA_ROOT')) { $values['DATA_ROOT'] = 'D:\PersonalServer' }
  if (-not $values.Contains('DATABASE_PATH')) { $values['DATABASE_PATH'] = (Join-Path $values['DATA_ROOT'] 'database\homevault.db') }
  if (-not $values.Contains('MAX_UPLOAD_SIZE_MB')) { $values['MAX_UPLOAD_SIZE_MB'] = '5120' }
  if (-not $values.Contains('RECYCLE_BIN_RETENTION_DAYS')) { $values['RECYCLE_BIN_RETENTION_DAYS'] = '30' }

  return $values
}

function New-HomeVaultSessionSecret {
  $bytes = New-Object byte[] 48
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  try {
    $rng.GetBytes($bytes)
  } finally {
    $rng.Dispose()
  }

  return [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_')
}

function Assert-HomeVaultNodeVersion {
  $node = Get-Command node -ErrorAction SilentlyContinue
  if (-not $node) {
    throw 'Node.js is not installed or node.exe is not on PATH. Install Node.js 22 LTS or newer.'
  }

  $versionText = (& node -p "process.versions.node").Trim()
  $version = [version]$versionText
  if ($version.Major -lt 22) {
    throw "HomeVault requires Node.js 22 or newer. Found Node.js $versionText."
  }

  Write-Host "Node.js $versionText detected."
}

function Assert-HomeVaultAdmin {
  $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
  $principal = [Security.Principal.WindowsPrincipal]::new($identity)
  if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    throw 'Run this script from an elevated PowerShell window.'
  }
}

function Ensure-HomeVaultDataDirectories {
  param([hashtable]$EnvValues)

  $dataRoot = $EnvValues['DATA_ROOT']
  $directories = @(
    $dataRoot,
    (Join-Path $dataRoot 'storage'),
    (Join-Path $dataRoot 'storage\originals'),
    (Join-Path $dataRoot 'storage\thumbnails'),
    (Join-Path $dataRoot 'storage\recycle-bin'),
    (Join-Path $dataRoot 'database'),
    (Join-Path $dataRoot 'backups'),
    (Join-Path $dataRoot 'logs'),
    (Join-Path $dataRoot 'config'),
    (Join-Path $dataRoot 'temp')
  )

  foreach ($directory in $directories) {
    if (-not (Test-Path -LiteralPath $directory)) {
      New-Item -ItemType Directory -Path $directory | Out-Null
    }
  }
}

function Test-HomeVaultLocalHealth {
  param(
    [int]$Port = 5050,
    [int]$TimeoutSeconds = 3
  )

  try {
    $response = Invoke-WebRequest -Uri "http://127.0.0.1:$Port/api/health" -UseBasicParsing -TimeoutSec $TimeoutSeconds
    return $response.StatusCode -ge 200 -and $response.StatusCode -lt 300
  } catch {
    return $false
  }
}

function Get-HomeVaultLanIPv4Address {
  $addresses = @()

  if (Get-Command Get-NetIPAddress -ErrorAction SilentlyContinue) {
    $addresses = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
      Where-Object {
        $_.IPAddress -notlike '127.*' -and
        $_.IPAddress -notlike '169.254.*' -and
        $_.IPAddress -notlike '0.*' -and
        $_.AddressState -eq 'Preferred'
      } |
      ForEach-Object {
        $profile = Get-NetConnectionProfile -InterfaceIndex $_.InterfaceIndex -ErrorAction SilentlyContinue
        [pscustomobject]@{
          IPAddress = $_.IPAddress
          InterfaceIndex = $_.InterfaceIndex
          NetworkCategory = if ($profile) { $profile.NetworkCategory } else { 'Unknown' }
        }
      }
  }

  return @($addresses)
}

function Get-HomeVaultProcess {
  param([string]$ProjectRoot = (Get-HomeVaultProjectRoot))

  $escapedRoot = $ProjectRoot.Replace('\', '\\')
  $processes = Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" -ErrorAction SilentlyContinue |
    Where-Object {
      $_.CommandLine -match 'apps[\\/]backend[\\/]dist[\\/]index\.js' -and
      $_.CommandLine -match [regex]::Escape($ProjectRoot)
    }

  return @($processes)
}

function Get-HomeVaultLogDirectory {
  param([hashtable]$EnvValues)
  return Join-Path $EnvValues['DATA_ROOT'] 'logs'
}

function Get-HomeVaultLanRelayConfigPath {
  param([hashtable]$EnvValues)
  return Join-Path (Join-Path $EnvValues['DATA_ROOT'] 'config') $script:HomeVaultLanRelayConfigName
}

function Get-CloudflaredExe {
  $fromPath = Get-Command cloudflared -ErrorAction SilentlyContinue
  if ($fromPath) {
    return $fromPath.Source
  }

  $candidates = @(
    'C:\Program Files\cloudflared\cloudflared.exe',
    'C:\Program Files (x86)\cloudflared\cloudflared.exe',
    (Join-Path $env:USERPROFILE 'cloudflared.exe'),
    (Join-Path $env:LOCALAPPDATA 'bin\cloudflared.exe'),
    # HomeVault-managed auto-install location
    (Join-Path $env:LOCALAPPDATA 'homevault\cloudflared\cloudflared.exe')
  )
  foreach ($candidate in $candidates) {
    if (Test-Path -LiteralPath $candidate) {
      return $candidate
    }
  }

  return $null
}

function Test-CloudflaredInstalled {
  return $null -ne (Get-CloudflaredExe)
}

function Get-TailscaleExe {
  # Prefer PATH; fall back to the standard Windows install location.
  $fromPath = Get-Command tailscale -ErrorAction SilentlyContinue
  if ($fromPath) {
    return $fromPath.Source
  }

  $candidates = @(
    'C:\Program Files\Tailscale\tailscale.exe',
    'C:\Program Files (x86)\Tailscale\tailscale.exe'
  )
  foreach ($candidate in $candidates) {
    if (Test-Path -LiteralPath $candidate) {
      return $candidate
    }
  }

  return $null
}

function Test-TailscaleInstalled {
  return $null -ne (Get-TailscaleExe)
}

function Invoke-HomeVaultBackupRecord {
  param(
    [Parameter(Mandatory = $true)]
    [string]$DestinationPath,

    [Parameter(Mandatory = $true)]
    [string]$BackupPath,

    [Parameter(Mandatory = $true)]
    [ValidateSet('started', 'completed', 'verified', 'failed')]
    [string]$Status,

    [string]$ManifestSha256 = '',
    [string]$StartedAt = '',
    [string]$CompletedAt = '',
    [string]$VerifiedAt = '',
    [string]$ErrorCode = '',
    [string]$LogPath = ''
  )

  if ($env:HOMEVAULT_SKIP_BACKUP_HISTORY -eq '1') {
    return
  }

  $projectRoot = Get-HomeVaultProjectRoot
  $recordScript = Join-Path $projectRoot 'apps\backend\dist\backups\recordBackup.js'

  if (-not (Test-Path -LiteralPath $recordScript)) {
    Push-Location $projectRoot
    try {
      & npm.cmd run build
      if ($LASTEXITCODE -ne 0) { throw 'Backend build failed; cannot record backup history.' }
    } finally {
      Pop-Location
    }
  }

  $arguments = @(
    $recordScript,
    '--destination',
    $DestinationPath,
    '--backup',
    $BackupPath,
    '--status',
    $Status
  )

  if ($ManifestSha256.Length -gt 0) { $arguments += @('--manifest', $ManifestSha256) }
  if ($StartedAt.Length -gt 0) { $arguments += @('--startedAt', $StartedAt) }
  if ($CompletedAt.Length -gt 0) { $arguments += @('--completedAt', $CompletedAt) }
  if ($VerifiedAt.Length -gt 0) { $arguments += @('--verifiedAt', $VerifiedAt) }
  if ($ErrorCode.Length -gt 0) { $arguments += @('--errorCode', $ErrorCode) }
  if ($LogPath.Length -gt 0) { $arguments += @('--log', $LogPath) }

  Push-Location $projectRoot
  try {
    & node @arguments
    if ($LASTEXITCODE -ne 0) { throw 'Backup history recording failed.' }
  } finally {
    Pop-Location
  }
}

function Write-HomeVaultSection {
  param([string]$Title)
  Write-Host ''
  Write-Host "== $Title =="
}
