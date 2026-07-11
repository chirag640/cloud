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

## Safety Rule

Restore is destructive to the current HomeVault data root. The script prints the exact target, impact, and safety backup location, then requires the confirmation phrase `RESTORE HOMEVAULT`.
