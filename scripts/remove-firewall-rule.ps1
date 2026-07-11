Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

. "$PSScriptRoot\_homevault.ps1"

Assert-HomeVaultAdmin

$projectRoot = Get-HomeVaultProjectRoot
$envValues = Read-HomeVaultEnv -ProjectRoot $projectRoot
$port = [int]$envValues['PORT']

$rules = Get-NetFirewallRule -DisplayName $script:HomeVaultFirewallRuleName -ErrorAction SilentlyContinue
if ($rules) {
  $rules | Remove-NetFirewallRule
  Write-Host "Removed firewall rule: $script:HomeVaultFirewallRuleName"
} else {
  Write-Host "Firewall rule not found: $script:HomeVaultFirewallRuleName"
}

$relayConfigPath = Get-HomeVaultLanRelayConfigPath -EnvValues $envValues
$listenAddresses = @()
if (Test-Path -LiteralPath $relayConfigPath) {
  $relayConfig = Get-Content -LiteralPath $relayConfigPath -Raw | ConvertFrom-Json
  $listenAddresses = @($relayConfig.listenAddresses)
} else {
  $listenAddresses = @(Get-HomeVaultLanIPv4Address | ForEach-Object { $_.IPAddress })
}

foreach ($ip in $listenAddresses) {
  if ($ip) {
    & netsh interface portproxy delete v4tov4 "listenaddress=$ip" "listenport=$port" | Out-Null
  }
}

if (Test-Path -LiteralPath $relayConfigPath) {
  Remove-Item -LiteralPath $relayConfigPath -Force
}

Write-Host 'Removed HomeVault LAN relay entries known to this project.'
Write-Host 'Windows Firewall remains enabled.'
