# Tailscale Setup

This guide is for private remote access to HomeVault from the owner's devices. It does not use public hosting and must not use Tailscale Funnel.

## Windows Laptop

1. Install Tailscale from the official Tailscale Windows installer.
2. Sign in to your tailnet in the Tailscale app.
3. Confirm the laptop appears as connected in Tailscale.
4. Start HomeVault locally.
5. Confirm HomeVault opens on the laptop at:

   ```text
   http://localhost:5050
   ```

6. Enable HomeVault remote access:

   ```powershell
   .\scripts\enable-remote-access.ps1
   ```

7. The script will run:

   ```powershell
   tailscale serve --bg 5050
   ```

8. Copy the private HTTPS URL printed by the script.

## Android Phone

1. Install the Tailscale Android app.
2. Sign in to the same tailnet as the Windows laptop.
3. Confirm the phone is connected in the Tailscale app.
4. Open the private HomeVault HTTPS URL in the phone browser.
5. Log in with the HomeVault username and password.
6. If new-device approval is enabled, approve the phone session from an existing admin session.

## Tablet

1. Install Tailscale if available for the tablet OS, or use the OS browser if already connected to the same tailnet.
2. Sign in to the same tailnet.
3. Open the private HTTPS URL.
4. Log in to HomeVault.
5. If prompted, wait for admin approval of the new device session.

## Disable Remote Access

Use:

```powershell
.\scripts\disable-remote-access.ps1
```

The script first tries to turn off Serve without signing the user out of Tailscale or deleting tailnet settings. If your Tailscale CLI version requires a full Serve reset, the script will ask you to use the explicit `-ResetAllServeConfig` option.

## Important Safety Rules

- Do not run `tailscale funnel`.
- Do not configure router port forwarding.
- Do not open TCP `5050`, `445`, or `3389` to the public internet.
- Do not disable Windows Firewall.
- Keep HomeVault login enabled.
