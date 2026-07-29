# API Contract

All primary API routes are versioned under `/api/v1`. Responses use a consistent envelope.

## Response Format

Success:

```json
{
  "ok": true,
  "data": {},
  "requestId": "req_..."
}
```

Error:

```json
{
  "ok": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "A safe, user-readable message.",
    "details": {}
  },
  "requestId": "req_..."
}
```

Errors must not expose stack traces, secrets, physical absolute paths, SQL internals, or file contents.

## Authentication

| Method | Route                               | Purpose                                         |
| ------ | ----------------------------------- | ----------------------------------------------- |
| GET    | `/api/v1/auth/setup-status`         | Check if first admin is needed.                 |
| POST   | `/api/v1/auth/setup`                | Create first admin and optional recovery codes. |
| POST   | `/api/v1/auth/login`                | Login with local username/password.             |
| POST   | `/api/v1/auth/logout`               | Revoke current session.                         |
| POST   | `/api/v1/auth/logout-all`           | Revoke all other sessions.                      |
| GET    | `/api/v1/auth/session`              | Get current session and user.                   |
| GET    | `/api/v1/auth/sessions`             | List device sessions.                           |
| DELETE | `/api/v1/auth/sessions/:id`         | Remote logout for a device session.             |
| POST   | `/api/v1/auth/sessions/:id/approve` | Approve pending device session.                 |
| POST   | `/api/v1/auth/sessions/:id/reject`  | Reject pending device session.                  |
| POST   | `/api/v1/auth/change-password`      | Change password.                                |
| POST   | `/api/v1/auth/recovery-codes`       | Generate replacement recovery codes.            |
| POST   | `/api/v1/auth/recover`              | Recover account using a recovery code.          |

First-admin setup is single-writer: `/api/v1/auth/setup` creates a `setup.completed` sentinel inside the same transaction as the first admin account. Concurrent setup attempts return one `201` response and `409 SETUP_ALREADY_COMPLETE` for the losing request.

## Files and Folders

| Method | Route                      | Purpose                                                                     |
| ------ | -------------------------- | --------------------------------------------------------------------------- |
| GET    | `/api/v1/files`            | List folder contents with sort, filter, search, and recursive folder sizes. |
| GET    | `/api/v1/files/:id`        | Get file details.                                                           |
| PATCH  | `/api/v1/files/:id`        | Rename, favorite metadata, or update safe metadata.                         |
| POST   | `/api/v1/files/:id/move`   | Move file to folder.                                                        |
| POST   | `/api/v1/files/:id/copy`   | Copy file to folder.                                                        |
| DELETE | `/api/v1/files/:id`        | Move file to recycle bin.                                                   |
| GET    | `/api/v1/folders/:id`      | Get folder details with recursive size.                                     |
| POST   | `/api/v1/folders`          | Create folder.                                                              |
| PATCH  | `/api/v1/folders/:id`      | Rename folder.                                                              |
| POST   | `/api/v1/folders/:id/move` | Move folder.                                                                |
| POST   | `/api/v1/folders/:id/copy` | Copy folder.                                                                |
| DELETE | `/api/v1/folders/:id`      | Move folder tree to recycle bin.                                            |

## Uploads

| Method | Route                             | Purpose                                                             |
| ------ | --------------------------------- | ------------------------------------------------------------------- |
| POST   | `/api/v1/uploads/check-duplicate` | Check size + SHA-256 before upload when the browser can provide it. |
| POST   | `/api/v1/uploads`                 | Start streaming upload into a folder.                               |
| GET    | `/api/v1/uploads/:id`             | Get upload status.                                                  |
| DELETE | `/api/v1/uploads/:id`             | Cancel upload where practical and clean partial file.               |

Duplicate responses include existing file location and user choices: keep both or cancel.

`POST /api/v1/uploads` accepts these query parameters:

- `parentId`: optional folder id. Omit or pass `null` to upload at root.
- `duplicateAction`: `keep` or `cancel`.
- `collection`: `files` or `gallery`. Gallery uploads accept only images, videos, HEIC, and HEIF.

Multipart folder uploads preserve browser-provided relative paths by sending a `paths` field before each `files` part:

```http
POST /api/v1/uploads?collection=gallery&duplicateAction=keep
Content-Type: multipart/form-data

paths=Vacation/July/photo.heic
files=@photo.heic
```

Empty directories are not sent to `POST /api/v1/uploads`. When the Files UI receives empty directories from browser drag-and-drop directory entries, it creates them with `POST /api/v1/folders` before uploading any files. Browser folder-picker selections may still omit empty directories entirely.

The backend enforces both per-file and request-wide upload byte limits during streaming.

ZIP downloads are also bounded before streaming. A selection with more than 1,000 files returns `413 ZIP_TOO_MANY_FILES`; a selection whose total stored bytes exceed the configured upload-size limit returns `413 ZIP_TOO_LARGE`.

## Downloads and Previews

| Method | Route                          | Purpose                                 |
| ------ | ------------------------------ | --------------------------------------- |
| GET    | `/api/v1/downloads/files/:id`  | Authenticated file download.            |
| POST   | `/api/v1/downloads/zip`        | Download selected files/folders as ZIP. |
| GET    | `/api/v1/previews/files/:id`   | Browser-supported preview stream.       |
| GET    | `/api/v1/thumbnails/files/:id` | Authenticated thumbnail stream.         |

