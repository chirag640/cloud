# Testing

Testing must use dedicated temporary directories and must never access, modify, or delete production storage.

## Test Categories

- Unit tests.
- API integration tests.
- Filesystem security tests.
- Path-traversal tests.
- Authentication tests.
- Authorization tests.
- Upload interruption tests.
- Duplicate upload tests.
- Recycle-bin tests.
- Restore collision tests.
- Disk-full behavior tests.
- Backup verification tests.
- Mobile responsive E2E tests.
- Windows-path tests.

## Dangerous Inputs

Tests must include:

```text
..\..\Windows\System32
../../etc/passwd
C:\Windows\System32
\\server\share
file.exe.jpg
CON
PRN
AUX
NUL
COM1
LPT1
filename with trailing dot.
filename with trailing space
extremely-long-filename
```

## Required Verification Commands

Planned commands:

```powershell
npm run format:check
npm run lint
npm run typecheck
npm test
npm run test:e2e
npm run build
npm audit
```

No feature may be marked `tested` until an automated test or direct manual verification is recorded.

## Current Verified Coverage

As of 2026-07-11:

- `npm.cmd test` passed 44 backend tests across 10 test files.
- `npm.cmd run test:e2e` passed 2 Playwright tests covering desktop first-run/upload and mobile dashboard/navigation.
- `npm.cmd run format` and `npm.cmd run format:check` passed.
- `npm.cmd run typecheck`, `npm.cmd run lint`, `npm.cmd run build`, `npm.cmd run typecheck:frontend`, `npm.cmd run lint:frontend`, and `npm.cmd run build:frontend` passed.
- `npm.cmd audit --audit-level=moderate` reported 0 vulnerabilities.

On Windows PowerShell, use `npm.cmd` when the npm PowerShell shim is blocked by execution policy.
