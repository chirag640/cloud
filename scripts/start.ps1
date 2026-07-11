Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

. "$PSScriptRoot\_homevault.ps1"

$projectRoot = Get-HomeVaultProjectRoot
$envValues = Read-HomeVaultEnv -ProjectRoot $projectRoot
$port = [int]$envValues['PORT']
$hostName = $envValues['HOST']

if ($hostName -ne '127.0.0.1') {
  throw "Refusing to start production backend on $hostName. HOST must be 127.0.0.1."
}
if ($port -ne 5050) {
  throw "Refusing to start production backend on port $port. PORT must be 5050."
}

Ensure-HomeVaultDataDirectories -EnvValues $envValues

$entrypoint = Join-Path $projectRoot 'apps\backend\dist\index.js'
if (-not (Test-Path -LiteralPath $entrypoint)) {
  throw 'Backend build is missing. Run .\scripts\setup-windows.ps1 first.'
}

if (Test-HomeVaultLocalHealth -Port $port) {
  Write-Host "HomeVault is already running at http://localhost:$port"
  exit 0
}

$logDir = Get-HomeVaultLogDirectory -EnvValues $envValues
if (-not (Test-Path -LiteralPath $logDir)) {
  New-Item -ItemType Directory -Path $logDir | Out-Null
}

$stdoutLog = Join-Path $logDir 'homevault.out.log'
$stderrLog = Join-Path $logDir 'homevault.err.log'

$process = Start-Process `
  -FilePath 'node.exe' `
  -ArgumentList @($entrypoint) `
  -WorkingDirectory $projectRoot `
  -RedirectStandardOutput $stdoutLog `
  -RedirectStandardError $stderrLog `
  -WindowStyle Hidden `
  -PassThru

Start-Sleep -Seconds 2

if (-not (Test-HomeVaultLocalHealth -Port $port)) {
  throw "HomeVault process $($process.Id) started but health check failed. Check $stderrLog."
}

Write-Host 'HomeVault running:'
Write-Host "Local: http://localhost:$port"
Write-Host 'Network: use .\scripts\create-firewall-rule.ps1 from an elevated PowerShell window to enable Private Wi-Fi LAN access.'
Write-Host "Logs: $logDir"
