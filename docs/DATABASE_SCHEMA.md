# Database Schema

HomeVault uses SQLite through Prisma. The authoritative schema is [schema.prisma](../apps/backend/prisma/schema.prisma); this document summarizes the current model responsibilities and important invariants.

## Core Models

| Model          | Purpose                                                                                                                                                                       |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `User`         | Local admin account, password hash, recovery state, device-approval preference, and relations to owned data.                                                                  |
| `Session`      | Hashed session token, expiration, approval status, device metadata, and revocation state.                                                                                     |
| `RecoveryCode` | Hashed one-time recovery codes for local account recovery.                                                                                                                    |
| `Folder`       | Logical folder tree, normalized sibling-name key, parent/original-parent tracking, deletion state, and owner relation.                                                        |
| `FileEntry`    | Logical file metadata, normalized sibling-name key, physical storage pointer, MIME/extension, size, SHA-256, collection, thumbnail state, deletion state, and owner relation. |
| `Favorite`     | User-scoped favorite marker for either a file or folder.                                                                                                                      |
| `Upload`       | Multipart upload lifecycle, temp path, received bytes, checksum, duplicate link, and failure/cancel state.                                                                    |
| `ActivityLog`  | Security and product activity events with sanitized IP/details.                                                                                                               |
| `Setting`      | Small key/value settings, including the `setup.completed` first-admin sentinel.                                                                                               |
| `BackupRecord` | Script-run backup metadata, verification state, manifest hash, and logs.                                                                                                      |

## Important Fields

- `FileEntry.collection` separates Files and Gallery content. Valid application values are `files` and `gallery`; Gallery uploads are restricted to images, videos, HEIC, and HEIF.
- `Folder.nameKey` and `FileEntry.nameKey` store normalized lowercase names used by database constraints for active sibling-name uniqueness.
- `FileEntry.physicalRelativePath` stores a safe relative path under the configured originals directory. Absolute paths are never stored for file content.
- `FileEntry.thumbnailStatus` is `pending`, `ready`, `failed`, or `not_applicable`.
- `Folder.originalParentId` and `FileEntry.originalParentId` preserve restore targets while items are in the recycle bin.
- `Session.approvalStatus` controls optional new-device approval.
- `Setting.key = "setup.completed"` is created inside the first-admin setup transaction to prevent setup races.

## Current Indexes And Constraints

- `User.username` unique, plus username index.
- `Session.sessionHash` unique and `Session(userId, expiresAt, revokedAt)` index.
- `RecoveryCode(userId, usedAt)` index.
- `Folder(ownerId, parentId, deletedAt)`, `Folder(ownerId, parentId, nameKey, deletedAt)`, and `Folder(ownerId, logicalPath, deletedAt)` indexes.
- `Folder_active_sibling_nameKey_unique` partial unique index prevents two active folders with the same normalized name under the same owner and parent, including root folders.
- `FileEntry.internalName` unique.
- `FileEntry(ownerId, parentId, deletedAt)`, `FileEntry(ownerId, parentId, nameKey, deletedAt)`, `FileEntry(ownerId, logicalPath, deletedAt)`, `FileEntry(sha256, size)`, and `FileEntry(originalName)` indexes.
- `FileEntry_active_sibling_nameKey_unique` partial unique index prevents two active files with the same normalized name under the same owner and parent, including root files.
- SQLite triggers prevent active file/folder cross-table name collisions in the same owner/parent and reject `FileEntry.collection` values outside `files` and `gallery`.
- `Favorite(userId, fileId)` and `Favorite(userId, folderId)` unique constraints.
- `Upload(status, startedAt)` index.
- `ActivityLog(createdAt)` index.

## Planned Hardening

- Consider a background job table only if thumbnail, backup, or resumable upload work needs durable restart recovery.
