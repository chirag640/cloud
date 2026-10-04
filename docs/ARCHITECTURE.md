# Architecture

HomeVault is a local-first personal file server for a Windows laptop. Storage, metadata, logs, thumbnails, credentials, backups, and configuration stay on the user's machine.

## Runtime Topology

```text
Electron Desktop Companion / Browser / Mobile PWA
        |
        | HTTPS over private tailnet, or HTTP over localhost/trusted LAN
        v
Access layer
        |
        | forwards to localhost only
        v
Node.js + Express API on 127.0.0.1:5050
        |
        +-- React/Vite static frontend
        +-- SQLite database
        +-- Local NTFS storage under DATA_ROOT
```

The production backend must bind to `127.0.0.1:5050`. Tailscale Serve maps the private tailnet HTTPS URL to that local port. LAN access uses Windows Private-profile-only firewall and portproxy scripts and must not bind the backend directly to public interfaces.

## Repository Layout

```text
HomeVault/
|-- apps/
|   |-- backend/
|   |   |-- prisma/
|   |   `-- src/
|   |-- frontend/
|   |   `-- src/
|   `-- desktop/
|       `-- src/
|-- docs/
|   |-- ARCHITECTURE.md
|   |-- CLEANUP_REPORT.md
|   |-- DESIGN_SYSTEM.md
|   |-- IMPLEMENTATION_STATUS.md
|   |-- ISSUES_FOUND.md
|   `-- DECISIONS.md
|-- scripts/
|-- README.md
|-- package.json
`-- package-lock.json
```

`README.md` is the only project document kept at the repository root. Detailed guides, trackers, decisions, and checklists live under `docs\`.

## Windows Data Layout

Default data root:

```text
D:\PersonalServer\
|-- storage\
|   |-- originals\
|   |-- thumbnails\
|   `-- recycle-bin\
|-- database\
|   `-- homevault.db
|-- backups\
|-- logs\
|-- config\
`-- temp\
```

Every path is configurable through `.env`. Development and tests use temporary storage roots, not production paths.

## Configuration

Production `.env` keys:

```env
NODE_ENV=production
PORT=5050
HOST=127.0.0.1
DATA_ROOT=D:\PersonalServer
DATABASE_PATH=D:\PersonalServer\database\homevault.db
MAX_UPLOAD_SIZE_MB=5120
SESSION_SECRET=replace-with-generated-secret
RECYCLE_BIN_RETENTION_DAYS=30
ALLOWED_ORIGINS=http://localhost:5050,http://127.0.0.1:5050
SESSION_TTL_HOURS=12
LOGIN_MAX_FAILURES=5
LOGIN_LOCKOUT_MINUTES=15
TRUST_PROXY_LOOPBACK=true
COOKIE_SECURE=false
```

Production startup rejects non-localhost hosts and non-`5050` ports.

## Backend Modules

- `config`: `.env` loading, validation, typed runtime configuration.
- `database`: Prisma client, local SQL migrations, WAL setup, integrity checks.
- `auth`: first-run setup, login, logout, password change, recovery codes, sessions, device approval.
- `security`: headers, CSRF, CORS, rate limiting, input validation, audit logging.
- `storage`: safe path resolver, disk-space checks, atomic moves, symlink escape detection.
- `files`: metadata, folder operations, favorites, search, duplicate warnings.
- `uploads`: streaming multipart uploads, `.partial` files, interruption cleanup.
- `downloads`: authenticated streaming downloads, previews, thumbnails, and ZIP creation.
- `media`: asynchronous thumbnail generation.
- `recycle`: logical delete, physical recycle storage, restore, permanent purge, retention cleanup.
- `system`: network info, service health, storage health, remote-access status.
- `maintenance`: startup cleanup for abandoned uploads and recycle retention.
- `http`: request ID tracking, request context middleware, structured envelopes, and centralized error handling.

## Frontend Modules

- First-run setup and login.
- File browser with grid/list layouts, breadcrumbs, search, filters, sort, details.
- Upload tray with drag-and-drop, file picker, progress, and pending cancel UI.
- Gallery and preview surfaces for supported media.
- Recycle bin and restore flows.
- Dashboard with storage capacity overview and quick actions.
- Settings for sessions, theme, and desktop companion integration.
- Responsive desktop sidebar and mobile bottom navigation.

## Desktop Companion Module

- `apps/desktop/src/main.ts`: Electron lifecycle, single-instance enforcement, system tray integration, autonomous backend process supervisor (`127.0.0.1:5050`), and process tree teardown on shutdown.
- `apps/desktop/src/preload.ts`: Context-isolated secure bridge (`homevaultDesktop`).
- `apps/frontend/src/desktopBridge.ts`: Polymorphic bridge providing clean boundaries between Web/PWA and native Electron.

## File Storage Model

Original filenames are untrusted metadata. Physical files use random internal names under configured storage roots. Every requested filesystem path is resolved, normalized, and checked to remain inside the allowed root before any read, write, move, copy, or delete.

Uploads flow through temporary `.partial` files under `temp`, then move atomically to final internal storage only after size, checksum, and database checks pass. Interrupted uploads remain incomplete and are cleaned by startup maintenance.

## Reliability Model

- SQLite WAL mode for local concurrency.
- Database transactions around metadata changes.
- Physical file deletion only after explicit purge or retention cleanup.
- Database failures must not delete original files.
- Startup integrity checks verify directories, DB access, storage reachability, and temp cleanup.
- Graceful shutdown closes the HTTP server and database handles.
- Backup scripts stop HomeVault before copying SQLite files and generate checksum manifests.
