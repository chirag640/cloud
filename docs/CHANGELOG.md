# Changelog

## Unreleased

- Implemented Phase 2 backend foundation with npm workspace, TypeScript Express server, Prisma schema, checked-in SQLite migration SQL, local SQL migration runner, strict config loader, request IDs, structured logging, security middleware, CSRF, authentication/session/recovery-code routes, and system health/network routes.
- Added Phase 2 tests for config, password security, safe path handling, and local SQL migration parsing.
- Implemented Phase 3 backend file/folder foundation with safe storage helpers, folder create/list/get/rename/move/copy, file metadata list/detail/rename/move/copy, search, favorites, and integration tests using isolated SQLite and physical test files.
- Implemented Phase 4 backend upload/download/recycle slice with streaming multipart uploads, `.partial` temp files, SHA-256 checksums, duplicate check/cancel behavior, authenticated file downloads, ZIP downloads with sanitized entries, browser previews, recycle-bin delete/restore/permanent delete/empty, and integration tests.
- Completed the Phase 4 backend reliability/media remainder with upload disk-space checks, startup abandoned partial cleanup, recycle-bin retention cleanup, async thumbnail generation, authenticated thumbnail streaming, and realpath validation before file reads.
- Implemented Phase 5 responsive React/Vite frontend with first-run setup/login, file browser, gallery/previews, recycle bin, dashboard remote-access health, session listing/logout, mobile bottom navigation, desktop sidebar, and dark/light/system theme.
- Implemented Phase 6 Windows PowerShell scripts for setup, start/stop, scheduled task install/uninstall, Private-profile firewall and LAN relay, backup/restore/verify, and Tailscale Serve remote access.
- Added recursive folder-size calculation to file/folder API responses and frontend folder rows.
- Added authenticated `/api/v1/dashboard` metrics for storage, active/recycle usage, file/folder/media counts, recent uploads, recent activity, and latest backup status.
- Added browser drag/drop upload, upload progress/cancel controls, and phone camera upload picker support.
- Implemented Phase 7 backend unit, API integration, filesystem security, auth, duplicate upload, recycle-bin, disk-full simulation, backup verification, and Windows-path tests.
- Added Playwright E2E coverage with a custom Windows-safe local test server runner for desktop first-run/upload and mobile dashboard/navigation checks.
- Added local `.env` loading for production Node startup and the local migration runner.
- Added a SQLite integrity-check CLI used by backup verification.
- Enforced production runtime binding to `127.0.0.1:5050`.
- Centralized detailed documentation and project trackers under `docs\`, leaving `README.md` as the root documentation entry point.
- Verified type checking, tests, linting, production backend build, local migration idempotency, Prisma client generation, and dependency audit.
- Added Phase 1 architecture, security, API, schema, dependency, setup, remote-access, backup, testing, limitation, and troubleshooting documentation.
- Added implementation status tracker.
- Added issues tracker.
- Added decision log.
