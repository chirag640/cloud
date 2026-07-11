# HomeVault

HomeVault is a self-hosted personal file-storage platform for a Windows laptop. It keeps files, metadata, credentials, logs, thumbnails, backups, and configuration on the user's own machine, with no paid cloud service, hosted database, external authentication provider, telemetry, ads, or third-party storage.

Current status: backend foundations, file operations, uploads/downloads, recycle bin, responsive frontend, Windows deployment scripts, backend automated coverage, and Playwright browser smoke tests are implemented. Final manual Windows/admin verification is still in progress.

## Safety Position

- Production backend target: `127.0.0.1:5050`.
- Remote access target: Tailscale Serve using `tailscale serve --bg 5050`.
- Tailscale Funnel must never be enabled.
- LAN access must remain Private-network-only and must not bind the backend directly to public interfaces.
- No real user storage under `D:\PersonalServer\storage` will be touched during development or tests.

## Phase Plan

1. Architecture, requirements, threat model, schema, API contract, dependency list, checklist.
2. Backend foundation, configuration, database, authentication, logging, security middleware.
3. Safe filesystem abstraction and file/folder operations.
4. Uploads, downloads, checksums, duplicate detection, recycle bin, thumbnails, previews.
5. Responsive frontend and mobile layouts.
6. Backup, restore, startup, firewall, and Tailscale PowerShell scripts.
7. Automated tests and security tests.
8. Linting, type checking, tests, production build, audit, workflow verification.
9. Whole-project review and fixes.

## Project Trackers

- [Implementation Status](docs/IMPLEMENTATION_STATUS.md)
- [Issues Found](docs/ISSUES_FOUND.md)
- [Decisions](docs/DECISIONS.md)

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Security](docs/SECURITY.md)
- [API Contract](docs/API_CONTRACT.md)
- [Database Schema](docs/DATABASE_SCHEMA.md)
- [Dependencies](docs/DEPENDENCIES.md)
- [Implementation Checklist](docs/IMPLEMENTATION_CHECKLIST.md)
- [Windows Install](docs/INSTALL_WINDOWS.md)
- [Phone Access](docs/PHONE_ACCESS.md)
- [Backup and Restore](docs/BACKUP_RESTORE.md)
- [Troubleshooting](docs/TROUBLESHOOTING.md)
- [Testing](docs/TESTING.md)
- [Remote Access](docs/REMOTE_ACCESS.md)
- [Tailscale Setup](docs/TAILSCALE_SETUP.md)
- [Remote Security](docs/REMOTE_SECURITY.md)
- [Remote Troubleshooting](docs/REMOTE_TROUBLESHOOTING.md)
- [Known Limitations](docs/KNOWN_LIMITATIONS.md)
- [Changelog](docs/CHANGELOG.md)
