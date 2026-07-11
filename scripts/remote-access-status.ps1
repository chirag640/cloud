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

function Get-PrivateHttpsUrl {
  param([string]$Text)

  $match = [regex]::Match($Text, 'https://[^\s"''<>]+')
  if ($match.Success) {
    return $match.Value
  }
  return $null
}

$projectRoot = Get-HomeVaultProjectRoot
$envValues = Read-HomeVaultEnv -ProjectRoot $projectRoot
$port = [int]$envValues['PORT']

Write-HomeVaultSection 'HomeVault Remote Access Status'
Write-Host "Local backend expected: 127.0.0.1:$port"
Write-Host "HomeVault local health: $(if (Test-HomeVaultLocalHealth -Port $port) { 'running' } else { 'down' })"

if (-not (Get-Command tailscale -ErrorAction SilentlyContinue)) {
  Write-Host 'Tailscale installed: no'
  Write-Host 'Tailnet connected: unknown'
  Write-Host 'Serve enabled: unknown'
  exit 0
}

Write-Host 'Tailscale installed: yes'

$status = Invoke-TailscaleCommand -Arguments @('status', '--json')
$tailnetConnected = $status.ExitCode -eq 0 -and $status.Output -match '"BackendState"\s*:\s*"Running"'
Write-Host "Tailnet connected: $(if ($tailnetConnected) { 'yes' } else { 'no' })"

$serveStatus = Invoke-TailscaleCommand -Arguments @('serve', 'status', '--json')
if ($serveStatus.ExitCode -ne 0) {
  $serveStatus = Invoke-TailscaleCommand -Arguments @('serve', 'status')
}

$serveEnabled = $serveStatus.ExitCode -eq 0 -and $serveStatus.Output -match '5050'
$privateUrl = Get-PrivateHttpsUrl -Text $serveStatus.Output
Write-Host "Serve enabled for HomeVault: $(if ($serveEnabled) { 'yes' } else { 'no' })"
if ($privateUrl) {
  Write-Host "Private HTTPS URL: $privateUrl"
}
Write-Host 'Funnel enabled by HomeVault scripts: no'
Write-Host 'Router ports opened by HomeVault scripts: no'
