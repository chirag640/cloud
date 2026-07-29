# Changelog

## Unreleased

- Replaced Tailscale Serve remote access with Cloudflare Tunnel (`cloudflared`). Scripts `enable-remote-access.ps1`, `disable-remote-access.ps1`, `remote-access-status.ps1`, and `install-cloudflared-access.ps1` updated. Backend `remoteAccess.ts` and frontend `systemUtils.ts`/`api.ts` updated for new status fields.
- Removed all agent-internal planning and tracking documents from the repository (`docs/AUTONOMOUS_IMPROVEMENT_PLAN.md`, `docs/CURRENT_PROJECT_ASSESSMENT.md`, `docs/DOC_UPDATE_MATRIX.md`, `docs/HUMAN_INTERVENTION_POLICY.md`, `docs/QUALITY_GATES.md`, `docs/FEATURE_ROADMAP.md`, `docs/CLEANUP_POLICY.md`, `docs/PROJECT_AUDIT.md`, `docs/IMPLEMENTATION_CHECKLIST.md`, `docs/IMPLEMENTATION_STATUS.md`, `docs/MANUAL_WINDOWS_VERIFICATION.md`, `docs/ISSUES_FOUND.md`).
- Removed `docs/TAILSCALE_SETUP.md` (replaced by Cloudflare Tunnel).
- Removed `MASTER_CLEANUP_AND_IMPROVEMENT_PROMPT.md`, `INSTALL_AGENT_PACK.md`, `.agents/*` tracking files, `templates/*` and stale `debug.log`/`test-results`.
- Removed `scripts/install-tailscale-access.ps1` (now `install-cloudflared-access.ps1`).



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
- Added fail-closed data safety guard in `loadConfig` preventing test/dev code from targeting production path `D:\PersonalServer\storage`.
- Expanded safe path handling tests to verify extended Windows reserved device names with file extensions (`CON.txt`, `NUL.dat`, `com1.png`).
- Executed full repository audit and created `docs/CLEANUP_REPORT.md` documenting reference checks and zero-deletion safety invariants.
- Updated `.agents/STATE.md` and `.agents/TASK_QUEUE.md` tracking verified quality gate execution results.
- Verified all 8 automated quality gates (Backend TypeCheck, Frontend TypeCheck, Backend ESLint, Frontend ESLint, 76 Backend Vitest tests, 13 Frontend Vitest tests, Backend Build, Frontend Build).
