import { useState, useRef, useEffect, useCallback } from "react";
import type { ReactElement } from "react";
import {
  AlertCircle,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  Film,
  Filter,
  Folder,
  Grid,
  HardDrive,
  Images,
  List,
  Play,
  QrCode,
  RefreshCw,
  Search,
  Share2,
  Smartphone,
  Trash2,
  Upload,
  Video,
  Zap,
} from "lucide-react";
import QRCode from "qrcode";
import {
  api,
  type FileItem,
  type IphoneBackupsData,
  type IphoneSyncCheckResult,
  type NetworkInfo,
  type RemoteAccessStatus,
} from "../api";
import { formatBytes, formatDateTime } from "../fileUtils";

interface SyncFileItem {
  id: string;
  name: string;
  size: number;
  progress: number;
  status: "pending" | "uploading" | "done" | "duplicate" | "error";
  error?: string;
  isVideo?: boolean;
}

interface WakeLockSentinelLike {
  release(): Promise<void>;
  addEventListener(type: string, listener: () => void): void;
}

export function MobileSyncView({
  onPreviewFile,
  initialTab = "sync",
}: {
  onPreviewFile?: (file: FileItem) => void;
  initialTab?: "sync" | "backups" | "guide" | "shortcuts";
}): ReactElement {
  const [network, setNetwork] = useState<NetworkInfo | null>(null);
  const [remote, setRemote] = useState<RemoteAccessStatus | null>(null);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [activeTab, setActiveTab] = useState<"sync" | "backups" | "guide" | "shortcuts">(initialTab);

  // Upload configuration
  const [autoSortMedia, setAutoSortMedia] = useState(true);
  const [targetFolder, setTargetFolder] = useState<string>(() => {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    return `iPhone/Photos/${year}-${month}`;
  });
  const [syncQueue, setSyncQueue] = useState<SyncFileItem[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedCurl, setCopiedCurl] = useState(false);

  // iPhone Backups Explorer State
  const [backupsData, setBackupsData] = useState<IphoneBackupsData | null>(null);
  const [loadingBackups, setLoadingBackups] = useState(false);
  const [backupSearch, setBackupSearch] = useState("");
  const [backupFilter, setBackupFilter] = useState<"all" | "photos" | "videos">("all");
  const [backupViewMode, setBackupViewMode] = useState<"grid" | "list">("grid");
  const [imageLoadErrors, setImageLoadErrors] = useState<Record<string, boolean>>({});
  const [mobileSyncToken, setMobileSyncToken] = useState<string | null>(null);
  const [smartDeltaSync, setSmartDeltaSync] = useState(true);
  const [deltaStatus, setDeltaStatus] = useState<{
    totalChecked: number;
    alreadyBackedUp: number;
    pendingUpload: number;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const wakeLockRef = useRef<WakeLockSentinelLike | null>(null);

  const fetchConnectionInfo = useCallback(async () => {
    try {
      const [net, rem] = await Promise.all([
        api.get<NetworkInfo>("/api/v1/system/network-info"),
        api.get<RemoteAccessStatus>("/api/v1/system/remote-access"),
      ]);
      setNetwork(net);
      setRemote(rem);
    } catch {
      // ignore
    }
  }, []);

  const fetchMobileSyncToken = useCallback(async () => {
    try {
      const res = await api.get<{ token: string; tokenParam: string }>(
        "/api/v1/auth/mobile-sync-token",
      );
      setMobileSyncToken(res.token);
    } catch {
      // ignore
    }
  }, []);

  const fetchIphoneBackups = useCallback(async () => {
    setLoadingBackups(true);
    try {
      const data = await api.get<IphoneBackupsData>("/api/v1/files/iphone-backups");
      setBackupsData(data);
    } catch {
      // ignore
    } finally {
      setLoadingBackups(false);
    }
  }, []);

  useEffect(() => {
    void fetchConnectionInfo();
    void fetchIphoneBackups();
    void fetchMobileSyncToken();
  }, [fetchConnectionInfo, fetchIphoneBackups, fetchMobileSyncToken]);

  // Primary mobile URL calculation
  const lanAddress = network?.addresses.find((a) => !a.internal);
  const mobileUrl = remote?.publicHttpsUrl
    ? remote.publicHttpsUrl
    : lanAddress
      ? `http://${lanAddress.address}:${network?.port ?? 5050}`
      : window.location.origin;

  const uploadEndpointUrl = mobileSyncToken
    ? `${mobileUrl}/api/v1/uploads?collection=gallery&duplicateAction=cancel&token=${encodeURIComponent(mobileSyncToken)}`
    : `${mobileUrl}/api/v1/uploads?collection=gallery&duplicateAction=cancel`;

  // Generate genuine scannable QR Code using QRCode library
  useEffect(() => {
    if (mobileUrl) {
      QRCode.toDataURL(mobileUrl, {
        width: 320,
        margin: 2,
        color: {
          dark: "#000000",
          light: "#ffffff",
        },
      })
        .then((url: string) => setQrDataUrl(url))
        .catch((err: unknown) => console.error("Failed to generate QR code", err));
    }
  }, [mobileUrl]);

  // Screen WakeLock during uploads to keep iPhone awake
  const acquireWakeLock = async (): Promise<void> => {
    try {
      const nav = navigator as unknown as { wakeLock?: { request: (type: string) => Promise<WakeLockSentinelLike> } };
      if (nav.wakeLock && !wakeLockRef.current) {
        wakeLockRef.current = await nav.wakeLock.request("screen");
        setWakeLockActive(true);
        wakeLockRef.current.addEventListener("release", () => {
          setWakeLockActive(false);
          wakeLockRef.current = null;
        });
      }
    } catch {
      // Wake lock not supported or blocked
    }
  };

  const releaseWakeLock = async (): Promise<void> => {
    if (wakeLockRef.current) {
      await wakeLockRef.current.release().catch(() => undefined);
      wakeLockRef.current = null;
      setWakeLockActive(false);
    }
  };

  const handleFilesSelected = async (fileList: FileList | null): Promise<void> => {
    if (!fileList || fileList.length === 0) return;
    const allSelectedFiles = Array.from(fileList);

    let filesToUpload = allSelectedFiles;
    let skippedNames: string[] = [];

    if (smartDeltaSync) {
      try {
        const checkRes = await api.post<IphoneSyncCheckResult>(
          "/api/v1/files/iphone-backups/check-unuploaded",
          {
            filenames: allSelectedFiles.map((f) => f.name),
            files: allSelectedFiles.map((f) => ({ name: f.name, size: f.size })),
          },
        );

        skippedNames = checkRes.backedUpNames;
        const unuploadedSet = new Set(
          checkRes.unuploadedNames.map((n) => n.toLowerCase()),
        );
        filesToUpload = allSelectedFiles.filter((f) =>
          unuploadedSet.has(f.name.toLowerCase()),
        );

        setDeltaStatus({
          totalChecked: allSelectedFiles.length,
          alreadyBackedUp: skippedNames.length,
          pendingUpload: filesToUpload.length,
        });
      } catch {
        filesToUpload = allSelectedFiles;
      }
    } else {
      setDeltaStatus(null);
    }

    const skippedSet = new Set(skippedNames.map((n) => n.toLowerCase()));

    const newItems: SyncFileItem[] = allSelectedFiles.map((f, idx) => {
      const isVideo =
        f.type.startsWith("video/") || /\.(mov|mp4|m4v|hevc)$/i.test(f.name);
      const isSkipped = skippedSet.has(f.name.toLowerCase());
      return {
        id: `${f.name}-${f.size}-${Date.now()}-${idx}`,
        name: f.name,
        size: f.size,
        progress: isSkipped ? 100 : 0,
        status: isSkipped ? "duplicate" : "pending",
        isVideo,
      };
    });

    setSyncQueue((prev) => [...prev, ...newItems]);

    if (filesToUpload.length > 0) {
      void startSyncProcess(filesToUpload);
    }
  };

  const startSyncProcess = async (files: File[]): Promise<void> => {
    setIsSyncing(true);
    await acquireWakeLock();

    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");

    for (const file of files) {
      const isVideo = file.type.startsWith("video/") || /\.(mov|mp4|m4v|hevc)$/i.test(file.name);
      const subFolder = autoSortMedia
        ? isVideo
          ? `iPhone/Videos/${year}-${month}`
          : `iPhone/Photos/${year}-${month}`
        : targetFolder;
      const logicalRelativePath = `${subFolder}/${file.name}`;

      setSyncQueue((prev) =>
        prev.map((item) =>
          item.name === file.name && item.size === file.size
            ? { ...item, status: "uploading", progress: 0 }
            : item,
        ),
      );

      try {
        const uploadTask = await api.upload(
          [file],
          null,
          smartDeltaSync ? "cancel" : "keep",
          "gallery",
          (progress) => {
            const pct = progress.total > 0 ? Math.round((progress.loaded / progress.total) * 100) : 0;
            setSyncQueue((prev) =>
              prev.map((item) =>
                item.name === file.name && item.size === file.size
                  ? { ...item, progress: pct }
                  : item,
              ),
            );
          },
          [logicalRelativePath],
        );

        const uploadResult = await uploadTask.promise;
        const isCancelled = uploadResult.uploads[0]?.cancelled;

        setSyncQueue((prev) =>
          prev.map((item) =>
            item.name === file.name && item.size === file.size
              ? {
                  ...item,
                  status: isCancelled ? "duplicate" : "done",
                  progress: 100,
                }
              : item,
          ),
        );
      } catch (err) {
        setSyncQueue((prev) =>
          prev.map((item) =>
            item.name === file.name && item.size === file.size
              ? { ...item, status: "error", error: err instanceof Error ? err.message : "Failed" }
              : item,
          ),
        );
      }
    }

    setIsSyncing(false);
    await releaseWakeLock();
    // Refresh backups data list immediately
    void fetchIphoneBackups();
  };

  const handleCopyLink = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(mobileUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleCopyShortcutUrl = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(uploadEndpointUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleCopyCurl = async (): Promise<void> => {
    const curlCommand = `curl -X POST "${uploadEndpointUrl}" -F "files=@photo.jpg"`;
    try {
      await navigator.clipboard.writeText(curlCommand);
      setCopiedCurl(true);
      setTimeout(() => setCopiedCurl(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleDeleteFile = async (file: FileItem): Promise<void> => {
    if (!window.confirm(`Move "${file.originalName}" to Recycle Bin?`)) return;
    try {
      await api.delete(`/api/v1/files/${file.id}`);
      void fetchIphoneBackups();
    } catch {
      // ignore
    }
  };

  const completedCount = syncQueue.filter((i) => i.status === "done").length;
  const totalCount = syncQueue.length;
  const totalBytes = syncQueue.reduce((acc, i) => acc + i.size, 0);
  const uploadedBytes = syncQueue.reduce(
    (acc, i) => acc + (i.size * (i.progress / 100)),
    0,
  );
  const overallPercentage =
    totalBytes > 0 ? Math.round((uploadedBytes / totalBytes) * 100) : 0;

  // Filter iPhone backups
  const filteredBackups = (backupsData?.files || []).filter((file) => {
    const isVideo =
      file.mimeType.toLowerCase().startsWith("video/") ||
      /\.(mov|mp4|m4v|hevc)$/i.test(file.originalName);

    if (backupFilter === "photos" && isVideo) return false;
    if (backupFilter === "videos" && !isVideo) return false;

    if (backupSearch.trim().length > 0) {
      const q = backupSearch.toLowerCase();
      return (
        file.originalName.toLowerCase().includes(q) ||
        file.logicalPath.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="mobile-sync-container">
      <header className="mobile-sync-header">
        <div className="mobile-sync-title">
          <Smartphone size={24} color="var(--accent)" />
          <div>
            <h2>iPhone &amp; Mobile Storage Studio</h2>
            <p>Direct camera roll &amp; 4K video backup, PWA install, and zero-cloud private syncing.</p>
          </div>
        </div>

        <div className="segmented" role="tablist">
          <button
            className={activeTab === "sync" ? "active" : ""}
            onClick={() => setActiveTab("sync")}
            type="button"
          >
            Backup Studio
          </button>
          <button
            className={activeTab === "backups" ? "active" : ""}
            onClick={() => {
              setActiveTab("backups");
              void fetchIphoneBackups();
            }}
            type="button"
          >
            iPhone Backups {backupsData ? `(${backupsData.totalFiles})` : ""}
          </button>
          <button
            className={activeTab === "guide" ? "active" : ""}
            onClick={() => setActiveTab("guide")}
            type="button"
          >
            iPhone PWA Guide
          </button>
          <button
            className={activeTab === "shortcuts" ? "active" : ""}
            onClick={() => setActiveTab("shortcuts")}
            type="button"
          >
            Apple Shortcuts
          </button>
        </div>
      </header>

      {wakeLockActive ? (
        <div className="notice success wake-lock-banner">
          <Zap size={18} />
          <span>Screen Wake-Lock is active: HomeVault is keeping your iPhone screen awake during 4K photo &amp; video transfers.</span>
        </div>
      ) : null}

      {/* TAB 1: BACKUP STUDIO */}
      {activeTab === "sync" ? (
        <div className="sync-dashboard">
          <div className="sync-hero-card surface">
            <div className="sync-hero-content">
              <Camera size={36} color="var(--accent)" />
              <div className="sync-hero-text">
                <h3>Backup iPhone Photos &amp; 4K Videos</h3>
                <p>
                  High-resolution photo &amp; 4K ProRes/HEVC video backup. Automatic date organization,
                  native video streaming, and zero cloud compression.
                </p>
              </div>
            </div>

            <div className="sync-organization-box">
              <label className="checkbox-label" style={{ marginBottom: "0.5rem", cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={autoSortMedia}
                  onChange={(e) => setAutoSortMedia(e.target.checked)}
                />
                <strong>Organize by date automatically (Recommended):</strong>
                <span className="text-secondary" style={{ marginLeft: "0.35rem" }}>
                  Sorts photos and videos into monthly folders (e.g. <code>2026-10</code>)
                </span>
              </label>

              <label className="checkbox-label" style={{ marginBottom: "0.5rem", cursor: "pointer", display: "flex", alignItems: "center" }}>
                <input
                  type="checkbox"
                  checked={smartDeltaSync}
                  onChange={(e) => setSmartDeltaSync(e.target.checked)}
                />
                <strong>Skip items already backed up:</strong>
                <span className="text-secondary" style={{ marginLeft: "0.35rem" }}>
                  Instantly checks your vault and uploads only new photos and videos.
                </span>
              </label>

              {!autoSortMedia ? (
                <div className="sync-target-picker">
                  <label htmlFor="targetFolderInput">
                    <Folder size={16} />
                    <span>Destination Folder:</span>
                  </label>
                  <input
                    id="targetFolderInput"
                    type="text"
                    value={targetFolder}
                    onChange={(e) => setTargetFolder(e.target.value)}
                    placeholder="e.g. iPhone/Photos/2026-10"
                    spellCheck={false}
                  />
                </div>
              ) : null}
            </div>

            {deltaStatus ? (
              <div className="notice success" style={{ margin: "0.75rem 0", display: "flex", alignItems: "center", gap: "0.5rem" }}>
                <CheckCircle2 size={18} />
                <span>
                  {deltaStatus.totalChecked} items verified —{" "}
                  {deltaStatus.alreadyBackedUp > 0 ? (
                    <span style={{ color: "var(--system-green)", fontWeight: 600 }}>
                      {deltaStatus.alreadyBackedUp} already backed up (skipped),{" "}
                    </span>
                  ) : null}
                  <strong>{deltaStatus.pendingUpload}</strong> new items uploading now.
                </span>
              </div>
            ) : null}

            <div className="sync-actions-row">
              <button
                className="primary-button sync-upload-btn"
                onClick={() => fileInputRef.current?.click()}
                disabled={isSyncing}
                type="button"
              >
                <Upload size={20} />
                <span>Select Photos &amp; Videos to Backup</span>
              </button>

              <button
                className="secondary-button"
                onClick={() => videoInputRef.current?.click()}
                disabled={isSyncing}
                title="Select 4K / MOV / MP4 video files"
                type="button"
              >
                <Video size={18} color="var(--accent)" />
                <span>Select 4K Videos Only</span>
              </button>

              <button
                className="secondary-button"
                onClick={() => setShowQr(!showQr)}
                title="Connect from iPhone"
                type="button"
              >
                <QrCode size={18} />
                <span>{showQr ? "Hide iPhone QR" : "Show iPhone QR"}</span>
              </button>

              <button
                className="secondary-button"
                onClick={() => void handleCopyLink()}
                title="Copy Address"
                type="button"
              >
                {copiedUrl ? <Check size={18} color="var(--system-green)" /> : <Copy size={18} />}
                <span>{copiedUrl ? "Copied Link!" : "Copy iPhone URL"}</span>
              </button>
            </div>

            {/* Hidden pickers */}
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/*,video/*,.heic,.heif,.mov,.mp4,.m4v,.hevc"
              onChange={(e) => {
                void handleFilesSelected(e.target.files);
              }}
              hidden
            />
            <input
              ref={videoInputRef}
              type="file"
              multiple
              accept="video/*,.mov,.mp4,.m4v,.hevc"
              onChange={(e) => {
                void handleFilesSelected(e.target.files);
              }}
              hidden
            />
          </div>

          {showQr ? (
            <div className="qr-pairing-card surface">
              <div className="qr-pairing-info">
                <h4>Pair Your iPhone Camera Instantly</h4>
                <p>Open the default <strong>Camera</strong> app on your iPhone and point it at this QR code:</p>
                <div className="qr-url-row">
                  <code className="mobile-url-box">{mobileUrl}</code>
                  <button
                    className="icon-button"
                    onClick={() => void handleCopyLink()}
                    title="Copy URL"
                    type="button"
                  >
                    {copiedUrl ? <Check size={16} color="var(--system-green)" /> : <Copy size={16} />}
                  </button>
                </div>
                <small>Connected to your local home network. Ensure iPhone Wi-Fi matches your PC.</small>
              </div>
              <div className="qr-code-display">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt="iPhone Scan QR"
                    className="qr-img"
                    width={180}
                    height={180}
                  />
                ) : (
                  <div className="qr-placeholder">Generating QR…</div>
                )}
              </div>
            </div>
          ) : null}

          {syncQueue.length > 0 ? (
            <div className="sync-progress-section surface">
              <div className="sync-progress-header">
                <div>
                  <h4>Sync Queue ({completedCount} / {totalCount} Files)</h4>
                  <small>
                    {formatBytes(uploadedBytes)} of {formatBytes(totalBytes)} ({overallPercentage}%)
                  </small>
                </div>
                {isSyncing ? (
                  <span className="sync-badge syncing">
                    <RefreshCw size={14} className="spin" /> Uploading…
                  </span>
                ) : (
                  <span className="sync-badge done">
                    <CheckCircle2 size={14} /> Completed
                  </span>
                )}
              </div>

              <div className="sync-overall-bar">
                <div
                  className="sync-overall-fill"
                  style={{ width: `${overallPercentage}%` }}
                />
              </div>

              <div className="sync-items-list">
                {syncQueue.map((item) => (
                  <div key={item.id} className="sync-item-row">
                    <div className="sync-item-info">
                      <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                        {item.isVideo ? (
                          <Film size={16} color="var(--accent)" />
                        ) : (
                          <Camera size={16} color="var(--text-secondary)" />
                        )}
                        <span className="sync-item-name">{item.name}</span>
                        {item.isVideo ? (
                          <span className="badge-subtle video-badge">VIDEO</span>
                        ) : null}
                      </div>
                      <small>{formatBytes(item.size)}</small>
                    </div>

                    <div className="sync-item-status">
                      {item.status === "uploading" ? (
                        <div className="sync-item-progress-wrap">
                          <progress max={100} value={item.progress} />
                          <small>{item.progress}%</small>
                        </div>
                      ) : null}
                      {item.status === "done" ? (
                        <span className="status-chip success">
                          <CheckCircle2 size={14} /> Backed Up
                        </span>
                      ) : null}
                      {item.status === "error" ? (
                        <span className="status-chip error">
                          <AlertCircle size={14} /> {item.error || "Failed"}
                        </span>
                      ) : null}
                      {item.status === "pending" ? (
                        <span className="status-chip muted">Queued</span>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* TAB 2: IPHONE BACKUPS (SHOWS ONLY IPHONE BACKUP DATA) */}
      {activeTab === "backups" ? (
        <div className="iphone-backups-explorer">
          {/* Top Apple Stats Bar */}
          <div className="iphone-stats-bar">
            <div className="iphone-stat-card surface">
              <div className="stat-icon-wrap">
                <HardDrive size={22} color="var(--accent)" />
              </div>
              <div className="stat-content">
                <span className="stat-label">Total iPhone Media</span>
                <span className="stat-value">{backupsData?.totalFiles ?? 0}</span>
                <small className="stat-sub">{formatBytes(backupsData?.totalBytes ?? 0)} stored</small>
              </div>
            </div>

            <div className="iphone-stat-card surface">
              <div className="stat-icon-wrap">
                <Images size={22} color="#0a84ff" />
              </div>
              <div className="stat-content">
                <span className="stat-label">Photos &amp; Live Photos</span>
                <span className="stat-value">{backupsData?.photoCount ?? 0}</span>
                <small className="stat-sub">{formatBytes(backupsData?.totalPhotoBytes ?? 0)}</small>
              </div>
            </div>

            <div className="iphone-stat-card surface">
              <div className="stat-icon-wrap">
                <Video size={22} color="#ff375f" />
              </div>
              <div className="stat-content">
                <span className="stat-label">4K &amp; ProRes Videos</span>
                <span className="stat-value">{backupsData?.videoCount ?? 0}</span>
                <small className="stat-sub">{formatBytes(backupsData?.totalVideoBytes ?? 0)}</small>
              </div>
            </div>
          </div>

          {/* Filter, Search and View Controls */}
          <div className="iphone-controls-bar surface">
            <div className="iphone-search-wrap">
              <Search size={16} />
              <input
                type="text"
                placeholder="Search backed up iPhone photos &amp; videos…"
                value={backupSearch}
                onChange={(e) => setBackupSearch(e.target.value)}
                spellCheck={false}
              />
            </div>

            <div className="iphone-filter-pills">
              <button
                className={`filter-pill ${backupFilter === "all" ? "active" : ""}`}
                onClick={() => setBackupFilter("all")}
                type="button"
              >
                <Filter size={14} /> All ({backupsData?.totalFiles ?? 0})
              </button>
              <button
                className={`filter-pill ${backupFilter === "photos" ? "active" : ""}`}
                onClick={() => setBackupFilter("photos")}
                type="button"
              >
                <Images size={14} /> Photos ({backupsData?.photoCount ?? 0})
              </button>
              <button
                className={`filter-pill ${backupFilter === "videos" ? "active" : ""}`}
                onClick={() => setBackupFilter("videos")}
                type="button"
              >
                <Video size={14} /> 4K Videos ({backupsData?.videoCount ?? 0})
              </button>
            </div>

            <div className="iphone-view-toggles">
              <button
                className={`icon-button ${backupViewMode === "grid" ? "active" : ""}`}
                onClick={() => setBackupViewMode("grid")}
                title="Grid View"
                aria-label="Grid View"
                type="button"
              >
                <Grid size={16} />
              </button>
              <button
                className={`icon-button ${backupViewMode === "list" ? "active" : ""}`}
                onClick={() => setBackupViewMode("list")}
                title="List View"
                aria-label="List View"
                type="button"
              >
                <List size={16} />
              </button>
              <button
                className="icon-button"
                onClick={() => void fetchIphoneBackups()}
                title="Refresh Backups"
                aria-label="Refresh Backups"
                type="button"
              >
                <RefreshCw size={16} className={loadingBackups ? "spin" : ""} />
              </button>
            </div>
          </div>

          {/* Media Content */}
          {filteredBackups.length > 0 ? (
            backupViewMode === "grid" ? (
              <div className="iphone-media-grid">
                {filteredBackups.map((file) => {
                  const isVideo =
                    file.mimeType.toLowerCase().startsWith("video/") ||
                    /\.(mov|mp4|m4v|hevc)$/i.test(file.originalName);
                  const previewUrl = `/api/v1/previews/files/${file.id}`;
                  const hasImageError = Boolean(imageLoadErrors[file.id]);

                  return (
                    <div
                      key={file.id}
                      className="iphone-media-card surface"
                      onClick={() => onPreviewFile?.(file)}
                    >
                      <div className="media-preview-container">
                        {!hasImageError ? (
                          <img
                            src={previewUrl}
                            alt={file.originalName}
                            loading="lazy"
                            decoding="async"
                            onError={() =>
                              setImageLoadErrors((prev) => ({ ...prev, [file.id]: true }))
                            }
                          />
                        ) : (
                          <div className="media-fallback-icon">
                            {isVideo ? <Film size={36} color="var(--accent)" /> : <Camera size={36} />}
                          </div>
                        )}

                        {isVideo ? (
                          <div className="video-play-indicator">
                            <Play size={18} fill="white" color="white" />
                            <span className="video-badge-pill">4K VIDEO</span>
                          </div>
                        ) : null}

                        <div className="media-hover-overlay">
                          <button
                            className="media-overlay-action"
                            onClick={(e) => {
                              e.stopPropagation();
                              onPreviewFile?.(file);
                            }}
                            title="Preview File"
                            type="button"
                          >
                            <Eye size={16} />
                          </button>
                          <a
                            className="media-overlay-action"
                            href={`/api/v1/downloads/files/${file.id}`}
                            download={file.originalName}
                            onClick={(e) => e.stopPropagation()}
                            title="Download File"
                          >
                            <Download size={16} />
                          </a>
                          <button
                            className="media-overlay-action delete"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleDeleteFile(file);
                            }}
                            title="Delete to Recycle Bin"
                            type="button"
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </div>

                      <div className="media-card-footer">
                        <span className="media-card-name" title={file.originalName}>
                          {file.originalName}
                        </span>
                        <div className="media-card-meta">
                          <span>{formatBytes(file.size)}</span>
                          <span className="bullet-sep">•</span>
                          <span>{formatDateTime(file.createdAt)}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="iphone-media-list-container surface">
                <table className="iphone-list-table">
                  <thead>
                    <tr>
                      <th>Media Item</th>
                      <th>Type</th>
                      <th>Logical Path</th>
                      <th>Size</th>
                      <th>Uploaded</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredBackups.map((file) => {
                      const isVideo =
                        file.mimeType.toLowerCase().startsWith("video/") ||
                        /\.(mov|mp4|m4v|hevc)$/i.test(file.originalName);

                      return (
                        <tr
                          key={file.id}
                          className="iphone-list-row"
                          onClick={() => onPreviewFile?.(file)}
                        >
                          <td className="file-name-cell">
                            {isVideo ? (
                              <Video size={18} color="var(--accent)" />
                            ) : (
                              <Camera size={18} color="#0a84ff" />
                            )}
                            <span className="list-name-text">{file.originalName}</span>
                          </td>
                          <td>
                            <span className="badge-subtle">
                              {isVideo ? "4K Video / MOV" : "Photo / HEIC"}
                            </span>
                          </td>
                          <td className="path-cell">
                            <code>{file.logicalPath}</code>
                          </td>
                          <td>{formatBytes(file.size)}</td>
                          <td>{formatDateTime(file.createdAt)}</td>
                          <td className="actions-cell" onClick={(e) => e.stopPropagation()}>
                            <button
                              className="icon-button"
                              onClick={() => onPreviewFile?.(file)}
                              title="Preview"
                              type="button"
                            >
                              <Eye size={16} />
                            </button>
                            <a
                              className="icon-button"
                              href={`/api/v1/downloads/files/${file.id}`}
                              download={file.originalName}
                              title="Download"
                            >
                              <Download size={16} />
                            </a>
                            <button
                              className="icon-button"
                              onClick={() => void handleDeleteFile(file)}
                              title="Delete"
                              type="button"
                            >
                              <Trash2 size={16} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )
          ) : (
            <div className="empty-state surface" style={{ padding: "3rem 1.5rem" }}>
              <Smartphone size={48} color="var(--text-secondary)" />
              <h3>No iPhone Backups Found</h3>
              <p>
                {backupSearch
                  ? "No backed up media matches your search query."
                  : "Photos and 4K videos backed up from your iPhone will appear here organized by date and file type."}
              </p>
              <div style={{ display: "flex", gap: "0.75rem", marginTop: "1rem" }}>
                <button
                  className="primary-button"
                  onClick={() => setActiveTab("sync")}
                  type="button"
                >
                  <Upload size={16} />
                  <span>Open Backup Studio</span>
                </button>
                <button
                  className="secondary-button"
                  onClick={() => setShowQr(true)}
                  type="button"
                >
                  <QrCode size={16} />
                  <span>Show iPhone QR</span>
                </button>
              </div>
            </div>
          )}
        </div>
      ) : null}

      {/* TAB 3: IPHONE PWA GUIDE */}
      {activeTab === "guide" ? (
        <div className="sync-guide-card surface">
          <h3>How to Install HomeVault on Your iPhone (PWA)</h3>
          <p>
            HomeVault is engineered as a Progressive Web App (PWA) with full-screen support, safe-area ergonomics,
            and offline resilience.
          </p>

          <ol className="guide-steps">
            <li>
              <strong>Open Safari on your iPhone</strong>
              <p>
                Navigate to your HomeVault address: <br />
                <code>{mobileUrl}</code>
              </p>
            </li>
            <li>
              <strong>Tap the Share Button</strong>
              <p>In the bottom toolbar of Safari, tap the Share icon (square with arrow pointing up).</p>
            </li>
            <li>
              <strong>Select “Add to Home Screen”</strong>
              <p>Scroll down the share sheet and tap <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>.</p>
            </li>
            <li>
              <strong>Launch as a Native App</strong>
              <p>
                HomeVault will now appear on your iPhone home screen with the vault icon, running in full-screen
                without browser address bars.
              </p>
            </li>
          </ol>
        </div>
      ) : null}

      {/* TAB 4: APPLE SHORTCUTS & SHARESHEET MASTER GUIDE */}
      {activeTab === "shortcuts" ? (
        <div className="shortcuts-master-guide">
          <div className="shortcuts-hero surface">
            <div className="shortcuts-hero-header">
              <Share2 size={28} color="var(--accent)" />
              <div>
                <h3>Apple Shortcuts &amp; Share Sheet Automation Guide</h3>
                <p>
                  Zero-touch iPhone syncing. Upload any photo or 4K video straight from iOS Photos Share Sheet,
                  or automate nightly backups every time you plug your iPhone into power at home!
                </p>
              </div>
            </div>

            <div className="notice success" style={{ margin: "4px 0 10px 0" }}>
              <Zap size={18} />
              <span>
                <strong>Permanent Mobile Sync Token:</strong> The URL below includes your dedicated, persistent sync token. It is immune to CSRF errors and runs 24/7 in Apple Shortcuts without requiring web logins or cookies!
              </span>
            </div>

            <div className="quick-copy-strip">
              <span className="strip-label">Direct Upload URL:</span>
              <code className="strip-code">{uploadEndpointUrl}</code>
              <button
                className="secondary-button"
                onClick={() => void handleCopyShortcutUrl()}
                type="button"
              >
                {copiedUrl ? <Check size={16} color="var(--system-green)" /> : <Copy size={16} />}
                <span>{copiedUrl ? "Copied Endpoint!" : "Copy Upload URL"}</span>
              </button>
              <button
                className="secondary-button"
                onClick={() => void handleCopyCurl()}
                type="button"
              >
                {copiedCurl ? <Check size={16} color="var(--system-green)" /> : <Copy size={16} />}
                <span>{copiedCurl ? "Copied cURL!" : "Copy cURL Recipe"}</span>
              </button>
            </div>
          </div>

          <div className="shortcuts-methods-grid">
            {/* METHOD 1: SHARE SHEET */}
            <div className="shortcut-card surface">
              <div className="shortcut-card-header">
                <div className="method-pill coral">METHOD 1</div>
                <h4>iOS Share Sheet (“Send to HomeVault”)</h4>
                <p>
                  Select photos or 4K videos in Apple Photos app, tap Share, and tap “Send to HomeVault” to upload
                  instantly.
                </p>
              </div>

              <div className="shortcut-action-blocks">
                <div className="action-block block-coral">
                  <span className="block-type">RECEIVE INPUT</span>
                  <span className="block-title">Shortcut Input</span>
                  <span className="block-detail">Receives <strong>Images, Videos &amp; Media</strong> from <strong>Share Sheet</strong></span>
                </div>

                <div className="action-block block-lavender">
                  <span className="block-type">NETWORK ACTION</span>
                  <span className="block-title">Get Contents of URL</span>
                  <span className="block-detail">
                    <strong>URL:</strong> <code>{uploadEndpointUrl}</code><br />
                    <strong>Method:</strong> POST<br />
                    <strong>Request Body:</strong> File<br />
                    <strong>File:</strong> Shortcut Input
                  </span>
                </div>

                <div className="action-block block-emerald">
                  <span className="block-type">FEEDBACK</span>
                  <span className="block-title">Show Notification</span>
                  <span className="block-detail">“Backed up to HomeVault successfully!”</span>
                </div>
              </div>

              <div className="step-by-step-box">
                <h5>Step-by-Step Creation on iPhone:</h5>
                <ol className="shortcut-numbered-steps">
                  <li>
                    Open the built-in <strong>Shortcuts</strong> app on your iPhone and tap the <strong>+</strong> button in the top right corner.
                  </li>
                  <li>
                    Tap the title at the top, rename to <strong>“Send to HomeVault”</strong>, and choose a blue Safe or Cloud icon.
                  </li>
                  <li>
                    Tap the <strong>(i)</strong> Info icon at the bottom and switch ON <strong>“Show in Share Sheet”</strong>.
                  </li>
                  <li>
                    Tap <strong>“Receive Any input from Share Sheet”</strong> and deselect everything except <strong>Images</strong> and <strong>Media</strong>.
                  </li>
                  <li>
                    Tap <strong>Add Action</strong>, search for <strong>“Get Contents of URL”</strong>:
                    <ul>
                      <li>Set URL to: <code>{uploadEndpointUrl}</code></li>
                      <li>Tap the chevron to expand options: set <strong>Method</strong> to <strong>POST</strong></li>
                      <li>Set <strong>Request Body</strong> to <strong>File</strong></li>
                      <li>Tap <strong>File</strong> and select <strong>Shortcut Input</strong></li>
                    </ul>
                  </li>
                  <li>
                    Add Action <strong>“Show Notification”</strong> with message <em>“Uploaded to HomeVault!”</em>.
                  </li>
                  <li>
                    Tap <strong>Done</strong>! Now open your iPhone Photos app, select photos or 4K videos, tap Share, and tap <strong>“Send to HomeVault”</strong>!
                  </li>
                </ol>
              </div>
            </div>

            {/* METHOD 2: INCREMENTAL CAMERA ROLL DELTA SYNC */}
            <div className="shortcut-card surface">
              <div className="shortcut-card-header">
                <div className="method-pill cobalt">METHOD 2 (RECOMMENDED)</div>
                <h4>Smart Delta Sync: All Unbacked-Up Photos &amp; Videos</h4>
                <p>
                  Zero duplicates, whole-library coverage. Syncs your entire camera roll (not just today) and skips anything already safely backed up. Runs automatically on charger or on-demand!
                </p>
              </div>

              <div className="shortcut-action-blocks">
                <div className="action-block block-yellow">
                  <span className="block-type">TRIGGER</span>
                  <span className="block-title">Personal Automation / Widget</span>
                  <span className="block-detail">
                    When iPhone <strong>Connects to Charger</strong> (or tap Shortcut icon)<br />
                    Execution: <strong>Run Immediately</strong> (Turn off “Notify When Run”)
                  </span>
                </div>

                <div className="action-block block-cobalt">
                  <span className="block-type">DELTA QUERY</span>
                  <span className="block-title">Find Photos</span>
                  <span className="block-detail">
                    Filter: <strong>Album is not “HomeVault”</strong><br />
                    Sort: <strong>Date Taken</strong> (Oldest First) • Limit: <strong>50 Photos</strong>
                  </span>
                </div>

                <div className="action-block block-orange">
                  <span className="block-type">LOOP SCRIPTING</span>
                  <span className="block-title">Repeat with Each Item</span>
                  <span className="block-detail">
                    Direct binary stream post to HomeVault with <code>duplicateAction=cancel</code>
                  </span>
                </div>

                <div className="action-block block-emerald">
                  <span className="block-type">SYNC STATE REGISTRY</span>
                  <span className="block-title">Add to Album “HomeVault”</span>
                  <span className="block-detail">
                    Adds uploaded photo/video to local “HomeVault” album so it is never re-scanned!
                  </span>
                </div>
              </div>

              <div className="step-by-step-box">
                <h5>Step-by-Step Setup on iPhone (One-time, 2 minutes):</h5>
                <ol className="shortcut-numbered-steps">
                  <li>
                    Open your iPhone <strong>Photos</strong> app &gt; tap <strong>Albums</strong> &gt; tap <strong>+</strong> &gt; tap <strong>New Album</strong> &gt; name it <strong>“HomeVault”</strong>. (This acts as your on-device sync registry).
                  </li>
                  <li>
                    In the <strong>Shortcuts</strong> app, tap the <strong>Automation</strong> tab &gt; tap <strong>+</strong> &gt; choose <strong>Charger</strong> (or create a standard Shortcut you can tap anytime).
                  </li>
                  <li>
                    Select <strong>“Is Connected”</strong>, choose <strong>“Run Immediately”</strong>, and tap <strong>Next</strong>.
                  </li>
                  <li>
                    Tap <strong>New Blank Automation</strong>, then tap <strong>Add Action</strong>.
                  </li>
                  <li>
                    Search for <strong>“Find Photos”</strong>:
                    <ul>
                      <li>Tap <strong>Add Filter</strong>: set <strong>“Album”</strong> is not <strong>“HomeVault”</strong>. <em>(This searches your whole library, not just today!)</em></li>
                      <li>Tap <strong>Sort by</strong>: set to <strong>Date Taken</strong> &gt; <strong>Oldest First</strong> (or Newest First).</li>
                      <li>Toggle <strong>Limit</strong> ON &gt; set to <strong>50 Photos</strong>. <em>(Ensures silky-smooth batches without iOS terminating background memory)</em>.</li>
                    </ul>
                  </li>
                  <li>
                    Search for <strong>“Repeat with Each”</strong> (it will automatically loop through the 50 unbacked-up items).
                  </li>
                  <li>
                    Inside the Repeat loop, add <strong>“Get Contents of URL”</strong>:
                    <ul>
                      <li>URL: <code>{uploadEndpointUrl}</code></li>
                      <li>Method: <strong>POST</strong></li>
                      <li>Request Body: <strong>File</strong></li>
                      <li>File: choose <strong>Repeat Item</strong></li>
                    </ul>
                  </li>
                  <li>
                    Immediately below the URL action (still inside the Repeat loop), add action <strong>“Add to Album”</strong>:
                    <ul>
                      <li>Add <strong>Repeat Item</strong> to album <strong>“HomeVault”</strong>.</li>
                    </ul>
                  </li>
                  <li>
                    Tap <strong>Done</strong>!
                  </li>
                </ol>

                <div className="notice success" style={{ marginTop: "1rem" }}>
                  <CheckCircle2 size={16} />
                  <span>
                    <strong>Why this is completely seamless:</strong> It never limits you to "Today". It automatically discovers every photo and video taken across months or years that has not been backed up yet. As each item is uploaded, it gets added to the “HomeVault” album, so future runs seamlessly skip it on-device without wasting battery or data!
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
