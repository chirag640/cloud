# Remote Troubleshooting

## Private HTTPS URL Does Not Open

Check:

1. HomeVault opens on the laptop at `http://localhost:5050`.
2. Tailscale is running on the laptop.
3. The laptop is connected to the tailnet.
4. The phone or tablet is connected to the same tailnet.
5. Tailscale Serve is enabled for port `5050`.
6. The laptop is awake and online.

## HomeVault Login Page Opens but Login Fails

Check:

- Username and password are correct.
- Account is not temporarily locked after failed attempts.
- Browser cookies are enabled.
- Device session approval is not pending.

## Tailscale Works but Files Do Not Load

Check:

- Storage partition is connected.
- `DATA_ROOT` exists.
- Database is reachable.
- HomeVault health endpoint reports healthy.
- Browser developer tools do not show CSRF or session expiration errors.

## Laptop Sleep Causes Disconnects

Windows sleep stops HomeVault and Tailscale Serve. Configure Windows power settings so the laptop stays awake while serving files, especially when plugged in.

## Suspected Public Exposure

Immediately:

1. Disable Tailscale Serve with `disable-remote-access.ps1`.
2. Confirm Tailscale Funnel is not enabled.
3. Confirm router port forwarding is not configured.
4. Confirm Windows Firewall has no Public-profile rule for port `5050`.
5. Confirm SMB `445` and RDP `3389` are not publicly exposed.
6. Review HomeVault activity logs and sessions.
7. Revoke unknown sessions.
