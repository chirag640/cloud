# Decisions

This file records security and architecture decisions that shape implementation. Decisions can be revised only with an explicit follow-up entry.

## D-001: Production Backend Binds to Localhost

Status: accepted

HomeVault's production Node/Express backend will listen on `127.0.0.1:5050` by default. This satisfies the remote-access requirement that the application backend not bind directly to public network interfaces.

LAN usability will be provided later by a Windows Private-profile-only access layer that forwards or proxies trusted LAN requests to `127.0.0.1:5050`. That layer must be explicitly installed, must not create Public-profile firewall rules, and must be removable. The backend itself remains localhost-only.

## D-002: Tailscale Serve, Not Funnel

Status: accepted

Remote access will use Tailscale Serve:

```powershell
tailscale serve --bg 5050
```

The scripts must detect Tailscale installation, tailnet connection, HomeVault health on `127.0.0.1:5050`, and the private HTTPS URL. They must never enable Tailscale Funnel, store Tailscale authentication tokens, open router ports, expose SMB/RDP, or weaken HomeVault authentication.

## D-003: Local-Only Data Ownership

Status: accepted

All application data stays on the Windows laptop. The default data root is `D:\PersonalServer`, but every path must be configurable through `.env`. Development and tests must use temporary mock storage, never the production data root.

## D-004: SQLite With Prisma

Status: accepted

The planned database stack is SQLite with Prisma. SQLite keeps deployment beginner-friendly and local. Prisma provides migrations, generated TypeScript types, and safer query construction. SQLite WAL mode will be enabled where appropriate.

## D-005: Random Internal Filenames

Status: accepted

Uploaded files will be stored with random internal disk names. Original filenames are metadata only. Downloads stream through authenticated API endpoints and set sanitized content-disposition filenames.

## D-006: Password and Session Security

Status: accepted

Passwords and recovery codes will be hashed with established password-hashing libraries, preferably Argon2id via `argon2`. Session identifiers will be random, stored only as hashes in SQLite, rotated on login, expirable, revocable, and listable by the admin.

## D-007: No External Services

Status: accepted

No Firebase, Supabase, AWS, Azure, Google Cloud, Cloudinary, MongoDB Atlas, Auth0, Clerk, Stripe, Sentry, analytics service, CDN, hosted database, paid API, external storage, telemetry, or ads will be used.

## D-008: Scripts Are Idempotent Where Practical

Status: accepted

Windows PowerShell scripts will check current state before changing it. Firewall scripts must only create Private-profile rules. Backup and restore scripts must refuse unsafe targets and print clear impact before destructive operations.

## D-009: Local SQL Migration Runner as Prisma Migrate Fallback

Status: accepted

Prisma remains the ORM/query layer, but this environment fails on `prisma migrate dev` and `prisma migrate deploy` with a blank schema-engine error. HomeVault now keeps checked-in SQLite migration SQL and includes a local migration runner that applies those SQL files through Prisma's query engine with checksum tracking. Windows setup scripts should use this runner unless Prisma migrate is verified on the target machine.

## D-010: Production Port Is Fixed at 5050

Status: accepted

Production startup rejects any port other than `5050`. The broader configuration system still parses `PORT`, but `NODE_ENV=production` requires `PORT=5050` and `HOST=127.0.0.1` so Tailscale Serve, firewall rules, and security documentation all describe the actual runtime surface.

## D-011: LAN Access Uses Private-Profile Portproxy

Status: accepted

LAN access is implemented through Windows Firewall plus `netsh interface portproxy` entries for current Private-profile IPv4 addresses. The Node backend continues to bind only to `127.0.0.1:5050`. The firewall script creates only a Private-profile rule and stores the relay addresses under the HomeVault config directory so removal can be scoped.

## D-012: Documentation Lives Under docs

Status: accepted

`README.md` remains at the repository root as the entry point. Detailed documentation, implementation status, issues, and decisions live under `docs\` to avoid duplicate documentation folders and reduce project-tree clutter.
