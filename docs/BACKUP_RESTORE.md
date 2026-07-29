# Backup and Restore

HomeVault data on the storage partition is not a backup. Use an external physical drive for backups.

## Scripts

```text
scripts\backup.ps1
scripts\restore.ps1
scripts\verify-backup.ps1
```

## Backup Behavior

The backup script must:

- Accept an external-drive destination.
- Detect insufficient destination space.
- Stop HomeVault before copying data so SQLite writes are quiesced, then restart it if it was running.
- Back up the SQLite database correctly.
- Copy storage files.
- Copy configuration while excluding active secrets where appropriate.
- Maintain dated backup directories.
- Generate a checksum manifest.
- Produce a readable log.
- Record completed or failed backup history for the dashboard and Settings view.
- Never delete old backups unless an explicit retention option is supplied.

## Restore Behavior

The restore script must:

- Require explicit confirmation.
- Validate checksum manifest.
- Create a safety backup before replacing current data.
- Restore database and storage consistently.
- Print a clear result.

## Verification Behavior

The verification script must:

- Verify backup structure.
- Compare checksums.
- Test SQLite integrity.
- Report missing or corrupt files.
- Record verified or failed verification history for the dashboard and Settings view.

Settings can start a verification job for an existing backup record. The backend only uses the stored backup path from that record, runs one verification job at a time, and records the result through the same script history path.

## Backup History

`backup.ps1` and `verify-backup.ps1` update the local `BackupRecord` table through the built backend CLI at `apps\backend\dist\backups\recordBackup.js`. If the built CLI is missing, the shared script helper builds the backend before recording. Backup history recording is best-effort: a valid backup or verification result is still printed even if history recording fails.

## Web UI Boundary

The web UI does not start new backups yet. `backup.ps1` intentionally stops HomeVault before copying data so SQLite writes are quiesced; a request handled by HomeVault should not launch a script that may stop the same server. UI-managed backup creation needs an external supervisor or a Node backup implementation that can safely quiesce writes without terminating the active request.

## Safety Rule

Restore is destructive to the current HomeVault data root. The script prints the exact target, impact, and safety backup location, then requires the confirmation phrase `RESTORE HOMEVAULT`.
