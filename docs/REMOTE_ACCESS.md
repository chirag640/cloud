# Remote Access

HomeVault remote access uses Tailscale Serve to make the localhost application available through a private tailnet HTTPS URL.

This is not public internet exposure. Tailscale Funnel must never be enabled.

## Required Behavior

Remote-access scripts must:

1. Check whether Tailscale is installed.
2. Check whether the Windows device is connected to a tailnet.
3. Confirm HomeVault is running on `127.0.0.1:5050`.
4. Execute:

   ```powershell
   tailscale serve --bg 5050
   ```

5. Read and display the private HTTPS URL.
6. Store no Tailscale passwords or authentication tokens.
7. Never enable Tailscale Funnel.
8. Never open router ports.
9. Never expose TCP ports `5050`, `445`, or `3389` publicly.
10. Keep HomeVault authentication enabled.

## Scripts

```text
scripts\install-tailscale-access.ps1
scripts\enable-remote-access.ps1
scripts\disable-remote-access.ps1
scripts\remote-access-status.ps1
```

`enable-remote-access.ps1` runs `tailscale serve --bg 5050` after confirming Tailscale, tailnet state, and local HomeVault health. `disable-remote-access.ps1` first tries to disable Serve without resetting unrelated Serve mappings.

## Access Flow

```text
Tablet or phone on tailnet
        |
        | private HTTPS tailnet URL
        v
Tailscale Serve on Windows laptop
        |
        | localhost
        v
HomeVault on 127.0.0.1:5050
```

## Admin Dashboard Health

The dashboard will show:

- HomeVault local health.
- Tailscale installed or missing.
- Tailnet connected or disconnected.
- Tailscale Serve enabled or disabled.
- Private HTTPS URL when available.
- Storage available or missing.
- Recent sleep/wake or downtime signal.
- Session security status, including pending device approvals.

## LAN Fallback

When Tailscale is unavailable, HomeVault can remain usable on a trusted private Wi-Fi network without becoming publicly accessible. The implementation keeps the backend on localhost and uses a Private-profile-only Windows firewall rule plus LAN portproxy created by `create-firewall-rule.ps1`. Remove it with `remove-firewall-rule.ps1`.
