# Known Limitations

HomeVault is now a runnable local-first app, but these limitations remain before calling it production-complete.

## Uploads And Files

- Folder upload preserves files and nested paths. Drag-and-drop in Files also preserves empty directories when the browser exposes directory entries. The folder picker still cannot reliably expose truly empty directories, so empty picker selections must be created manually or dropped onto the Files view.
- Large folder uploads are sent as normal multipart uploads, not resumable chunks. If the browser, laptop, or network interrupts the request, the failed file must be uploaded again.
- Folder upload copies selected files into browser-owned `File` objects before upload for Chrome compatibility. Very large selections show a confirmation before upload.
- ZIP downloads have safety limits: at most 1,000 files and at most the configured upload-size limit in selected bytes.
- Active sibling filename uniqueness is enforced in both service code and SQLite constraints. Deleted items can keep their original names without blocking active uploads.

## Media And Preview

- HEIC/HEIF preview depends on local Sharp/libvips support first and falls back to `heic-convert`. Unsupported or corrupt files return `PREVIEW_CONVERSION_FAILED` and should be downloaded instead.
- Thumbnail generation uses a bounded in-process queue. It is not durable across crashes, but startup maintenance re-queues active image files still marked `pending`.
- Text previews are intentionally inert. Uploaded HTML is shown as text, not rendered as a web page.
- Search is filename-based across either the current folder or all folders. HomeVault does not yet index document contents.

## Backup And Security

- Backup and restore are script-driven. The scripts record history for the web UI, and the web UI can launch verification for existing backup records. The web UI does not yet create new backups or restore backups.
- Files and the SQLite database are stored locally in cleartext. Encrypted backups and optional at-rest encryption are future work.
- Detailed system diagnostics require an approved session. Only `/api/health` is public for liveness checks.

## Operations

- HomeVault is designed for one local owner/admin. Multi-user sharing and permissions are not implemented.
- The backend must be restarted after production frontend builds. If the browser still shows old behavior, hard-refresh the page or clear cached site data.
- Major dependency upgrades are intentionally deferred to separate verification passes.
