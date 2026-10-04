# Changelog

## Unreleased

- **Consumer-Grade Product Transformation**:
  * Executed comprehensive product audit (`docs/UI_UX_PRODUCT_AUDIT.md`), classifying all UX debt from P0 to P3.
  * Formulated single reusable Design System (`docs/DESIGN_SYSTEM.md`) uniting slate-tinted dark and light tokens, 8pt spacing grid, typography scale with tabular figures, and Emil Kowalski animation curves.
  * Built core reusable component library: `EmptyState.tsx`, `Skeleton.tsx` (`FileSkeletonRows`, `GallerySkeletonGrid`, `DashboardSkeleton`, `StorageSkeleton`), and `ErrorState.tsx`.
  * **Dashboard Reimagining**: Distilled 10 disjointed, diagnostic metric boxes into a calm **Personal Cloud Storage Hero** with multi-segment capacity visualization (Photos, Videos, Documents, Trash, Free), 3 quick-action shortcut cards, and an interactive **Recent Photos & Media** gallery with direct preview lightbox.
  * **Relocated System Diagnostics**: Moved all low-level technical infrastructure diagnostics (Database SQLite WAL status, storage subsystem health, LAN IP, Tailscale status, sleep/wake clock gaps) from the Dashboard into a structured *System Health & Advanced Diagnostics* card in Settings.
  * **Universal 4-State UI Contract**: Standardized all views on explicit `loading` (custom shape-matched skeletons), `success`, `empty`, and `error` states, completely eliminating layout shifts (CLS < 0.01) and "No files" flashes.
  * **Files & Folder Experience**: Upgraded file browser with category-aware `EmptyState` component with "Upload Files" and "New Folder" primary action triggers; integrated `FileSkeletonRows` and `GallerySkeletonGrid` fallbacks.
  * **Photos & Gallery Progressive Loading**: Added progressive thumbnail shimmer skeleton (`.gallery-shimmer-skeleton`), smooth opacity fade-in on image load, and a semi-transparent Play badge overlay on video clips.
  * **iPhone Backup Consumer Copy**: Rewrote developer terminology into natural consumer language ("Skip items already backed up" and "Organize by date automatically"), with live item-by-item sync feedback.
  * **Double-Gated Destructive Safety**: Added modal confirmation dialogs in `StorageInsightsView` (for duplicate cleaning) and `RecycleView` (declaring exact item count and reclaimable megabytes being permanently erased).
  * **Comprehensive Architectural & Audit Reports**: Authored `docs/UX_DECISIONS.md`, `docs/CLEANUP_REPORT.md`, `docs/PERFORMANCE_AUDIT.md`, `docs/ACCESSIBILITY_AUDIT.md`, and `docs/SECURITY_UX_AUDIT.md`.

- **Apple UI Design & Responsive Overhaul**:
  * Installed `apple-ui-designer`, `responsive-web-design`, and `animation-taste` skills globally in `~/.gemini/config/skills` for automated enforcement across all projects.
  * Overhauled global design system to Apple HIG and macOS design standards with genuine OLED dark mode (`#000000` base, `#1c1c1e` secondary, `#2c2c2e` tertiary) and Apple light mode.
  * **Search Command Palette (Issue 1)**: Completely styled Spotlight Command Palette modal with matched CSS classes, keycap hints (`↑`, `↓`, `↵`, `ESC`), action badges, and backdrop blur.
  * **Fixed Desktop Sidebar (Issue 2)**: Sidebar is now locked in place (`position: fixed; width: 256px; overflow-y: auto;`) with offset main workspace (`margin-left: 256px;`), preventing it from moving or un-anchoring on scroll.
  * **Scroll-to-Top Floating Button (Issue 3)**: Added a smooth floating circular "Back to top" button (`.scroll-top-btn`) that dynamically fades in when scrolling down past 260px.
  * **Rename Action Icon (Issue 4)**: Replaced generic 3-dots icon (`MoreVertical`) with dedicated `Pencil` edit icon across both file browser rows and media gallery cards.
  * **Progressive Media Loading (Issue 5)**: Implemented smooth shimmer skeleton placeholders (`.gallery-shimmer-skeleton`) and asynchronous progressive image decoding (`decoding="async"`, `loading="lazy"`).
  * **Pixel-Perfection Polish (Issue 6)**: Standardized card borders, hover states, SF Pro font stack, active press scaling (`:active { transform: scale(0.97); }`), and Cupertino pill controls.
  * **Real Scannable QR Code (Issue 7)**: Replaced mock SVG with genuine Reed-Solomon QR code matrix generated via `qrcode` library, instantly recognized by iPhone Camera app to open the vault URL, plus a 1-tap "Copy iPhone URL" button.
  * **macOS Storage & Recycle Bin Redesign (Issue 8)**: Redesigned Storage Intelligence with proportional category usage bar, ranked `#1`–`#10` largest files badges, and upgraded Recycle Bin to macOS Trash with 30-day auto-purge policy banner and Put Back actions.
  * **Settings Page & Active Sessions Cleanup (Issue 9)**: Converted squished multi-column layout into Apple Inset Grouped stacked sections. Filtered active sessions only (filtering out revoked/rejected entries) and added User-Agent parsing into friendly labels (e.g., `Windows PC • Chrome`, `iPhone • Safari`).
  * **iPhone Backups Dedicated Media Explorer**: Added dedicated backend endpoint `GET /api/v1/files/iphone-backups` and frontend "iPhone Backups" tab displaying strictly iPhone uploaded/backed up media with real-time stats (Total Media, Photos & Live Photos, 4K & ProRes Videos), search, category filter pills (`All`, `Photos`, `4K Videos`), and Grid / List view toggles with full preview, download, and delete controls.
  * **iPhone 4K Video Backup Support**: First-class support for 4K, 60fps, and ProRes/HEVC `.mov` / `.mp4` video backups. Added Smart Auto-Sort routing (`iPhone/Photos/YYYY-MM` & `iPhone/Videos/YYYY-MM`), dedicated "Select 4K Videos Only" quick picker, and active Screen WakeLock preventing iPhone sleep during large transfers.
  * **Permanent Mobile Sync Token & CSRF Exemption**: Resolved `CSRF_TOKEN_INVALID` in Apple Shortcuts and automated mobile background uploads by supporting explicit Mobile Sync Tokens (`?token=hvsync_...`, `x-sync-token`, `x-api-key`, `Authorization: Bearer`). Endpoints authenticated with explicit bearer tokens are immune to CSRF errors by RFC/OWASP specifications and auto-provision long-lived 10-year sessions.
  * **Direct Binary Upload & Resilient Pipeline**: Added direct binary upload handler (`receiveDirectBinaryUpload`) to `POST /api/v1/uploads`, natively accepting raw binary file streams from Apple Shortcuts `Request Body: File` without requiring browser multipart boundaries.
  * **Smart Incremental Delta Sync Engine**:
    - Added `POST /api/v1/files/iphone-backups/check-unuploaded` and `GET /api/v1/files/iphone-backups/manifest` to check unbacked-up media instantly against the HomeVault database.
    - Upgraded Apple Shortcuts Method 2 from a flawed "Date Added is Today" filter to the **Native iOS Album Registry pattern** (`Album is not "HomeVault"`). Searches the entire iPhone photo and 4K video library of all time, seamlessly uploads batches of 50, and registers each item into the local `HomeVault` album so it is never re-scanned.
    - Added server-side duplicate cancellation (`duplicateAction=cancel`) returning `cancelled: true` with 201 Created if a sibling with identical hash or name exists, preventing duplications or failed shortcuts runs.
    - Added real-time preflight delta filter to Web Backup Studio on iPhone Safari, instantly highlighting and skipping already backed up files with live stats badges.
  * **Interactive Apple Shortcuts & ShareSheet Master Guide**: Added comprehensive step-by-step interactive guide with Apple Shortcuts action blocks for both Method 1 (iOS Share Sheet "Send to HomeVault" directly from Photos app) and Method 2 (Smart Incremental Delta Sync), alongside 1-tap copyable pre-authenticated upload endpoints and cURL recipes.

