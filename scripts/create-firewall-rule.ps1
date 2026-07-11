param(
  [switch]$SkipLanRelay
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

. "$PSScriptRoot\_homevault.ps1"

Assert-HomeVaultAdmin

$projectRoot = Get-HomeVaultProjectRoot
$envValues = Read-HomeVaultEnv -ProjectRoot $projectRoot
$port = [int]$envValues['PORT']

if ($envValues['HOST'] -ne '127.0.0.1') {
  throw 'Refusing to configure LAN access because HOST is not 127.0.0.1.'
}
if ($port -ne 5050) {
  throw 'Refusing to configure LAN access because PORT is not 5050.'
}

Ensure-HomeVaultDataDirectories -EnvValues $envValues

$existingRules = Get-NetFirewallRule -DisplayName $script:HomeVaultFirewallRuleName -ErrorAction SilentlyContinue
if ($existingRules) {
  $existingRules | Remove-NetFirewallRule
}

New-NetFirewallRule `
  -DisplayName $script:HomeVaultFirewallRuleName `
  -Direction Inbound `
  -Action Allow `
  -Protocol TCP `
  -LocalPort $port `
  -Profile Private `
  -Description 'Allows HomeVault LAN relay on trusted Private networks only.' | Out-Null

Write-Host "Created Private-profile firewall rule for TCP $port."
Write-Host 'No Public-profile firewall rule was created.'

if ($SkipLanRelay) {
  Write-Host 'Skipped LAN relay creation.'
  exit 0
}

$privateAddresses = @(Get-HomeVaultLanIPv4Address | Where-Object { $_.NetworkCategory -eq 'Private' })
if ($privateAddresses.Count -eq 0) {
  Write-Warning 'No Private-profile IPv4 address was found. Set your Wi-Fi network to Private, then rerun this script.'
  exit 0
}

$listenAddresses = @()
foreach ($address in $privateAddresses) {
  $ip = [string]$address.IPAddress
  & netsh interface portproxy delete v4tov4 "listenaddress=$ip" "listenport=$port" | Out-Null
  & netsh interface portproxy add v4tov4 "listenaddress=$ip" "listenport=$port" "connectaddress=127.0.0.1" "connectport=$port" | Out-Null
  if ($LASTEXITCODE -ne 0) {
    throw "Failed to create LAN relay for $ip`:$port."
  }
  $listenAddresses += $ip
}

$relayConfigPath = Get-HomeVaultLanRelayConfigPath -EnvValues $envValues
$relayConfig = [pscustomobject]@{
  createdAt = (Get-Date).ToString('o')
  port = $port
  connectAddress = '127.0.0.1'
  connectPort = $port
  listenAddresses = $listenAddresses
}
$relayConfig | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath $relayConfigPath -Encoding UTF8

Write-Host 'HomeVault LAN access is available on trusted Private Wi-Fi at:'
foreach ($ip in $listenAddresses) {
  Write-Host "  http://$ip`:$port"
}
Write-Host 'If the laptop IP changes, rerun this script.'
