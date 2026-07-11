# Implementation Checklist

This checklist breaks the project into controlled phases. Items must be updated in [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) as they move from pending to implemented and tested.

## Phase 1: Planning

- [x] Inspect repository baseline.
- [x] Create architecture plan.
- [x] Create threat model and security plan.
- [x] Create directory structure plan.
- [x] Create database schema contract.
- [x] Create REST API contract.
- [x] Create dependency list and justifications.
- [x] Create implementation status tracker.
- [x] Create issues tracker.
- [x] Create decision log.

## Phase 2: Backend Foundation

- [x] Scaffold npm workspace.
- [x] Scaffold backend TypeScript project.
- [x] Add config loader with strict `.env` validation.
- [x] Create Prisma schema and migrations.
- [x] Enable SQLite WAL where appropriate.
- [x] Add request IDs and structured logs.
- [x] Add error envelope and typed errors.
- [x] Add Helmet, CORS allowlist, body limits, and CSRF foundation.
- [x] Add first-run admin creation.
- [x] Add login, logout, password change, session expiration, lockout.
- [x] Add recovery codes.
- [x] Add device-session listing, remote logout, and optional new-device approval.
- [x] Add API integration tests for all auth routes.
- [x] Add local SQL migration runner to Windows setup scripts.

## Phase 3: Safe Filesystem and File Operations

- [x] Implement safe path resolver.
- [x] Reject traversal, absolute paths, UNC paths, null bytes, reserved names, trailing dot/space hazards.
- [x] Create storage directory verifier.
- [x] Create folder create/read/rename/move/copy flows.
- [x] Create file metadata list/detail/rename/move/copy flows.
- [ ] Add folder-size calculation.
- [x] Add search, sort, filter, and favorites.
- [ ] Add breadcrumb API details.
- [x] Add delete/recycle-bin folder and file flows in Phase 4.

## Phase 4: Uploads, Downloads, Media, Recycle Bin

- [x] Streaming uploads with `.partial` files.
- [x] Disk-space validation.
- [x] SHA-256 checksums.
- [x] Duplicate detection and user choice.
- [x] Authenticated download streams.
- [x] ZIP downloads with ZIP-slip protection.
- [x] Recycle bin delete, restore, permanent delete, and empty.
- [x] Recycle-bin retention cleanup.
- [x] Async thumbnail queue.
- [x] Image, video, audio, PDF, text, and unknown-file preview behavior.
- [x] Upload interruption cleanup and startup abandoned partial cleanup.

## Phase 5: Frontend

- [x] React/Vite app shell.
- [ ] First-run setup, login, password change.
- [x] File browser with grid/list layouts.
- [x] Mobile bottom navigation and desktop sidebar.
- [ ] Upload tray with progress and cancel.
- [ ] Camera/file picker support.
- [x] Gallery and previews.
- [ ] Dashboard with storage, activity, backup, and remote-access health.
- [ ] Settings for sessions, approval, theme, backup status.
- [x] Dark/light/system theme.

## Phase 6: Windows Scripts

- [x] `setup-windows.ps1`
- [x] `start.ps1`
- [x] `stop.ps1`
- [x] `install-startup-task.ps1`
- [x] `uninstall-startup-task.ps1`
- [x] `create-firewall-rule.ps1`
- [x] `remove-firewall-rule.ps1`
- [x] `backup.ps1`
- [x] `restore.ps1`
- [x] `verify-backup.ps1`
- [x] `install-tailscale-access.ps1`
- [x] `enable-remote-access.ps1`
- [x] `disable-remote-access.ps1`
- [x] `remote-access-status.ps1`

## Phase 7: Tests

- [x] Unit tests.
- [x] API integration tests.
- [x] Filesystem security tests.
- [x] Path traversal tests.
- [x] Authentication and authorization tests.
- [x] Upload interruption tests.
- [x] Duplicate upload tests.
- [x] Recycle-bin tests.
- [x] Restore collision tests.
- [x] Disk-full behavior tests.
- [x] Backup verification tests.
- [x] Mobile responsive E2E tests.
- [x] Windows-path tests.

## Phase 8: Verification

- [x] Formatting.
- [x] Linting.
- [x] Type checking.
- [x] Unit and integration tests.
- [x] Playwright tests.
- [x] Production build.
- [x] Dependency audit.
- [ ] Manual upload/download/restart workflow.

## Phase 9: Final Review

- [ ] Review security problems.
- [ ] Review data-loss risks.
- [ ] Review broken paths.
- [ ] Review missing error handling.
- [ ] Review Windows compatibility.
- [ ] Review mobile usability.
- [ ] Review unnecessary dependencies.
- [ ] Review hardcoded values.
- [ ] Review docs against actual behavior.
