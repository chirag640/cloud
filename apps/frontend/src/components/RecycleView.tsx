import { useCallback, useEffect, useState } from "react";
import type { ReactElement } from "react";
import {
  Clock,
  File,
  Folder,
  RefreshCw,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { api, type DirectoryContents } from "../api";
import { formatBytes, readError } from "../fileUtils";
import { ConfirmDialog, type ConfirmAction } from "./ConfirmDialog";
import { EmptyState } from "./ui/EmptyState";
import { FileSkeletonRows } from "./ui/Skeleton";

export function RecycleView(): ReactElement {
  const [contents, setContents] = useState<DirectoryContents>({
    folders: [],
    files: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      setContents(await api.get<DirectoryContents>("/api/v1/recycle-bin"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh().catch((err: unknown) => setError(readError(err)));
  }, [refresh]);

  const restore = async (
    type: "file" | "folder",
    id: string,
  ): Promise<void> => {
    await api.post(`/api/v1/recycle-bin/${id}/restore`, { type });
    await refresh();
  };

  const totalItems = contents.folders.length + contents.files.length;
  const totalBytes = contents.files.reduce((acc, f) => acc + BigInt(f.size || "0"), 0n);

  const purge = (type: "file" | "folder", id: string, name: string): void => {
    setConfirmAction({
      title: "Permanently Delete",
      message: `Permanently erase "${name}"? This file will be wiped immediately from disk and cannot be recovered.`,
      confirmLabel: "Delete Forever",
      tone: "danger",
      onConfirm: async () => {
        await api.delete(`/api/v1/recycle-bin/${id}?type=${type}`);
        await refresh();
      },
    });
  };

  const emptyRecycleBin = (): void => {
    setConfirmAction({
      title: "Permanently Empty Recycle Bin",
      message: `Permanently erase all ${totalItems} items (${formatBytes(totalBytes.toString())})? Recovery will no longer be possible once removed from disk.`,
      confirmLabel: "Empty Bin Permanently",
      tone: "danger",
      onConfirm: async () => {
        await api.post("/api/v1/recycle-bin/empty");
        await refresh();
      },
    });
  };

  return (
    <div className="recycle-container">
      <header className="recycle-header">
        <div className="recycle-title">
          <Trash2 size={24} color="var(--danger)" />
          <div>
            <h2>Recycle Bin</h2>
            <p>
              {totalItems} items ({formatBytes(totalBytes.toString())}) • Recover accidentally deleted files or empty the bin.
            </p>
          </div>
        </div>

        <div className="recycle-header-actions">
          <button
            className="icon-button"
            onClick={() => void refresh()}
            title="Refresh"
            type="button"
          >
            <RefreshCw size={18} />
          </button>

          {totalItems > 0 ? (
            <button
              className="primary-button danger"
              onClick={emptyRecycleBin}
              title="Empty all items from recycle bin"
              type="button"
            >
              <Trash2 size={16} />
              <span>Empty Recycle Bin</span>
            </button>
          ) : null}
        </div>
      </header>

      <div className="notice-banner surface">
        <Clock size={16} color="var(--text-secondary)" />
        <span>Items in the Recycle Bin are automatically purged after 30 days of inactivity.</span>
      </div>

      {error ? <div className="notice error">{error}</div> : null}

      <div className="surface recycle-content-card">
        {loading && totalItems === 0 ? (
          <FileSkeletonRows count={5} />
        ) : totalItems > 0 ? (
          <div className="item-list">
            {contents.folders.map((folder) => (
              <div className="file-row" key={folder.id}>
                <div className="file-main">
                  <Folder size={22} color="var(--accent)" />
                  <div>
                    <span className="file-name">{folder.name}</span>
                    <small>Folder • {folder.logicalPath}</small>
                  </div>
                </div>
                <div className="row-actions">
                  <button
                    className="icon-button"
                    onClick={() => void restore("folder", folder.id)}
                    title="Put Back (Restore)"
                    aria-label={`Restore ${folder.name}`}
                    type="button"
                  >
                    <RotateCcw size={16} />
                  </button>
                  <button
                    className="icon-button danger"
                    onClick={() => purge("folder", folder.id, folder.name)}
                    title="Delete permanently"
                    aria-label={`Delete permanently ${folder.name}`}
                    type="button"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            ))}
            {contents.files.map((file) => (
              <div className="file-row" key={file.id}>
                <div className="file-main">
                  <File size={22} color="var(--text-secondary)" />
                  <div>
                    <span className="file-name">{file.originalName}</span>
                    <small>{formatBytes(file.size)} • {file.logicalPath}</small>
                  </div>
                </div>
                <div className="row-actions">
                  <button
                    className="icon-button"
                    onClick={() => void restore("file", file.id)}
                    title="Put Back (Restore)"
                    aria-label={`Restore ${file.originalName}`}
                    type="button"
                  >
                    <RotateCcw size={16} />
                  </button>
                  <button
                    className="icon-button danger"
                    onClick={() => purge("file", file.id, file.originalName)}
                    title="Delete permanently"
                    aria-label={`Delete permanently ${file.originalName}`}
                    type="button"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<Trash2 size={32} />}
            title="Recycle Bin is empty"
            description="Deleted files and folders will appear here for 30 days before being permanently removed from disk."
          />
        )}
      </div>

      {confirmAction ? (
        <ConfirmDialog
          action={confirmAction}
          onClose={() => setConfirmAction(null)}
        />
      ) : null}
    </div>
  );
}
