Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

. "$PSScriptRoot\_homevault.ps1"

$projectRoot = Get-HomeVaultProjectRoot
$envPath = Get-HomeVaultEnvPath -ProjectRoot $projectRoot

Write-HomeVaultSection 'HomeVault Windows Setup'
Assert-HomeVaultNodeVersion

if (-not (Test-Path -LiteralPath $envPath)) {
  $secret = New-HomeVaultSessionSecret
  $envContent = @"
NODE_ENV=production
PORT=5050
HOST=127.0.0.1
DATA_ROOT=D:\PersonalServer
DATABASE_PATH=D:\PersonalServer\database\homevault.db
MAX_UPLOAD_SIZE_MB=5120
SESSION_SECRET=$secret
RECYCLE_BIN_RETENTION_DAYS=30
ALLOWED_ORIGINS=http://localhost:5050,http://127.0.0.1:5050
SESSION_TTL_HOURS=12
LOGIN_MAX_FAILURES=5
LOGIN_LOCKOUT_MINUTES=15
TRUST_PROXY_LOOPBACK=true
COOKIE_SECURE=false
"@
  Set-Content -LiteralPath $envPath -Value $envContent -Encoding UTF8
  Write-Host "Created .env at $envPath"
} else {
  Write-Host ".env already exists; leaving existing secrets and paths unchanged."
}

$envValues = Read-HomeVaultEnv -ProjectRoot $projectRoot
Ensure-HomeVaultDataDirectories -EnvValues $envValues
Write-Host "Data root ready: $($envValues['DATA_ROOT'])"

Write-HomeVaultSection 'Installing Dependencies'
Push-Location $projectRoot
try {
  & npm.cmd install
  if ($LASTEXITCODE -ne 0) { throw 'npm install failed.' }

  Write-HomeVaultSection 'Generating Prisma Client'
  & npm.cmd run prisma:generate
  if ($LASTEXITCODE -ne 0) { throw 'Prisma client generation failed.' }

  Write-HomeVaultSection 'Running Database Migrations'
  & npm.cmd run db:migrate:local
  if ($LASTEXITCODE -ne 0) { throw 'Database migration failed.' }

  Write-HomeVaultSection 'Building Frontend'
  & npm.cmd run build:frontend
  if ($LASTEXITCODE -ne 0) { throw 'Frontend build failed.' }

  Write-HomeVaultSection 'Building Backend'
  & npm.cmd run build
  if ($LASTEXITCODE -ne 0) { throw 'Backend build failed.' }
} finally {
  Pop-Location
}

Write-HomeVaultSection 'Setup Complete'
Write-Host 'Start HomeVault with:'
Write-Host '  .\scripts\start.ps1'
Write-Host 'Then open:'
Write-Host '  http://localhost:5050'
