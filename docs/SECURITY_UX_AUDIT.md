# HomeVault Security & Security-UX Audit

**Date:** October 2026  
**Auditor:** Principal Security Engineer & Frontend Architect  
**Scope:** Frontend Presentation, Authentication Invariants, and Backend Data Protections  
**Status:** Verified & Hardened  

---

## 1. Sensitive Data Exposure & Information Leak Prevention

### Shielding System Internals from Normal UI
- **Internal Disk Paths:** Production storage path (`D:\PersonalServer\storage`) is strictly abstracted. The UI only exposes logical, user-friendly paths (e.g. `/Photos/2026-10`).
- **Zero Raw Stack Traces:** Backend exceptions are trapped by error handlers and mapped to safe error codes (`UPLOAD_FAILED`, `CSRF_TOKEN_INVALID`, `UNAUTHENTICATED`). No raw Node.js or Prisma database stack traces are rendered to users.
- **Relocation of Raw Diagnostic IPs:** Main Dashboard no longer broadcasts local IP addresses (`192.168.1.35`) or infrastructure state; diagnostics are quarantined in *Settings → System Health*.
- **Session Identifier Protection:** Session tokens and database hashes are never rendered in DOM attributes or stored in insecure storage.

---

## 2. Authentication, Sessions & Remote Access Security

### Invariants Maintained
1. **Loopback Production Binding:** The production backend remains firmly bound to `127.0.0.1:5050`. It is never bound to `0.0.0.0` or public internet interfaces.
2. **Tailscale-Only Remote Policy:** Remote mobile access uses Tailscale Serve (`tailscale serve --bg 5050`). Tailscale Funnel and public internet exposures remain permanently banned.
3. **Session Revocation & Approval:** Active sessions display client device metadata (iPhone Safari, Mac, Windows Edge). Admins can remotely revoke all other sessions with a single click.
4. **CSRF Protection:** State-changing endpoints require valid `x-csrf-token` header validation matched against signed cookies.
5. **Mobile Sync Token Validation:** iOS shortcuts and direct upload tokens utilize securely generated, expiring sync tokens with rate limiting.

---

## 3. Destructive Action Confirmation Gates

### Dual-Gated Protection
1. **Empty Recycle Bin:** Requires explicit modal confirmation that states the exact number of files and total megabytes being permanently erased from disk, reinforcing that recovery will no longer be possible.
2. **Permanent File Deletion:** Warns that the specific file will be wiped immediately from disk rather than moved to the Recycle Bin.
3. **Duplicate Cleaner:** Confirms the exact number of redundant copies being moved to the Recycle Bin while reassuring the user that original files are preserved.
4. **Session Revocation:** Prompts for confirmation before signing out active remote devices.
