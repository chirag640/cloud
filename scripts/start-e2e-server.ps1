param(
  [int]$Port = 5051
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$projectRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$testRoot = Join-Path $projectRoot 'apps\backend\.test-data'
$dataRoot = Join-Path $testRoot "e2e-server-$Port"
$resolvedProject = (Resolve-Path -LiteralPath $projectRoot).Path

if (-not (Test-Path -LiteralPath $testRoot)) {
  New-Item -ItemType Directory -Path $testRoot | Out-Null
}

$resolvedTestRoot = (Resolve-Path -LiteralPath $testRoot).Path
if (Test-Path -LiteralPath $dataRoot) {
  $resolvedDataRoot = (Resolve-Path -LiteralPath $dataRoot).Path
  if (-not $resolvedDataRoot.StartsWith($resolvedTestRoot, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "Refusing to reset E2E data outside test root: $resolvedDataRoot"
  }
  Remove-Item -LiteralPath $resolvedDataRoot -Recurse -Force
}

New-Item -ItemType Directory -Path $dataRoot | Out-Null

$env:NODE_ENV = 'development'
$env:HOST = '127.0.0.1'
$env:PORT = [string]$Port
$env:DATA_ROOT = $dataRoot
$env:DATABASE_PATH = Join-Path $dataRoot 'database\homevault.db'
$env:SESSION_SECRET = 'development-e2e-session-secret-not-production'
$env:ALLOWED_ORIGINS = "http://127.0.0.1:$Port,http://localhost:$Port"

Push-Location $resolvedProject
try {
  & npm.cmd run db:migrate:local
  if ($LASTEXITCODE -ne 0) {
    throw 'E2E database migration failed.'
  }

  & node.exe (Join-Path $resolvedProject 'apps\backend\dist\index.js')
  if ($LASTEXITCODE -ne 0) {
    throw 'E2E server exited with an error.'
  }
} finally {
  Pop-Location
}
