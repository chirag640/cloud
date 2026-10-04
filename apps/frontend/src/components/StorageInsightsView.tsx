import { useEffect, useState, useCallback } from "react";
import type { ReactElement } from "react";
import {
  CheckCircle2,
  RefreshCw,
  Sparkles,
  Trash2,
  Zap,
} from "lucide-react";
import { api, type FileItem } from "../api";
import { formatBytes, formatDateTime } from "../fileUtils";
import { ConfirmDialog, type ConfirmAction } from "./ConfirmDialog";
import { StorageSkeleton } from "./ui/Skeleton";

interface StorageCategory {
  count: number;
  bytes: string;
}

interface StorageInsights {
  totalFiles: number;
  totalFolders: number;
  totalBytes: string;
  categories: {
    photos: StorageCategory;
    videos: StorageCategory;
    audio: StorageCategory;
    documents: StorageCategory;
    archives: StorageCategory;
    other: StorageCategory;
  };
  duplicates: {
    duplicateGroupsCount: number;
    duplicateFilesCount: number;
    reclaimableBytes: string;
  };
  largestFiles: FileItem[];
}

interface DuplicateGroup {
  sha256: string;
  size: string;
  count: number;
  reclaimableBytes: string;
  files: FileItem[];
}

export function StorageInsightsView({
  onPreviewFile,
}: {
  onPreviewFile: (file: FileItem) => void;
}): ReactElement {
  const [insights, setInsights] = useState<StorageInsights | null>(null);
  const [duplicateGroups, setDuplicateGroups] = useState<DuplicateGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [cleaning, setCleaning] = useState(false);
  const [cleanMessage, setCleanMessage] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);

  const fetchInsights = useCallback(async () => {
    setLoading(true);
    try {
      const [insightsRes, dupsRes] = await Promise.all([
        api.get<StorageInsights>("/api/v1/files/insights"),
        api.get<{ groups: DuplicateGroup[] }>("/api/v1/files/duplicates"),
      ]);
      setInsights(insightsRes);
      setDuplicateGroups(dupsRes.groups);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchInsights();
  }, [fetchInsights]);

  const handleCleanDuplicates = async (keep: "oldest" | "newest"): Promise<void> => {
    setCleaning(true);
    setCleanMessage(null);
    try {
      const res = await api.post<{ cleanedCount: number; bytesReclaimed: string }>(
        "/api/v1/files/duplicates/clean",
        { keep },
      );
      setCleanMessage(
        `Successfully moved ${res.cleanedCount} duplicate file(s) to Recycle Bin, reclaiming ${formatBytes(res.bytesReclaimed)}!`,
      );
      await fetchInsights();
    } catch {
      setCleanMessage("Failed to clean duplicates. Please try again.");
    } finally {
      setCleaning(false);
    }
  };

  if (loading && !insights) {
    return <StorageSkeleton />;
  }

  const totalBytesNum = BigInt(insights?.totalBytes ?? "0");
  const getPercent = (bytesStr: string): number => {
    if (totalBytesNum === 0n) return 0;
    const b = BigInt(bytesStr);
    return Math.min(Math.round(Number((b * 1000n) / totalBytesNum) / 10), 100);
  };

  const photosPct = getPercent(insights?.categories.photos.bytes ?? "0");
  const videosPct = getPercent(insights?.categories.videos.bytes ?? "0");
  const docsPct = getPercent(insights?.categories.documents.bytes ?? "0");
  const audioPct = getPercent(insights?.categories.audio.bytes ?? "0");
  const archivesPct = getPercent(insights?.categories.archives.bytes ?? "0");
  const otherPct = getPercent(insights?.categories.other.bytes ?? "0");

  const duplicateFilesCount = insights?.duplicates.duplicateFilesCount ?? 0;
  const duplicateGroupsCount = insights?.duplicates.duplicateGroupsCount ?? 0;

  return (
    <div className="insights-container">
      <header className="insights-header">
        <div className="insights-title">
          <Zap size={24} color="var(--accent)" />
          <div>
            <h2>Storage Intelligence &amp; Cleaner</h2>
            <p>Disk space allocation by category, SHA-256 duplicate detection, and largest files.</p>
          </div>
        </div>

        <button
          className="icon-button"
          onClick={() => void fetchInsights()}
          title="Refresh storage insights"
          type="button"
        >
          <RefreshCw size={18} />
        </button>
      </header>

      {cleanMessage ? (
        <div className="notice success">
          <CheckCircle2 size={18} />
          <span>{cleanMessage}</span>
        </div>
      ) : null}

      {/* Visual Category Distribution Bar (macOS Storage Style) */}
      <section className="surface category-breakdown-card">
        <div className="breakdown-card-header">
          <div>
            <h3>Storage Breakdown</h3>
            <p className="breakdown-subtitle">
              Total Used: <strong>{formatBytes(insights?.totalBytes ?? "0")}</strong> across {insights?.totalFiles ?? 0} files
            </p>
          </div>
        </div>

        <div className="proportional-bar">
          {photosPct > 0 ? (
            <div
              className="bar-segment photos"
              style={{ width: `${photosPct}%` }}
              title={`Photos: ${photosPct}% (${formatBytes(insights?.categories.photos.bytes ?? "0")})`}
            />
          ) : null}
          {videosPct > 0 ? (
            <div
              className="bar-segment videos"
              style={{ width: `${videosPct}%` }}
              title={`Videos: ${videosPct}% (${formatBytes(insights?.categories.videos.bytes ?? "0")})`}
            />
          ) : null}
          {docsPct > 0 ? (
            <div
              className="bar-segment docs"
              style={{ width: `${docsPct}%` }}
              title={`Documents: ${docsPct}% (${formatBytes(insights?.categories.documents.bytes ?? "0")})`}
            />
          ) : null}
          {audioPct > 0 ? (
            <div
              className="bar-segment audio"
              style={{ width: `${audioPct}%` }}
              title={`Audio: ${audioPct}% (${formatBytes(insights?.categories.audio.bytes ?? "0")})`}
            />
          ) : null}
          {archivesPct > 0 ? (
            <div
              className="bar-segment archives"
              style={{ width: `${archivesPct}%` }}
              title={`Archives: ${archivesPct}% (${formatBytes(insights?.categories.archives.bytes ?? "0")})`}
            />
          ) : null}
          {otherPct > 0 ? (
            <div
              className="bar-segment other"
              style={{ width: `${otherPct}%` }}
              title={`Other: ${otherPct}% (${formatBytes(insights?.categories.other.bytes ?? "0")})`}
            />
          ) : null}
        </div>

        <div className="category-legend">
          <div className="legend-chip">
            <span className="legend-color photos" />
            <span>Photos: {formatBytes(insights?.categories.photos.bytes ?? "0")} ({insights?.categories.photos.count})</span>
          </div>
          <div className="legend-chip">
            <span className="legend-color videos" />
            <span>Videos: {formatBytes(insights?.categories.videos.bytes ?? "0")} ({insights?.categories.videos.count})</span>
          </div>
          <div className="legend-chip">
            <span className="legend-color docs" />
            <span>Docs: {formatBytes(insights?.categories.documents.bytes ?? "0")} ({insights?.categories.documents.count})</span>
          </div>
          <div className="legend-chip">
            <span className="legend-color audio" />
            <span>Audio: {formatBytes(insights?.categories.audio.bytes ?? "0")} ({insights?.categories.audio.count})</span>
          </div>
          <div className="legend-chip">
            <span className="legend-color archives" />
            <span>Archives: {formatBytes(insights?.categories.archives.bytes ?? "0")} ({insights?.categories.archives.count})</span>
          </div>
          <div className="legend-chip">
            <span className="legend-color other" />
            <span>Other: {formatBytes(insights?.categories.other.bytes ?? "0")} ({insights?.categories.other.count})</span>
          </div>
        </div>
      </section>

      {/* Duplicate File Cleaner */}
      <section className="surface duplicate-cleaner-card">
        <div className="duplicates-stat-box">
          <div className="dup-stat-text">
            <div className="dup-header-title">
              <Sparkles size={20} color="var(--accent)" />
              <h3>Duplicate File Cleaner</h3>
            </div>
            <p>
              Found <strong>{duplicateFilesCount}</strong> duplicate files in {duplicateGroupsCount} groups.
              Reclaimable space: <strong>{formatBytes(insights?.duplicates.reclaimableBytes ?? "0")}</strong>.
            </p>
          </div>

          {duplicateFilesCount > 0 ? (
            <div className="clean-action-buttons">
              <button
                className="primary-button danger"
                onClick={() => {
                  setConfirmAction({
                    title: "Clean Duplicate Files",
                    message: `Safely move ${duplicateFilesCount} duplicate files (${formatBytes(insights?.duplicates.reclaimableBytes ?? "0")}) to the Recycle Bin? The original files will be preserved.`,
                    confirmLabel: "Move to Recycle Bin",
                    tone: "danger",
                    onConfirm: () => handleCleanDuplicates("oldest"),
                  });
                }}
                disabled={cleaning}
                type="button"
              >
                <Trash2 size={16} />
                <span>{cleaning ? "Cleaning…" : "Clean Duplicates (Keep Oldest)"}</span>
              </button>
            </div>
          ) : (
            <div className="status-chip success">
              <CheckCircle2 size={16} />
              <span>Zero Duplicate Files</span>
            </div>
          )}
        </div>

        {duplicateGroups.length > 0 ? (
          <div className="duplicates-list">
            {duplicateGroups.map((group) => (
              <div key={group.sha256} className="dup-group-card">
                <div className="dup-group-header">
                  <strong>{group.files[0]?.originalName ?? "File"}</strong>
                  <span className="dup-badge reclaim">
                    {group.count} copies • Reclaim {formatBytes(group.reclaimableBytes)}
                  </span>
                </div>
                <div className="dup-files-list">
                  {group.files.map((file, idx) => (
                    <div key={file.id} className="dup-file-row">
                      <span className={`dup-badge ${idx === 0 ? "original" : "duplicate"}`}>
                        {idx === 0 ? "Original" : "Duplicate Copy"}
                      </span>
                      <span className="dup-path">{file.logicalPath}</span>
                      <span className="dup-date">{formatDateTime(file.createdAt)}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : null}
      </section>

      {/* Top 10 Largest Files */}
      <section className="surface largest-files-card">
        <div className="breakdown-card-header">
          <div>
            <h3>Largest Files on Server</h3>
            <p className="breakdown-subtitle">Click any file to preview, zoom, or inspect metadata</p>
          </div>
        </div>

        <div className="largest-files-list">
          {insights?.largestFiles.map((file, idx) => (
            <div
              key={file.id}
              className="largest-file-row"
              onClick={() => onPreviewFile(file)}
              role="button"
              tabIndex={0}
            >
              <div className={`rank-badge rank-${idx < 3 ? idx + 1 : "other"}`}>
                #{idx + 1}
              </div>
              <div className="largest-file-info">
                <span className="largest-file-name">{file.originalName}</span>
                <span className="largest-file-path">{file.logicalPath}</span>
              </div>
              <span className="largest-file-size">{formatBytes(file.size)}</span>
            </div>
          ))}
        </div>
      </section>

      {confirmAction ? (
        <ConfirmDialog
          action={confirmAction}
          onClose={() => setConfirmAction(null)}
        />
      ) : null}
    </div>
  );
}
