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

## Downloads and Previews

| Method | Route                          | Purpose                                 |
| ------ | ------------------------------ | --------------------------------------- |
| GET    | `/api/v1/downloads/files/:id`  | Authenticated file download.            |
| POST   | `/api/v1/downloads/zip`        | Download selected files/folders as ZIP. |
| GET    | `/api/v1/previews/files/:id`   | Browser-supported preview stream.       |
| GET    | `/api/v1/thumbnails/files/:id` | Authenticated thumbnail stream.         |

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

## Dashboard and System

| Method | Route                                  | Purpose                                                                                       |
| ------ | -------------------------------------- | --------------------------------------------------------------------------------------------- |
| GET    | `/api/v1/dashboard`                    | Storage totals, file/folder/media counts, recent uploads, recent activity, and backup status. |
| GET    | `/api/v1/activity`                     | Paginated activity log.                                                                       |
| GET    | `/api/v1/settings`                     | Read safe settings.                                                                           |
| PATCH  | `/api/v1/settings`                     | Update safe settings.                                                                         |
| GET    | `/api/v1/system/health`                | Local backend, DB, storage, queue, and config health.                                         |
| GET    | `/api/v1/system/network-info`          | Safe local network info.                                                                      |
| GET    | `/api/system/network-info`             | Compatibility alias for the requested unversioned route.                                      |
| GET    | `/api/v1/system/remote-access`         | Tailscale installation, connection, Serve, URL, and LAN relay status.                         |
| POST   | `/api/v1/system/remote-access/refresh` | Refresh remote health status.                                                                 |

Folder responses include a string `size` field containing recursive active file bytes below that folder. Dashboard storage byte fields are strings so large NTFS volumes and file collections are not truncated by JavaScript number limits.

`GET /api/v1/files` includes `breadcrumbs`, starting with `{ "id": null, "name": "Files" }` and ending at the requested `parentId`.

`network-info` must return only safe local information, such as local hostname, LAN IPv4 candidates, active port, and network profile hints. It must not return public IP address, secrets, tokens, or full adapter dumps.

## Backups

| Method | Route                    | Purpose                                     |
| ------ | ------------------------ | ------------------------------------------- |
| GET    | `/api/v1/backups`        | List backup records.                        |
| POST   | `/api/v1/backups/record` | Record a script-run backup result.          |
| GET    | `/api/v1/backups/status` | Show latest backup and verification status. |

Backup creation and restore are performed by local PowerShell scripts, not by exposing arbitrary filesystem operations through the web API.