Text-like previews are served as inert `text/plain; charset=utf-8`, except JSON which is served as `application/json; charset=utf-8`. Preview responses allow same-origin framing only for the app UI and use a restrictive CSP with scripts disabled.

Serialized file objects include a backend-derived preview capability so clients do not need to duplicate MIME/extension rules:

```json
{
  "preview": {
    "kind": "image | video | audio | pdf | text | none",
    "thumbnail": true
  }
}
```

HEIC/HEIF preview conversion failures return `422 PREVIEW_CONVERSION_FAILED`; unsupported file types return `415 PREVIEW_UNSUPPORTED`.

## Search, Favorites, Recycle Bin

| Method | Route                             | Purpose                                         |
| ------ | --------------------------------- | ----------------------------------------------- |
| GET    | `/api/v1/search`                  | Search by filename and filters.                 |
| GET    | `/api/v1/favorites`               | List favorites.                                 |
| POST   | `/api/v1/favorites`               | Add favorite.                                   |
| DELETE | `/api/v1/favorites/:id`           | Remove favorite.                                |
| GET    | `/api/v1/recycle-bin`             | List deleted files/folders.                     |
| POST   | `/api/v1/recycle-bin/:id/restore` | Restore with collision handling.                |
| DELETE | `/api/v1/recycle-bin/:id`         | Permanently delete one item after confirmation. |
| POST   | `/api/v1/recycle-bin/empty`       | Empty recycle bin after confirmation.           |

`GET /api/v1/search` requires `q` and accepts optional `collection=files|gallery`. Gallery searches return only Gallery files; Files searches return folders plus files in the Files collection.

## Dashboard and System

| Method | Route                          | Purpose                                                                                       |
| ------ | ------------------------------ | --------------------------------------------------------------------------------------------- |
| GET    | `/api/health`                  | Public minimal liveness response for scripts and smoke checks.                                |
| GET    | `/api/v1/dashboard`            | Storage totals, file/folder/media counts, recent uploads, recent activity, and backup status. |
| GET    | `/api/v1/activity`             | Paginated activity log.                                                                       |
| GET    | `/api/v1/settings`             | Read safe settings.                                                                           |
| PATCH  | `/api/v1/settings`             | Update safe settings.                                                                         |
| GET    | `/api/v1/system/health`        | Authenticated backend, DB, storage, queue, and config health.                                 |
| GET    | `/api/v1/system/network-info`  | Authenticated safe local network info.                                                        |
| GET    | `/api/v1/system/remote-access` | Authenticated Tailscale installation, connection, Serve, URL, and LAN relay status.           |

Folder responses include a string `size` field containing recursive active file bytes below that folder. Dashboard storage byte fields are strings so large NTFS volumes and file collections are not truncated by JavaScript number limits.

`GET /api/v1/files` includes `breadcrumbs`, starting with `{ "id": null, "name": "Files" }` and ending at the requested `parentId`.

`network-info` must return only safe local information, such as local hostname, LAN IPv4 candidates, active port, and network profile hints. It must not return public IP address, secrets, tokens, or full adapter dumps. Detailed system routes require an approved HomeVault session; the old unversioned `/api/system/network-info` alias is intentionally not exposed.

## Backups

| Method | Route                        | Purpose                                                 |
| ------ | ---------------------------- | ------------------------------------------------------- |
| GET    | `/api/v1/backups`            | List backup records.                                    |
| POST   | `/api/v1/backups/record`     | Record a script-run backup result.                      |
| GET    | `/api/v1/backups/status`     | Show latest backup and verification status.             |
| GET    | `/api/v1/backups/jobs`       | List recent in-process backup jobs.                     |
| GET    | `/api/v1/backups/jobs/:id`   | Get one backup job.                                     |
| POST   | `/api/v1/backups/:id/verify` | Start a verification job for an existing backup record. |

All backup routes require an approved HomeVault session. `GET /api/v1/backups` accepts `limit` from 1 to 100 and returns newest records first.

`POST /api/v1/backups/record` accepts:

- `destinationPath`: backup destination path.
- `backupPath`: created backup directory path.
- `status`: `started`, `completed`, `verified`, or `failed`.
- `manifestSha256`: optional 64-character SHA-256 manifest hash.
- `startedAt`, `completedAt`, `verifiedAt`: optional ISO timestamps.
- `errorCode`: optional short failure code.
- `logPath`: optional backup log path.

If `backupPath` already exists in backup history, recording updates the newest matching row instead of creating a duplicate. This lets `backup.ps1` write `completed` and `verify-backup.ps1` later update the same backup to `verified` or `failed`.

Verification jobs are constrained to existing backup records. Clients provide the backup record id, and the server runs `scripts\verify-backup.ps1` with the stored `backupPath` using argument arrays rather than shell interpolation. Only one backup job may run at a time; concurrent starts return `409 BACKUP_JOB_RUNNING`.

Backup creation and restore are performed by local PowerShell scripts, not by exposing arbitrary filesystem operations through the web API. `backup.ps1` stops HomeVault while copying data, so it must not be launched by the same web server request that it would stop.
