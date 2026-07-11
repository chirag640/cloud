Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

. "$PSScriptRoot\_homevault.ps1"

function Invoke-TailscaleCommand {
  param([string[]]$Arguments)

  $exe = Get-TailscaleExe
  $output = & $exe @Arguments 2>&1
  return [pscustomobject]@{
    ExitCode = $LASTEXITCODE
    Output = ($output -join "`n")
  }
}

function Get-PrivateHttpsUrl {
  param([string]$Text)

  # Plain-text output: https://hostname.tailnet.ts.net (tailnet only)
  $match = [regex]::Match($Text, 'https://[^\s"''<>]+')
  if ($match.Success) {
    return $match.Value.TrimEnd('/')
  }

  # JSON output: key is "hostname:443" — reconstruct the URL
  $jsonMatch = [regex]::Match($Text, '"([^"]+\.ts\.net):\d+"')
  if ($jsonMatch.Success) {
    return "https://$($jsonMatch.Groups[1].Value)"
  }

  return $null
}

$projectRoot = Get-HomeVaultProjectRoot
$envValues = Read-HomeVaultEnv -ProjectRoot $projectRoot
$port = [int]$envValues['PORT']

Write-HomeVaultSection 'HomeVault Remote Access Status'
Write-Host "Local backend expected: 127.0.0.1:$port"
Write-Host "HomeVault local health: $(if (Test-HomeVaultLocalHealth -Port $port) { 'running' } else { 'down' })"

if (-not (Test-TailscaleInstalled)) {
  Write-Host 'Tailscale installed: no'
  Write-Host 'Tailnet connected: unknown'
  Write-Host 'Serve enabled: unknown'
  exit 0
}

Write-Host 'Tailscale installed: yes'

$status = Invoke-TailscaleCommand -Arguments @('status', '--json')
$tailnetConnected = $status.ExitCode -eq 0 -and $status.Output -match '"BackendState"\s*:\s*"Running"'
Write-Host "Tailnet connected: $(if ($tailnetConnected) { 'yes' } else { 'no' })"

$serveStatusJson = Invoke-TailscaleCommand -Arguments @('serve', 'status', '--json')
$serveStatusText = Invoke-TailscaleCommand -Arguments @('serve', 'status')

$serveEnabled = ($serveStatusJson.ExitCode -eq 0 -and $serveStatusJson.Output -match '5050') -or
                ($serveStatusText.ExitCode -eq 0 -and $serveStatusText.Output -match '5050')
$privateUrl = Get-PrivateHttpsUrl -Text $serveStatusText.Output
if (-not $privateUrl) {
  $privateUrl = Get-PrivateHttpsUrl -Text $serveStatusJson.Output
}
Write-Host "Serve enabled for HomeVault: $(if ($serveEnabled) { 'yes' } else { 'no' })"
if ($privateUrl) {
  Write-Host "Private HTTPS URL: $privateUrl"
}
Write-Host 'Funnel enabled by HomeVault scripts: no'
Write-Host 'Router ports opened by HomeVault scripts: no'
