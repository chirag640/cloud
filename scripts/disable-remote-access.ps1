param(
  [switch]$ResetAllServeConfig
)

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

if (-not (Test-TailscaleInstalled)) {
  throw 'Tailscale is not installed or tailscale.exe is not on PATH.'
}

$tailscaleExe = Get-TailscaleExe

$off = Invoke-TailscaleCommand -Arguments @('serve', 'off')
if ($off.ExitCode -eq 0) {
  Write-Host 'Disabled Tailscale Serve for HomeVault.'
  Write-Host 'Tailscale remains installed and signed in. Funnel was not enabled.'
  exit 0
}

if (-not $ResetAllServeConfig) {
  Write-Warning 'tailscale serve off did not succeed on this Tailscale version.'
  Write-Host 'No reset was performed because that could remove unrelated Tailscale Serve mappings.'
  Write-Host 'To reset all Tailscale Serve mappings on this device, rerun:'
  Write-Host '  .\scripts\disable-remote-access.ps1 -ResetAllServeConfig'
  throw "Disable command failed: $($off.Output)"
}

Write-Warning 'Resetting all Tailscale Serve mappings on this device.'
& $tailscaleExe serve reset
if ($LASTEXITCODE -ne 0) {
  throw 'tailscale serve reset failed.'
}

Write-Host 'Tailscale Serve mappings were reset. Tailscale Funnel was not enabled.'
