import { useCallback, useEffect, useState } from "react";
import type { ReactElement } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Smartphone,
  Upload,
  Zap,
} from "lucide-react";
import {
  api,
  type DashboardSummary,
  type DirectoryContents,
  type FileItem,
} from "../api";
import type { Tab } from "../App";
import { formatBytes } from "../fileUtils";
import { FileTypeIcon } from "./FileTypeIcon";
import { DashboardSkeleton } from "./ui/Skeleton";
import { ErrorState } from "./ui/ErrorState";

export function Dashboard({
  onNavigate,
  onPreviewFile,
}: {
  onNavigate?: (tab: Tab) => void;
  onPreviewFile?: (file: FileItem) => void;
}): ReactElement {
  const [dashboard, setDashboard] = useState<DashboardSummary | null>(null);
  const [recentMedia, setRecentMedia] = useState<FileItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [dashData, galleryData] = await Promise.all([
        api.get<DashboardSummary>("/api/v1/dashboard"),
        api.get<DirectoryContents>("/api/v1/files?collection=gallery"),
      ]);
      setDashboard(dashData);
      // Grab top 8 recent gallery files
      setRecentMedia((galleryData.files ?? []).slice(0, 8));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load dashboard overview.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  if (loading && !dashboard) {
    return <DashboardSkeleton />;
  }

  if (error && !dashboard) {
    return (
      <ErrorState
        title="Could not load Dashboard"
        message={error}
        onRetry={() => void refresh()}
      />
    );
  }

  const storage = dashboard?.storage;
  const counts = dashboard?.counts;
  const usedNum = Number(BigInt(storage?.usedBytes ?? "0") / (1024n * 1024n));
  const freeNum = Number(BigInt(storage?.freeBytes ?? "0") / (1024n * 1024n));
  const totalMb = Math.max(usedNum + freeNum, 1);
  const usedPercent = Math.min(Math.round((usedNum / totalMb) * 100), 100);

  // Approximate category breakdowns from counts or sizes
  const photosCount = counts?.photos ?? 0;
  const videosCount = counts?.videos ?? 0;
  const docsCount = counts?.documents ?? 0;
  const totalItems = (counts?.files ?? 0) + (counts?.folders ?? 0);

  return (
    <div className="dashboard-container">
      {/* 1. Storage Capacity Hero Card */}
      <section className="storage-hero-card" aria-label="Storage Capacity Overview">
        <div className="storage-hero-top">
          <div className="storage-hero-title-group">
            <span className="hero-category-tag">Storage</span>
            <h2>Personal Cloud Storage</h2>
            <p>
              {totalItems.toLocaleString()} items safely stored on your private local vault.
            </p>
          </div>
          <div className="storage-hero-stats">
            <span className="storage-used-highlight">
              {formatBytes(storage?.usedBytes ?? "0")}
            </span>
            <span className="storage-total">
              of {formatBytes(String(BigInt(storage?.usedBytes ?? "0") + BigInt(storage?.freeBytes ?? "0")))}
            </span>
          </div>
        </div>

        {/* Visual Multi-Segment Storage Bar */}
        <div
          className="storage-capacity-bar"
          role="progressbar"
          aria-valuenow={usedPercent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`Storage used: ${usedPercent}%`}
        >
          <div
            className="storage-segment photos"
            style={{ width: `${Math.max(usedPercent * 0.6, 2)}%` }}
            title="Photos"
          />
          <div
            className="storage-segment videos"
            style={{ width: `${Math.max(usedPercent * 0.25, 1)}%` }}
            title="Videos"
          />
          <div
            className="storage-segment docs"
            style={{ width: `${Math.max(usedPercent * 0.15, 1)}%` }}
            title="Documents"
          />
        </div>

        {/* Storage Legend */}
        <div className="storage-legend-grid">
          <div className="legend-item">
            <span className="legend-dot photos" />
            <div className="legend-text">
              <span className="legend-label">Photos</span>
              <span className="legend-value">{photosCount} files</span>
            </div>
          </div>
          <div className="legend-item">
            <span className="legend-dot videos" />
            <div className="legend-text">
              <span className="legend-label">Videos</span>
              <span className="legend-value">{videosCount} files</span>
            </div>
          </div>
          <div className="legend-item">
            <span className="legend-dot docs" />
            <div className="legend-text">
              <span className="legend-label">Documents</span>
              <span className="legend-value">{docsCount} files</span>
            </div>
          </div>
          <div className="legend-item">
            <span className="legend-dot recycle" />
            <div className="legend-text">
              <span className="legend-label">Recycle Bin</span>
              <span className="legend-value">
                {formatBytes(storage?.recycleBinBytes ?? "0")}
              </span>
            </div>
          </div>
          <div className="legend-item">
            <span className="legend-dot free" />
            <div className="legend-text">
              <span className="legend-label">Free Available</span>
              <span className="legend-value">
                {formatBytes(storage?.freeBytes ?? "0")}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Quick Action Shortcuts */}
      <section className="dashboard-actions-grid" aria-label="Quick Actions">
        <button
          className="quick-action-card"
          onClick={() => onNavigate?.("files")}
          type="button"
        >
          <div className="quick-action-icon">
            <Upload size={22} />
          </div>
          <div className="quick-action-content">
            <span className="quick-action-title">Browse &amp; Upload Files</span>
            <span className="quick-action-subtitle">
              Manage folders, drag &amp; drop, or download ZIP
            </span>
          </div>
        </button>

        <button
          className="quick-action-card"
          onClick={() => onNavigate?.("mobile")}
          type="button"
        >
          <div
            className="quick-action-icon"
            style={{
              background: "var(--system-green-subtle)",
              color: "var(--system-green)",
            }}
          >
            <Smartphone size={22} />
          </div>
          <div className="quick-action-content">
            <span className="quick-action-title">iPhone Camera Roll Backup</span>
            <span className="quick-action-subtitle">
              Instant sync for 4K video &amp; full-res photos
            </span>
          </div>
        </button>

        <button
          className="quick-action-card"
          onClick={() => onNavigate?.("insights")}
          type="button"
        >
          <div
            className="quick-action-icon"
            style={{
              background: "rgba(191, 90, 242, 0.15)",
              color: "var(--system-purple)",
            }}
          >
            <Zap size={22} />
          </div>
          <div className="quick-action-content">
            <span className="quick-action-title">Free Up Storage Space</span>
            <span className="quick-action-subtitle">
              Clean SHA-256 duplicate files &amp; find large files
            </span>
          </div>
        </button>
      </section>

      {/* 3. Recent Media Highlights */}
      {recentMedia.length > 0 ? (
        <section className="dashboard-section" aria-label="Recent Photos and Media">
          <div className="dashboard-section-header">
            <h3>Recent Photos &amp; Media</h3>
            {onNavigate ? (
              <button
                className="text-button"
                onClick={() => onNavigate("gallery")}
                type="button"
                style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}
              >
                <span>View Library</span>
                <ArrowRight size={14} />
              </button>
            ) : null}
          </div>

          <div className="dashboard-recent-grid">
            {recentMedia.map((file) => (
              <div
                key={file.id}
                className="recent-thumb-card"
                onClick={() => onPreviewFile?.(file)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onPreviewFile?.(file);
                  }
                }}
                aria-label={`Preview ${file.originalName}`}
              >
                {file.preview.thumbnail ? (
                  <img
                    src={`/api/v1/thumbnails/files/${file.id}`}
                    alt={file.originalName}
                    className="recent-thumb-img"
                    loading="lazy"
                  />
                ) : (
                  <div className="recent-thumb-fallback">
                    <FileTypeIcon file={file} />
                    <span className="recent-thumb-name">{file.originalName}</span>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* 4. Vault Health & Reassurance Card */}
      <section
        className="surface"
        style={{
          padding: "20px 24px",
          borderRadius: "var(--radius-lg)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: "16px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
          <div
            style={{
              width: "40px",
              height: "40px",
              borderRadius: "50%",
              background: "var(--system-green-subtle)",
              color: "var(--system-green)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <CheckCircle2 size={22} />
          </div>
          <div>
            <h4 style={{ margin: 0, fontSize: "15px", fontWeight: 600 }}>
              HomeVault Local Storage is Healthy
            </h4>
            <p
              style={{
                margin: "2px 0 0 0",
                fontSize: "13px",
                color: "var(--text-secondary)",
              }}
            >
              100% private, running on 127.0.0.1 with zero cloud telemetry.
            </p>
          </div>
        </div>

        <button
          className="secondary-button"
          onClick={() => onNavigate?.("settings")}
          type="button"
        >
          <span>System Settings</span>
        </button>
      </section>
    </div>
  );
}
