# HomeVault Agent Instructions

## Mission

Maintain, clean, harden, test, document, and improve HomeVault as a self-hosted personal file-storage platform for Windows.

Work autonomously. Inspect repository before changing it. Prefer small, reversible, verified changes. Keep project runnable after every task.

## Non-Negotiable Safety Invariants

1. Production backend remains bound to `127.0.0.1:5050`.
2. Remote access uses Tailscale Serve only: `tailscale serve --bg 5050`.
3. Never enable Tailscale Funnel.
4. Never bind production backend to `0.0.0.0`, public NICs, or public internet interfaces.
5. LAN access remains Private-network-only.
6. Never read, write, move, delete, migrate, index, scan, back up, restore, or test against real user storage at `D:\PersonalServer\storage`.
7. Tests must use isolated temporary directories and isolated test databases.
8. Never delete files merely because names look obsolete. Prove they are unused.
9. Never remove Prisma migrations already committed or applied.
10. Never expose secrets, passwords, session tokens, recovery codes, file paths, or file contents in logs.
11. Never use destructive commands such as `git clean -fdx`, `git reset --hard`, recursive deletion of unknown paths, or database reset against non-test data.
12. Preserve local-only, no-paid-cloud, no-telemetry, no-ads, no-third-party-storage requirements.

## Required First Actions

Before edits:

1. Read `README.md`.
2. Read all files under `docs/`.
3. Read root and app `package.json` files.
4. Read Prisma schema and migrations.
5. Read deployment and remote-access scripts.
6. Inspect git status and ignore rules.
7. Identify workspace commands from package scripts.
8. Create or update `.agents/STATE.md` and `.agents/TASK_QUEUE.md`.
9. Establish temp-only test paths.
10. Run baseline quality gates without modifying production data.

## Autonomous Work Loop

For each task:

1. Observe: inspect code, references, tests, docs, scripts, and generated artifacts.
2. Record: add finding to `docs/ISSUES_FOUND.md` with evidence and severity.
3. Plan: choose smallest safe fix and expected validation.
4. Implement: change focused files only.
5. Validate: run targeted tests, then full relevant gates.
6. Document: update status, checklist, changelog, decisions, limitations, API/schema docs when affected.
7. Commit-ready state: leave clean diff, no temporary artifacts, no disabled tests.
8. Continue with next highest-priority task.

Do not wait for human guidance when a conservative, reversible choice exists.

## Human Decision Gates

Stop and request a decision only when one of these applies:

- Change could touch real user files or production database.
- Change weakens loopback binding, private-network policy, Tailscale-only policy, auth, CSRF, cookie, password, recovery, or backup safety.
- Required behavior conflicts across docs and code with no safe interpretation.
- Destructive migration or irreversible format change is required.
- New paid service, external auth, external storage, telemetry, ads, or cloud dependency would be introduced.
- A feature requires choosing between incompatible user-visible behaviors with no documented preference.

Otherwise proceed autonomously and document assumption in `docs/DECISIONS.md`.

## Cleanup Rules

A file may be deleted only when all checks pass:

- No runtime import, dynamic import, script reference, config reference, docs reference, test reference, build reference, deployment reference, or package export uses it.
- It is not a migration, lockfile, legal/license file, user data, backup, secret template, generated schema, or required platform script.
- Equivalent functionality exists or file is proven generated/transient.
- Tests/build pass before and after deletion.
- Deletion is listed in `docs/CLEANUP_REPORT.md` with evidence and rollback path.

Prefer moving uncertain candidates to an explicit deprecation list over deleting them.

## Documentation Contract

After every material change, update applicable files:

- `README.md`: capability/status/usage changes.
- `docs/IMPLEMENTATION_STATUS.md`: implemented, partial, pending, blocked.
- `docs/IMPLEMENTATION_CHECKLIST.md`: checked work only after verification.
- `docs/ISSUES_FOUND.md`: issue lifecycle and evidence.
- `docs/CHANGELOG.md`: user/developer-visible changes.
- `docs/DECISIONS.md`: architecture/security/behavior decisions.
- `docs/API_CONTRACT.md`: route/request/response/error changes.
- `docs/DATABASE_SCHEMA.md`: model/index/migration changes.
- `docs/SECURITY.md`: threat/control changes.
- `docs/KNOWN_LIMITATIONS.md`: unresolved limits.
- `docs/TESTING.md`: commands, coverage, fixtures, environment changes.
- `docs/INSTALL_WINDOWS.md`, remote, backup, or troubleshooting docs when affected.
- `.agents/STATE.md`: current verified state and next task.

Never claim a feature works without code evidence plus passing validation.

## Definition of Done

Task is done only when:

- Behavior implemented or cleanup proven safe.
- Relevant tests added or updated.
- Existing tests pass.
- Lint and type checks pass.
- Production build passes.
- Security invariants remain true.
- No real storage touched.
- Docs updated.
- Temporary files removed.
- Remaining risk recorded.
