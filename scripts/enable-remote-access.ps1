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

if ($envValues['HOST'] -ne '127.0.0.1') {
  throw 'Refusing remote access because HomeVault is not configured for HOST=127.0.0.1.'
}
if ($port -ne 5050) {
  throw 'Refusing remote access because HomeVault is not configured for PORT=5050.'
}

if (-not (Test-TailscaleInstalled)) {
  throw 'Tailscale is not installed or tailscale.exe is not on PATH.'
}

$tailscaleExe = Get-TailscaleExe

$status = Invoke-TailscaleCommand -Arguments @('status', '--json')
if ($status.ExitCode -ne 0 -or $status.Output -notmatch '"BackendState"\s*:\s*"Running"') {
  throw 'This device is not connected to a tailnet. Open Tailscale and sign in first.'
}

if (-not (Test-HomeVaultLocalHealth -Port $port)) {
  throw "HomeVault is not reachable at http://127.0.0.1:$port. Start HomeVault first."
}

Write-Host "Enabling Tailscale Serve for HomeVault on localhost port $port."
& $tailscaleExe serve --bg 5050
if ($LASTEXITCODE -ne 0) {
  throw 'tailscale serve --bg 5050 failed.'
}

$serveStatusJson = Invoke-TailscaleCommand -Arguments @('serve', 'status', '--json')
$serveStatusText = Invoke-TailscaleCommand -Arguments @('serve', 'status')

$privateUrl = Get-PrivateHttpsUrl -Text $serveStatusText.Output
if (-not $privateUrl) {
  $privateUrl = Get-PrivateHttpsUrl -Text $serveStatusJson.Output
}
Write-Host ''
Write-Host 'Tailscale Serve is enabled for HomeVault.'
if ($privateUrl) {
  Write-Host "Private HTTPS URL: $privateUrl"
} else {
  Write-Host 'Private HTTPS URL was not found in Tailscale output. Run .\scripts\remote-access-status.ps1 to inspect status.'
}
Write-Host 'Funnel was not enabled. Router ports were not opened.'
