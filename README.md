# HomeVault

**HomeVault** is a self-hosted, local-first personal file storage platform engineered for Windows. It provides full control over your files, metadata, credentials, logs, thumbnails, and backups strictly on your own machine.

> [!NOTE]
> **Zero Cloud Dependency**: No paid cloud services, hosted databases, external authentication providers, telemetry, ads, or third-party storage are used.

---

## Features

- **File Browser & Management**: Multi-folder hierarchy, drag-and-drop uploads, breadcrumbs, search, favorites, folder size calculation, and bulk operations.
- **Media Previews & Thumbnails**: Instant thumbnail generation for images/videos and sandboxed in-browser previews for PDFs, audio, video, text, and photos.
- **Recycle Bin**: Configurable retention auto-cleanup, collision-safe restore options, and permanent deletion.
- **Security & Auth**: Argon2 password hashing, rate-limited login, session management, one-time recovery codes, and strict HTTP security headers (Helmet, CORS allowlist, CSRF protection).
- **Backup & Verification**: Backup creation scripts, SQLite database integrity checks, backup history logging, and manifest verification.
- **Remote Access (Tailscale)**: Encrypted remote access from phones or other devices via Tailscale Serve (`tailscale serve --bg 5050`) without opening router ports or enabling public Tailscale Funnel.

---

## Safety Invariants

1. **Loopback Production Binding**: Production backend is bound strictly to `127.0.0.1:5050`.
2. **Private Remote Access**: Remote access is permitted ONLY via Tailscale Serve (`tailscale serve --bg 5050`). Tailscale Funnel is strictly forbidden.
3. **Storage Protection Guard**: The test and development suites contain fail-closed guards to ensure real production user data at `D:\PersonalServer\storage` is never touched during automated testing.

---

## Quick Start

### Prerequisites

- **Node.js**: v22.0.0 LTS or newer
- **npm**: v10.0.0 or newer
- **OS**: Windows 10 / 11

### 1. Installation

Clone the repository and install dependencies:

```bash
npm install
```

### 2. Database Initialization

Generate the Prisma client and run local SQLite database migrations:

```bash
npm run prisma:generate
npm run db:migrate:local
```

### 3. Running in Development Mode

Run the backend API server and Vite frontend dev server in separate terminal windows:

```bash
# Terminal 1 — Start backend dev server (port 5050)
npm run dev:backend

# Terminal 2 — Start frontend dev server (port 5173)
npm run dev:frontend
```

Open `http://127.0.0.1:5173` in your browser to access the HomeVault application.

### 4. Production Build & Run

Build both workspace packages for production:

```bash
# Build backend TypeScript
npm run build

# Build frontend Vite app
npm run build:frontend

# Start production server
npm run start -w @homevault/backend
```

---

## PowerShell Deployment & Remote Access Scripts

HomeVault includes elevated PowerShell deployment scripts under `scripts/`:

| Script                                | Purpose                                                             |
| ------------------------------------- | ------------------------------------------------------------------- |
| `.\scripts\setup-windows.ps1`         | Creates data directories, builds backend/frontend, runs migrations. |
| `.\scripts\start-server.ps1`          | Launches the production HomeVault backend server.                   |
| `.\scripts\enable-remote-access.ps1`  | Enables secure Cloudflare Tunnel (`cloudflared tunnel`).            |
| `.\scripts\disable-remote-access.ps1` | Stops Cloudflare Tunnel process.                                    |
| `.\scripts\backup.ps1`                | Creates a full backup archive and updates backup history.           |
| `.\scripts\verify-backup.ps1`         | Validates backup archive manifests and SQLite integrity.            |

---

## Quality Gates & Verification

Run the full quality gate suite to verify type checking, linting, unit tests, and production builds:

```bash
# Type checking
npm run typecheck
npm run typecheck:frontend

# ESLint code quality
npm run lint
npm run lint:frontend

# Automated Vitest test suites (92 total tests)
npm run test
npm test -w @homevault/frontend

# Build validation
npm run build
npm run build:frontend
```

---

## Project Documentation Index

Detailed architecture, security policies, and user guides are organized under `docs/`:

- [Architecture & Tech Stack](docs/ARCHITECTURE.md)
- [Security & Threat Model](docs/SECURITY.md)
- [REST API Contract](docs/API_CONTRACT.md)
- [Database Schema](docs/DATABASE_SCHEMA.md)
- [Project Audit Report](docs/PROJECT_AUDIT.md)
- [Cleanup & Refactoring Report](docs/CLEANUP_REPORT.md)
- [Windows Installation Guide](docs/INSTALL_WINDOWS.md)
- [Mobile & Phone Access Guide](docs/PHONE_ACCESS.md)
- [Tailscale Remote Access Setup](docs/TAILSCALE_SETUP.md)
- [Backup & Disaster Recovery](docs/BACKUP_RESTORE.md)
- [Testing & Quality Gates](docs/TESTING.md)
- [Implementation Status Tracker](docs/IMPLEMENTATION_STATUS.md)
- [Issues Tracker](docs/ISSUES_FOUND.md)
- [Architecture Decisions Log](docs/DECISIONS.md)
- [Changelog](docs/CHANGELOG.md)
