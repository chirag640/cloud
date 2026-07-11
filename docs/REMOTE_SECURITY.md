# Remote Security

Tailscale reduces network exposure, but it does not replace HomeVault authentication.

## Required Controls

- HomeVault requires login over localhost, LAN, and Tailscale.
- Tailscale Serve is allowed.
- Tailscale Funnel is prohibited.
- Public router port forwarding is prohibited.
- No Tailscale passwords, auth keys, or tokens may be stored by HomeVault scripts.
- Remote-access status may display the private HTTPS URL but must not log credentials.
- Sessions expire.
- Admin can list sessions and remotely revoke them.
- Optional admin approval can be required for each new device session.
- Login brute-force protection applies equally on LAN and Tailscale.

## Device Session Approval

When enabled:

1. A new device can authenticate with a correct password.
2. The session is marked `pending`.
3. The new device cannot browse files until approved.
4. An existing approved admin session can approve or reject it.
5. Rejected sessions are revoked and logged.

## Health and Risk Detection

The admin dashboard should flag:

- Tailscale disconnected.
- Tailscale Serve disabled.
- Laptop recently slept or was unavailable.
- HomeVault backend down.
- Storage root unavailable.
- Backup stale or failed.
- Repeated failed login attempts.
- Pending device approvals.

## What HomeVault Must Not Do

- It must not enable Funnel.
- It must not change router settings.
- It must not enable UPnP.
- It must not open SMB or RDP.
- It must not disable Windows Firewall.
- It must not store external authentication secrets.
- It must not weaken CSRF, cookie, or password protections for remote access.
