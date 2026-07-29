# Remote Access

HomeVault remote access uses **Cloudflare Tunnel** (`cloudflared`) to make the localhost application available through a secure HTTPS URL for your mobile devices anywhere in the world.

## Required Behavior

Remote-access scripts must:

1. Check whether `cloudflared` is installed.
2. Confirm HomeVault is running on `127.0.0.1:5050`.
3. Execute:

   ```powershell
   cloudflared tunnel --url http://127.0.0.1:5050
   ```

4. Read and display the secure HTTPS URL.
5. Keep HomeVault authentication enabled on all routes.

## Scripts

```text
scripts\install-cloudflared-access.ps1
scripts\enable-remote-access.ps1
scripts\disable-remote-access.ps1
scripts\remote-access-status.ps1
```

`enable-remote-access.ps1` runs `cloudflared tunnel --url http://127.0.0.1:5050` after confirming local HomeVault health. `disable-remote-access.ps1` stops the running `cloudflared` process.

## Access Flow

```text
Phone / Tablet (Cellular Data or Any Wi-Fi)
        |
        | Secure HTTPS Cloudflare Tunnel URL
        v
Cloudflare Tunnel (cloudflared) on Windows Laptop
        |
        | localhost
        v
HomeVault on 127.0.0.1:5050
```

## Admin Dashboard Health

The dashboard will show:

- HomeVault local health.
- Cloudflare Tunnel installed or missing.
- Tunnel running state.
- Secure HTTPS URL when available.
- Storage available or missing.
- Session security status, including pending device approvals.

## LAN Access

When on the same home Wi-Fi network, HomeVault can also be accessed using your laptop's local IP address (e.g. `http://192.168.1.X:5050`) using the Private-profile Windows firewall rule created by `create-firewall-rule.ps1`.