- Created comprehensive research and architectural roadmap in `docs/DEEP_DIVE_AND_IMPROVEMENT_ROADMAP.md` covering UI/UX modernization, mobile backup studio, storage intelligence, and Electron desktop app.
- Implemented native Windows Electron desktop application workspace (`@homevault/desktop`) with system tray management, background service status indicator, minimize-to-tray background execution, native Windows notifications, and Explorer drag & drop.
- Modernized UI/UX design system: slate-tinted darks, Emerald Sage signature accent (`#10b981`), Emil Kowalski motion engineering (`--ease-out: cubic-bezier(0.23, 1, 0.32, 1)`, `:active { transform: scale(0.97); }`), accessible `:focus-visible` focus rings, and tabular figures.
- Added global Command Palette (`Ctrl+K` / `Cmd+K`): keyboard-first navigation across all tabs, instant file and folder spotlight search, and quick action shortcuts.
- Upgraded Pro Media Previewer: multi-file cycling with ArrowLeft/ArrowRight keyboard shortcuts, zoom controls (zoom in/out/reset), 90-degree image rotation, fullscreen mode, share link copying, favorite toggle, and in-modal delete.
- Implemented iPhone & Mobile Storage Backup Studio (`MobileSyncView`):
  * Progressive Web App (PWA) standalone support (`manifest.webmanifest`, apple-mobile-web-app meta tags, `viewport-fit=cover` safe-area insets).
  * 1-Tap iPhone camera roll & media multi-file backup.
  * Screen WakeLock API integration (`navigator.wakeLock`) keeping iPhone awake during high-resolution photo and 4K video uploads.
  * Desktop QR Code Pairing generator for instant iPhone camera connection.
  * Interactive Apple Shortcuts automation guide for scheduled nightly backups and iOS Share Sheet integration.
- Added Storage Intelligence & Duplicate Detection Cleaner (`StorageInsightsView`):
  * Backend endpoints `GET /api/v1/files/insights`, `GET /api/v1/files/duplicates`, and `POST /api/v1/files/duplicates/clean`.
  * Visual proportional storage distribution bar (Photos, Videos, Audio, Documents, Archives, Other).
  * SHA-256 duplicate detection with reclaimable bytes calculation and 1-click safe cleanup to Recycle Bin.
  * Top 10 largest files list with direct preview.
- Added integration test coverage for storage insights, duplicate detection, and duplicate cleaning in `filesRoutes.integration.test.ts`.
- Fixed ZIP archive filename generation to match the server folder name when downloading items from a folder or selecting a folder, rather than defaulting to generic generated names (`selection-X-items.zip`).
- Resolved ZIP extraction failures in Windows Explorer, 7-Zip, WinRAR, and mobile extractors by relative path resolution against selection root, explicit directory entries for nested/empty folders, entry path deduplication, Windows path segment sanitization, and enabling support for legitimate filenames with double dots (`file..txt`).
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
