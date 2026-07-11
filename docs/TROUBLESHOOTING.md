# Troubleshooting

## Phone Cannot Connect

Check:

1. Phone and laptop are on the same trusted private Wi-Fi.
2. The phone is not on mobile data.
3. The laptop IP address is correct.
4. Windows network profile is Private.
5. Firewall rule for HomeVault exists only on Private profile.
6. HomeVault is running.

## Laptop Sleeping

If the laptop sleeps, HomeVault stops responding. Change Windows power settings so the laptop stays awake while plugged in.

## Wrong Wi-Fi Network

Guest networks often block device-to-device traffic. Connect the phone and laptop to the same primary private Wi-Fi.

## Windows Network Marked Public

Public networks block local access more aggressively. Change only trusted home Wi-Fi to Private. Do not create Public-profile firewall rules for HomeVault.

## Firewall Rule Missing

Run PowerShell as Administrator:

```powershell
.\scripts\create-firewall-rule.ps1
```

The rule must allow TCP `5050` only on the Private profile. The script also refreshes the LAN portproxy for the current Private IPv4 address.

## IP Address Changed

Rerun `.\scripts\create-firewall-rule.ps1` from an elevated PowerShell window and update bookmarks if needed.

## Port Already Used

Another process may already be using `5050`. Stop the other process; production HomeVault intentionally refuses other ports.

## Server Stopped

Use:

```powershell
.\scripts\start.ps1
```

## Storage Partition Disconnected

Reconnect the storage drive or partition. HomeVault must report storage unavailable rather than deleting metadata or pretending files are gone.
