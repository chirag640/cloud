# Security

HomeVault treats every filename, path, header, cookie, request body, uploaded file, MIME type, and log field as untrusted.

## Threat Model

Primary attackers:

- An unauthenticated LAN user on the same Wi-Fi.
- A stolen or shared browser session.
- A tailnet device that should not access HomeVault.
- A malicious uploaded file with misleading name, MIME type, or content.
- A crafted path attempting traversal, absolute path injection, UNC access, null-byte injection, symlink escape, or reserved Windows device names.
- A user accidentally exposing the laptop through a router, Public firewall rule, or Tailscale Funnel.

Primary assets:

- User files and thumbnails.
- SQLite metadata and credentials.
- Session cookies, recovery codes, and audit logs.
- Backup archives and checksum manifests.
- Local Windows filesystem outside `DATA_ROOT`.

## Network Security

- Backend binds to `127.0.0.1:5050`.
- Tailscale Serve may expose a private tailnet HTTPS URL to authenticated tailnet devices.
- Tailscale Funnel is prohibited.
- Router port forwarding and UPnP are prohibited.
- Windows Firewall rules must be Private-profile-only.
- Public-profile firewall rules for HomeVault are prohibited.
- TCP ports `5050`, `445`, and `3389` must never be exposed publicly.
- HomeVault authentication remains required even over Tailscale.

## Authentication Controls

Planned controls:

- First-run admin creation when no user exists.
- Argon2id password hashing.
- Password strength validation.
- Session ID rotation after login.
- Secure, HTTP-only, SameSite cookies.
- Session expiration and manual revocation.
- Device-session list with remote logout.
- Optional admin approval for new device sessions.
- Hashed recovery codes only.
- Login attempt tracking and temporary lockout.
- Security activity logs without passwords, tokens, or file contents.

## CSRF and Browser Security

The frontend and backend share the same local origin where practical. State-changing API routes will require CSRF protection. Security headers will be provided with maintained middleware such as Helmet, with a content security policy that avoids external CDNs.

## Filesystem Security

Rules for every filesystem operation:

- Reject null bytes.
- Reject absolute Windows paths from user input.
- Reject UNC paths such as `\\server\share`.
- Normalize and resolve paths.
- Confirm resolved paths remain inside the configured storage root.
- Reject or safely transform Windows reserved names such as `CON`, `PRN`, `AUX`, `NUL`, `COM1`, and `LPT1`.
- Handle trailing dots and spaces safely.
- Never follow symlinks outside the allowed root.
- Never serve the storage directory as unrestricted static content.
- Never execute uploaded files.
- Generate random internal filenames and keep original names as metadata only.
- Sanitize download filenames.

## Upload Security

Uploads will use streaming multipart parsing, size limits, disk-space checks, temporary `.partial` files, checksum calculation, and atomic final rename. Browser-declared MIME types are treated as hints only. File signatures will be checked where practical, especially for preview and thumbnail eligibility.

Hidden executable risks, such as `file.exe.jpg`, will be surfaced in metadata and warnings. The platform does not execute uploaded content.

## ZIP Security

ZIP downloads will create entries from trusted metadata and sanitized relative names only. Restore and backup verification must protect against ZIP-slip paths and absolute path entries.

## Logging

Logs will be structured and sanitized. They may include event type, actor ID, entity ID, timestamp, safe IP/network label, and outcome. They must not include passwords, session tokens, recovery codes, file contents, or unescaped control characters that could forge log lines.

## Remote Health Signals

The admin dashboard will report:

- HomeVault backend health.
- Storage root availability.
- Database integrity status.
- Tailscale installation and connection status.
- Tailscale Serve status and private HTTPS URL when enabled.
- Laptop sleep or recent wake indicator where detectable.
- Backup freshness.
