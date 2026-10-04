# HomeVault Project State

## Current Task
- **Structure Simplification & Desktop Fix Completed:**
  1. **Structure Audit & Clean Minimization:**
     - Proved 0 references and safely removed redundant wrapper `apps/backend/src/files/db.ts`, consolidating `DbClient` type into `apps/backend/src/database/client.ts`.
     - Eliminated redundant single-file directory `apps/backend/src/middleware/`, moving `context.ts` into `apps/backend/src/http/context.ts` where all HTTP middlewares cohesively live.
     - Safely removed unused legacy components `Metric.tsx` and `StatusBand.tsx`.
  2. **Desktop Root Cause Diagnosis & Fix:**
     - **Binary Execution:** Diagnosed unextracted electron zip in cache and unwritten/untrimmed `path.txt`. Extracted binary and linked `electron.exe` to `node_modules/electron/dist/electron.exe`.
     - **Autonomous Backend Lifecycle:** Enhanced `apps/desktop/src/main.ts` to automatically detect if backend on `127.0.0.1:5050` is running; if not, spawns `apps/backend/dist/index.js` as a managed child process and polls `/api/health` until healthy before displaying the UI. Cleanly tears down process tree on exit.
     - **Packaging Pipeline:** Updated root `package.json` `"build:desktop"` to ensure backend and frontend distributions are compiled before building desktop.
     - **Web/Desktop Clean Boundary:** Created `apps/frontend/src/desktopBridge.ts` providing clean boundary interfaces and native Windows storage folder opening in Settings without affecting normal web/mobile browsers.
  3. **Documentation:**
     - Updated `docs/ARCHITECTURE.md` and `docs/CLEANUP_REPORT.md` with factual records of removed files, merged types, moved modules, and desktop root causes.

## Verified Invariants
- Production backend remains bound strictly to `127.0.0.1:5050`
- Tailscale Serve remote-access invariant preserved (never Funnel)
- Real storage at `D:\PersonalServer\storage` untouched
- Zero secrets in code, logs, or repositories
- Baseline Quality Gates:
  * Backend TypeScript: PASS (`npm run typecheck` - 0 errors)
  * Frontend TypeScript: PASS (`npm run typecheck:frontend` - 0 errors)
  * Backend ESLint: PASS (`npm run lint` - 0 errors, 0 warnings)
  * Frontend ESLint: PASS (`npm run lint:frontend` - 0 errors, 0 warnings)
  * Backend Vitest: PASS (17 test files, 84 tests passing)
  * Frontend Vitest: PASS (3 test files, 13 tests passing)
  * Playwright E2E Suite: PASS (all 5 specs passing)
  * Full Desktop Build: PASS (`npm run build:desktop` compiles backend, frontend, and desktop)
  * Live Desktop Execution: PASS (Electron GUI, system tray, and IPC running)
