import { useCallback, useEffect, useRef, useState } from "react";
import type { DragEvent, FormEvent, ReactElement, ReactNode } from "react";
import {
  ArrowLeft,
  Camera,
  Check,
  Download,
  File,
  FileText,
  Folder,
  Grid3X3,
  HardDrive,
  Image,
  LayoutDashboard,
  List,
  LogOut,
  MonitorSmartphone,
  Moon,
  MoreVertical,
  Plus,
  Recycle,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  api,
  type Breadcrumb,
  type DashboardSummary,
  type DirectoryContents,
  type FileItem,
  type FolderItem,
  type NetworkInfo,
  type RemoteAccessStatus,
  type Session,
  type SystemHealth,
  type UploadProgress,
  type User,
} from "./api";

type Tab = "dashboard" | "files" | "gallery" | "recycle" | "settings";
type Theme = "system" | "light" | "dark";
type LayoutMode = "list" | "grid";
type PreviewKind = "image" | "video" | "audio" | "pdf" | "text" | "other";
type ConfirmTone = "default" | "danger";

interface ConfirmAction {
  title: string;
  message: string;
  confirmLabel: string;
  tone?: ConfirmTone;
  onConfirm: () => Promise<void>;
}

interface AuthState {
  user: User | null;
  session: Session | null;
  needsSetup: boolean;
}

export function App(): ReactElement {
  const [auth, setAuth] = useState<AuthState | null>(null);
  const [activeTab, setActiveTab] = useState<Tab>("files");
  const [theme, setTheme] = useState<Theme>(
    () => (localStorage.getItem("homevault-theme") as Theme | null) ?? "system",
  );
  const [error, setError] = useState<string | null>(null);

  const refreshAuth = useCallback(async () => {
    const [setup, session] = await Promise.all([
      api.get<{ needsSetup: boolean }>("/api/v1/auth/setup-status"),
      api.get<{ user: User | null; session: Session | null }>(
        "/api/v1/auth/session",
      ),
    ]);
    setAuth({
      needsSetup: setup.needsSetup,
      user: session.user,
      session: session.session,
    });
  }, []);

  useEffect(() => {
    refreshAuth().catch((err: unknown) => setError(readError(err)));
  }, [refreshAuth]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("homevault-theme", theme);
  }, [theme]);

  const handleLogout = async (): Promise<void> => {
    await api.post("/api/v1/auth/logout");
    await refreshAuth();
  };

  if (!auth) {
    return <LoadingScreen message="HomeVault" />;
  }

  if (auth.needsSetup) {
    return <SetupScreen onDone={refreshAuth} />;
  }

  if (!auth.user || !auth.session) {
    return <LoginScreen onDone={refreshAuth} />;
  }

  const navItems: Array<{ tab: Tab; label: string; icon: ReactElement }> = [
    {
      tab: "dashboard",
      label: "Dashboard",
      icon: <LayoutDashboard size={20} />,
    },
    { tab: "files", label: "Files", icon: <Folder size={20} /> },
    { tab: "gallery", label: "Gallery", icon: <Image size={20} /> },
    { tab: "recycle", label: "Recycle", icon: <Recycle size={20} /> },
    { tab: "settings", label: "Settings", icon: <Settings size={20} /> },
  ];

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <HardDrive size={24} />
          <span>HomeVault</span>
        </div>
        <nav className="nav-list" aria-label="Primary">
          {navItems.map((item) => (
            <button
              key={item.tab}
              className={
                activeTab === item.tab ? "nav-button active" : "nav-button"
              }
              onClick={() => setActiveTab(item.tab)}
              title={item.label}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </nav>
        <button
          className="nav-button"
          onClick={() => void handleLogout()}
          title="Log out"
        >
          <LogOut size={20} />
          <span>Log out</span>
        </button>
      </aside>

      <main className="workspace">
        <header className="topbar">
          <div>
            <h1>{navItems.find((item) => item.tab === activeTab)?.label}</h1>
            <p>{auth.user.username}</p>
          </div>
          <ThemeSwitch theme={theme} setTheme={setTheme} />
        </header>

        {error ? (
          <div className="notice error">
            <span>{error}</span>
            <button onClick={() => setError(null)} title="Dismiss">
              <X size={18} />
            </button>
          </div>
        ) : null}

        {activeTab === "dashboard" ? <Dashboard /> : null}
        {activeTab === "files" ? <FilesView galleryOnly={false} /> : null}
        {activeTab === "gallery" ? <FilesView galleryOnly={true} /> : null}
        {activeTab === "recycle" ? <RecycleView /> : null}
        {activeTab === "settings" ? (
          <SettingsView
            onLogout={handleLogout}
            theme={theme}
            setTheme={setTheme}
            user={auth.user}
          />
        ) : null}
      </main>

      <nav className="bottom-nav" aria-label="Mobile primary">
        {navItems.map((item) => (
          <button
            key={item.tab}
            className={
              activeTab === item.tab ? "bottom-button active" : "bottom-button"
            }
            onClick={() => setActiveTab(item.tab)}
            title={item.label}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}

function SetupScreen({
  onDone,
}: {
  onDone: () => Promise<void>;
}): ReactElement {
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [requireApproval, setRequireApproval] = useState(false);
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    try {
      const result = await api.post<{ recoveryCodes: string[] }>(
        "/api/v1/auth/setup",
        {
          username,
          password,
          generateRecoveryCodes: true,
          requireNewDeviceApproval: requireApproval,
        },
      );
      setRecoveryCodes(result.recoveryCodes);
      await onDone();
    } catch (err) {
      setError(readError(err));
    }
  };

  return (
    <AuthFrame title="HomeVault">
      <form className="auth-form" onSubmit={(event) => void submit(event)}>
        <label>
          Username
          <input
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            autoComplete="username"
          />
        </label>
        <label>
          Password
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="new-password"
          />
        </label>
        <label className="check-row">
          <input
            type="checkbox"
            checked={requireApproval}
            onChange={(event) => setRequireApproval(event.target.checked)}
          />
          <span>Approve new device sessions</span>
        </label>
        {error ? <p className="form-error">{error}</p> : null}
        <button className="primary-button" type="submit">
          <Check size={18} />
          <span>Create admin</span>
        </button>
      </form>
      {recoveryCodes.length > 0 ? (
        <div className="recovery-list">
          {recoveryCodes.map((code) => (
            <code key={code}>{code}</code>
          ))}
        </div>
      ) : null}
    </AuthFrame>
  );
}

function LoginScreen({
  onDone,
}: {
  onDone: () => Promise<void>;
}): ReactElement {
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    try {
      await api.post("/api/v1/auth/login", { username, password });
      await onDone();
    } catch (err) {
      setError(readError(err));
    }
  };

  return (
    <AuthFrame title="HomeVault">
      <form className="auth-form" onSubmit={(event) => void submit(event)}>
        <label>
          Username
          <input
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            autoComplete="username"
          />
        </label>
        <label>
          Password
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
          />
        </label>
        {error ? <p className="form-error">{error}</p> : null}
        <button className="primary-button" type="submit">
          <ShieldCheck size={18} />
          <span>Log in</span>
        </button>
      </form>
    </AuthFrame>
  );
}

function AuthFrame({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}): ReactElement {
  return (
    <main className="auth-screen">
      <section className="auth-panel">
        <div className="brand auth-brand">
          <HardDrive size={28} />
          <h1>{title}</h1>
        </div>
        {children}
      </section>
    </main>
  );
}

function FilesView({ galleryOnly }: { galleryOnly: boolean }): ReactElement {
  const [contents, setContents] = useState<DirectoryContents>({
    folders: [],
    files: [],
  });
  const [breadcrumbs, setBreadcrumbs] = useState<Breadcrumb[]>([
    { id: null, name: "Files" },
  ]);
  const [query, setQuery] = useState("");
  const [layout, setLayout] = useState<LayoutMode>(
    galleryOnly ? "grid" : "list",
  );
  const [sortBy, setSortBy] = useState("name");
  const [preview, setPreview] = useState<FileItem | null>(null);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(
    null,
  );
  const [uploads, setUploads] = useState<UploadProgress[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement | null>(null);
  const cameraInput = useRef<HTMLInputElement | null>(null);
  const currentUploadAbort = useRef<(() => void) | null>(null);
  const currentParentId = breadcrumbs.at(-1)?.id ?? null;

  const refresh = useCallback(async () => {
    const params = new URLSearchParams({ sortBy, direction: "asc" });
    if (currentParentId) params.set("parentId", currentParentId);
    if (query.trim()) params.set("search", query.trim());
    if (galleryOnly) params.set("fileType", "image/");
    const data = await api.get<DirectoryContents>(
      `/api/v1/files?${params.toString()}`,
    );
    setContents(data);
    if (data.breadcrumbs) setBreadcrumbs(data.breadcrumbs);
  }, [currentParentId, galleryOnly, query, sortBy]);

  useEffect(() => {
    refresh().catch((err: unknown) => setError(readError(err)));
  }, [refresh]);

  const openFolder = (folder: FolderItem): void => {
    setBreadcrumbs((items) => [...items, { id: folder.id, name: folder.name }]);
  };

  const createFolder = async (): Promise<void> => {
    const name = window.prompt("Folder name");
    if (!name) return;
    await api.post("/api/v1/folders", { name, parentId: currentParentId });
    await refresh();
  };

  const uploadFiles = async (
    selectedFiles: FileList | File[] | null,
  ): Promise<void> => {
    const fileArray = Array.from(selectedFiles ?? []);

    if (fileArray.length === 0) return;

    setUploads(
      fileArray.map((file) => ({
        filename: file.name,
        loaded: 0,
        total: file.size,
        status: "uploading",
      })),
    );

    try {
      const task = await api.upload(
        fileArray,
        currentParentId,
        "keep",
        (progress) => {
          setUploads((items) => upsertProgress(items, progress));
        },
      );
      currentUploadAbort.current = task.abort;
      await task.promise;
      setUploads((items) => items.map((item) => ({ ...item, status: "done" })));
      await refresh();
    } catch (err) {
      const message = readError(err);
      const cancelled = message.toLowerCase().includes("cancel");
      setUploads((items) =>
        items.map((item) => ({
          ...item,
          status: cancelled ? "cancelled" : "failed",
        })),
      );
      if (!cancelled) {
        setError(message);
      }
    } finally {
      currentUploadAbort.current = null;
      if (fileInput.current) fileInput.current.value = "";
      if (cameraInput.current) cameraInput.current.value = "";
    }
  };

  const cancelUpload = (): void => {
    currentUploadAbort.current?.();
    setUploads((items) =>
      items.map((item) =>
        item.status === "uploading" ? { ...item, status: "cancelled" } : item,
      ),
    );
  };

  const handleDragOver = (event: DragEvent<HTMLElement>): void => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    setDragActive(true);
  };

  const handleDragLeave = (event: DragEvent<HTMLElement>): void => {
    const relatedTarget = event.relatedTarget;

    if (
      !(relatedTarget instanceof Node) ||
      !event.currentTarget.contains(relatedTarget)
    ) {
      setDragActive(false);
    }
  };

  const handleDrop = (event: DragEvent<HTMLElement>): void => {
    event.preventDefault();
    setDragActive(false);
    void uploadFiles(event.dataTransfer.files);
  };

  const removeFile = (file: FileItem): void => {
    setConfirmAction({
      title: "Move to recycle bin",
      message: file.originalName,
      confirmLabel: "Move to recycle",
      tone: "danger",
      onConfirm: async () => {
        await api.delete(`/api/v1/files/${file.id}`);
        await refresh();
      },
    });
  };

  const renameFile = async (file: FileItem): Promise<void> => {
    const name = window.prompt("Name", file.originalName);
    if (!name) return;
    await api.patch(`/api/v1/files/${file.id}`, { name });
    await refresh();
  };

  const files = galleryOnly
    ? contents.files.filter((file) => file.mimeType.startsWith("image/"))
    : contents.files;

  return (
    <section
      className={dragActive ? "surface drop-active" : "surface"}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <div className="toolbar">
        <div className="breadcrumb">
          {breadcrumbs.length > 1 ? (
            <button
              className="icon-button"
              onClick={() => setBreadcrumbs((items) => items.slice(0, -1))}
              title="Back"
            >
              <ArrowLeft size={18} />
            </button>
          ) : null}
          {breadcrumbs.map((crumb, index) => (
            <button
              key={`${crumb.id ?? "root"}-${index}`}
              onClick={() =>
                setBreadcrumbs((items) => items.slice(0, index + 1))
              }
            >
              {crumb.name}
            </button>
          ))}
        </div>
        <div className="toolbar-actions">
          <button
            className="icon-button"
            onClick={() => void refresh()}
            title="Refresh"
          >
            <RefreshCw size={18} />
          </button>
          {!galleryOnly ? (
            <button
              className="icon-button"
              onClick={() => void createFolder()}
              title="New folder"
            >
              <Plus size={18} />
            </button>
          ) : null}
          <button
            className="icon-button"
            onClick={() => fileInput.current?.click()}
            title="Upload"
          >
            <Upload size={18} />
          </button>
          <button
            className="icon-button"
            onClick={() => cameraInput.current?.click()}
            title="Camera upload"
          >
            <Camera size={18} />
          </button>
          <input
            ref={fileInput}
            type="file"
            multiple
            accept={galleryOnly ? "image/*" : undefined}
            onChange={(event) => void uploadFiles(event.target.files)}
            hidden
          />
          <input
            ref={cameraInput}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={(event) => void uploadFiles(event.target.files)}
            hidden
          />
        </div>
      </div>

      <div className="filter-row">
        <label className="search-box">
          <Search size={18} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search"
          />
        </label>
        <select
          value={sortBy}
          onChange={(event) => setSortBy(event.target.value)}
        >
          <option value="name">Name</option>
          <option value="size">Size</option>
          <option value="type">Type</option>
          <option value="date">Date</option>
        </select>
        <button
          className="icon-button"
          onClick={() => setLayout(layout === "list" ? "grid" : "list")}
          title="Layout"
        >
          {layout === "list" ? <Grid3X3 size={18} /> : <List size={18} />}
        </button>
      </div>

      {uploads.length > 0 ? (
        <div className="upload-tray">
          {uploads.map((upload) => (
            <div key={upload.filename}>
              <span>{upload.filename}</span>
              <progress max={upload.total || 1} value={upload.loaded} />
              <small>{upload.status}</small>
              <button
                className="icon-button"
                onClick={cancelUpload}
                disabled={upload.status !== "uploading"}
                title="Cancel upload"
              >
                <X size={16} />
              </button>
            </div>
          ))}
        </div>
      ) : null}

      {error ? <p className="form-error">{error}</p> : null}

      <div className={layout === "grid" ? "item-grid" : "item-list"}>
        {!galleryOnly
          ? contents.folders.map((folder) => (
              <button
                className="file-row folder-row"
                key={folder.id}
                onClick={() => openFolder(folder)}
              >
                <Folder size={22} />
                <span>{folder.name}</span>
                <small>{formatBytes(folder.size)}</small>
              </button>
            ))
          : null}
        {files.map((file) => (
          <div className="file-row" key={file.id}>
            <button
              className="file-main"
              onClick={() => setPreview(file)}
              title="Preview"
              aria-label={`Preview ${file.originalName}`}
            >
              {fileIcon(file)}
              <span>{file.originalName}</span>
              <small>{formatBytes(file.size)}</small>
            </button>
            <div className="row-actions">
              <a
                className="icon-button"
                href={`/api/v1/downloads/files/${file.id}`}
                title="Download"
                aria-label={`Download ${file.originalName}`}
              >
                <Download size={18} />
              </a>
              <button
                className="icon-button"
                onClick={() => void renameFile(file)}
                title="Rename"
                aria-label={`Rename ${file.originalName}`}
              >
                <MoreVertical size={18} />
              </button>
              <button
                className="icon-button danger"
                onClick={() => removeFile(file)}
                title="Delete"
                aria-label={`Delete ${file.originalName}`}
              >
                <Trash2 size={18} />
              </button>
            </div>
          </div>
        ))}
      </div>

      {preview ? (
        <PreviewDialog file={preview} onClose={() => setPreview(null)} />
      ) : null}
      {confirmAction ? (
        <ConfirmDialog
          action={confirmAction}
          onClose={() => setConfirmAction(null)}
        />
      ) : null}
    </section>
  );
}

function PreviewDialog({
  file,
  onClose,
}: {
  file: FileItem;
  onClose: () => void;
}): ReactElement {
  const url = `/api/v1/previews/files/${file.id}`;
  const kind = previewKind(file);
  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Preview ${file.originalName}`}
    >
      <div className="preview-modal">
        <header>
          <div className="preview-title">
            <strong>{file.originalName}</strong>
            <small>
              {file.mimeType || "Unknown type"} - {formatBytes(file.size)}
            </small>
          </div>
          <div className="row-actions">
            <a
              className="icon-button"
              href={`/api/v1/downloads/files/${file.id}`}
              title="Download"
              aria-label={`Download ${file.originalName}`}
            >
              <Download size={18} />
            </a>
            <button className="icon-button" onClick={onClose} title="Close">
              <X size={18} />
            </button>
          </div>
        </header>
        <div className="preview-body">
          {kind === "image" ? <img src={url} alt={file.originalName} /> : null}
          {kind === "video" ? <video src={url} controls /> : null}
          {kind === "audio" ? <audio src={url} controls /> : null}
          {kind === "pdf" || kind === "text" ? (
            <iframe src={url} title={file.originalName} />
          ) : null}
          {kind === "other" ? (
            <div className="preview-fallback">
              <File size={44} />
              <strong>{file.originalName}</strong>
              <span>{file.mimeType || "Preview unavailable"}</span>
              <a
                className="primary-button"
                href={`/api/v1/downloads/files/${file.id}`}
              >
                <Download size={18} />
                <span>Download</span>
              </a>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function RecycleView(): ReactElement {
  const [contents, setContents] = useState<DirectoryContents>({
    folders: [],
    files: [],
  });
  const [error, setError] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(
    null,
  );

  const refresh = useCallback(async () => {
    setContents(await api.get<DirectoryContents>("/api/v1/recycle-bin"));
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

  const purge = (type: "file" | "folder", id: string, name: string): void => {
    setConfirmAction({
      title: "Delete permanently",
      message: name,
      confirmLabel: "Delete forever",
      tone: "danger",
      onConfirm: async () => {
        await api.delete(`/api/v1/recycle-bin/${id}?type=${type}`);
        await refresh();
      },
    });
  };

  const emptyRecycleBin = (): void => {
    setConfirmAction({
      title: "Empty recycle bin",
      message: "All recycled files and folders will be permanently deleted.",
      confirmLabel: "Empty",
      tone: "danger",
      onConfirm: async () => {
        await api.post("/api/v1/recycle-bin/empty");
        await refresh();
      },
    });
  };

  return (
    <section className="surface">
      <div className="toolbar">
        <h2>Recycle</h2>
        <button
          className="icon-button danger"
          onClick={emptyRecycleBin}
          title="Empty"
        >
          <Trash2 size={18} />
        </button>
      </div>
      {error ? <p className="form-error">{error}</p> : null}
      <div className="item-list">
        {contents.folders.map((folder) => (
          <RecycleRow
            key={folder.id}
            icon={<Folder size={22} />}
            name={folder.name}
            onRestore={() => void restore("folder", folder.id)}
            onPurge={() => purge("folder", folder.id, folder.name)}
          />
        ))}
        {contents.files.map((file) => (
          <RecycleRow
            key={file.id}
            icon={<File size={22} />}
            name={file.originalName}
            onRestore={() => void restore("file", file.id)}
            onPurge={() => purge("file", file.id, file.originalName)}
          />
        ))}
      </div>
      {confirmAction ? (
        <ConfirmDialog
          action={confirmAction}
          onClose={() => setConfirmAction(null)}
        />
      ) : null}
    </section>
  );
}

function RecycleRow({
  icon,
  name,
  onRestore,
  onPurge,
}: {
  icon: ReactElement;
  name: string;
  onRestore: () => void;
  onPurge: () => void;
}): ReactElement {
  return (
    <div className="file-row">
      <div className="file-main">
        {icon}
        <span>{name}</span>
      </div>
      <div className="row-actions">
        <button className="icon-button" onClick={onRestore} title="Restore">
          <RefreshCw size={18} />
        </button>
        <button
          className="icon-button danger"
          onClick={onPurge}
          title="Delete permanently"
        >
          <Trash2 size={18} />
        </button>
      </div>
    </div>
  );
}

function Dashboard(): ReactElement {
  const [health, setHealth] = useState<SystemHealth | null>(null);
  const [network, setNetwork] = useState<NetworkInfo | null>(null);
  const [remote, setRemote] = useState<RemoteAccessStatus | null>(null);
  const [dashboard, setDashboard] = useState<DashboardSummary | null>(null);

  const refresh = useCallback(async () => {
    const [healthData, networkData, remoteData, dashboardData] =
      await Promise.all([
        api.get<SystemHealth>("/api/v1/system/health"),
        api.get<NetworkInfo>("/api/v1/system/network-info"),
        api.get<RemoteAccessStatus>("/api/v1/system/remote-access"),
        api.get<DashboardSummary>("/api/v1/dashboard"),
      ]);
    setHealth(healthData);
    setNetwork(networkData);
    setRemote(remoteData);
    setDashboard(dashboardData);
  }, []);

  useEffect(() => {
    refresh().catch(() => undefined);
  }, [refresh]);

  return (
    <section className="dashboard-grid">
      <Metric
        icon={<HardDrive size={20} />}
        label="Files"
        value={String(dashboard?.counts.files ?? 0)}
      />
      <Metric
        icon={<Folder size={20} />}
        label="Folders"
        value={String(dashboard?.counts.folders ?? 0)}
      />
      <Metric
        icon={<Image size={20} />}
        label="Photos"
        value={String(dashboard?.counts.photos ?? 0)}
      />
      <Metric
        icon={<File size={20} />}
        label="Documents"
        value={String(dashboard?.counts.documents ?? 0)}
      />
      <Metric
        icon={<Upload size={20} />}
        label="Used storage"
        value={formatBytes(dashboard?.storage.usedBytes ?? "0")}
      />
      <Metric
        icon={<Recycle size={20} />}
        label="Recycle bin"
        value={formatBytes(dashboard?.storage.recycleBinBytes ?? "0")}
      />
      <Metric
        icon={<HardDrive size={20} />}
        label="Free"
        value={formatBytes(dashboard?.storage.freeBytes ?? "0")}
      />
      <Metric
        icon={<Image size={20} />}
        label="Videos"
        value={String(dashboard?.counts.videos ?? 0)}
      />
      <StatusBand
        title="Storage"
        value={health?.storage.ok ? "Ready" : "Unavailable"}
      />
      <StatusBand
        title="Database"
        value={health?.database.ok ? "Ready" : "Unavailable"}
      />
      <StatusBand
        title="Network"
        value={network?.addresses.at(0)?.address ?? "Localhost"}
      />
      <StatusBand title="Outside Wi-Fi" value={remoteAccessLabel(remote)} />
      <StatusBand
        title="Sleep/wake"
        value={
          health?.runtime.lastClockGapAt
            ? `Resume seen ${formatDateTime(health.runtime.lastClockGapAt)}`
            : "No recent sleep"
        }
      />
      <ActivityPanel
        title="Recent uploads"
        rows={
          dashboard?.recentUploads.map((upload) => ({
            id: upload.id,
            label: upload.originalName,
            detail: `${upload.status} - ${formatBytes(upload.bytesReceived)}`,
          })) ?? []
        }
        empty="No uploads yet"
      />
      <ActivityPanel
        title="Recent activity"
        rows={
          dashboard?.recentActivity.map((activity) => ({
            id: activity.id,
            label: activity.action,
            detail: activity.outcome,
          })) ?? []
        }
        empty="No activity yet"
      />
      <StatusBand
        title="Latest backup"
        value={
          dashboard?.backup.latest
            ? dashboard.backup.latest.status
            : "No backup recorded"
        }
      />
    </section>
  );
}

function ActivityPanel({
  title,
  rows,
  empty,
}: {
  title: string;
  rows: Array<{ id: string; label: string; detail: string }>;
  empty: string;
}): ReactElement {
  return (
    <div className="surface activity-panel">
      <h2>{title}</h2>
      <div className="activity-list">
        {rows.length > 0 ? (
          rows.map((row) => (
            <div key={row.id} className="activity-row">
              <span>{row.label}</span>
              <small>{row.detail}</small>
            </div>
          ))
        ) : (
          <small>{empty}</small>
        )}
      </div>
    </div>
  );
}

function SettingsView({
  onLogout,
  theme,
  setTheme,
  user,
}: {
  onLogout: () => Promise<void>;
  theme: Theme;
  setTheme: (theme: Theme) => void;
  user: User;
}): ReactElement {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [dashboard, setDashboard] = useState<DashboardSummary | null>(null);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [settingsMessage, setSettingsMessage] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(
    null,
  );

  const refresh = useCallback(async () => {
    const [sessionData, dashboardData] = await Promise.all([
      api.get<{ sessions: Session[] }>("/api/v1/auth/sessions"),
      api.get<DashboardSummary>("/api/v1/dashboard"),
    ]);
    setSessions(sessionData.sessions);
    setDashboard(dashboardData);
  }, []);

  useEffect(() => {
    refresh().catch((err: unknown) => setSettingsError(readError(err)));
  }, [refresh]);

  const changePassword = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setSettingsError(null);
    setSettingsMessage(null);
    try {
      await api.post("/api/v1/auth/change-password", {
        currentPassword,
        newPassword,
        logoutOtherSessions: true,
      });
      setCurrentPassword("");
      setNewPassword("");
      setSettingsMessage("Password changed.");
      await refresh();
    } catch (err) {
      setSettingsError(readError(err));
    }
  };

  const revoke = (session: Session): void => {
    setConfirmAction({
      title: "Log out device",
      message: session.deviceName ?? "Device",
      confirmLabel: "Log out",
      tone: "danger",
      onConfirm: async () => {
        await api.delete(`/api/v1/auth/sessions/${session.id}`);
        await refresh();
      },
    });
  };

  const approve = async (session: Session): Promise<void> => {
    await api.post(`/api/v1/auth/sessions/${session.id}/approve`);
    await refresh();
  };

  const reject = (session: Session): void => {
    setConfirmAction({
      title: "Reject device",
      message: session.deviceName ?? "Device",
      confirmLabel: "Reject",
      tone: "danger",
      onConfirm: async () => {
        await api.post(`/api/v1/auth/sessions/${session.id}/reject`);
        await refresh();
      },
    });
  };

  return (
    <section className="settings-grid">
      {settingsError ? <p className="notice error">{settingsError}</p> : null}
      {settingsMessage ? (
        <p className="notice success">{settingsMessage}</p>
      ) : null}
      <div className="surface">
        <h2>Theme</h2>
        <div className="segmented">
          <button
            className={theme === "system" ? "active" : ""}
            onClick={() => setTheme("system")}
          >
            <MonitorSmartphone size={18} />
            <span>System</span>
          </button>
          <button
            className={theme === "light" ? "active" : ""}
            onClick={() => setTheme("light")}
          >
            <Sun size={18} />
            <span>Light</span>
          </button>
          <button
            className={theme === "dark" ? "active" : ""}
            onClick={() => setTheme("dark")}
          >
            <Moon size={18} />
            <span>Dark</span>
          </button>
        </div>
      </div>
      <StatusBand
        title="New device approval"
        value={user.requireNewDeviceApproval ? "Required" : "Off"}
      />
      <StatusBand
        title="Latest backup"
        value={
          dashboard?.backup.latest
            ? dashboard.backup.latest.status
            : "No backup recorded"
        }
      />
      <div className="surface">
        <h2>Password</h2>
        <form
          className="auth-form"
          onSubmit={(event) => void changePassword(event)}
        >
          <label>
            Current password
            <input
              type="password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              autoComplete="current-password"
            />
          </label>
          <label>
            New password
            <input
              type="password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              autoComplete="new-password"
            />
          </label>
          <button className="primary-button" type="submit">
            <Check size={18} />
            <span>Change password</span>
          </button>
        </form>
      </div>
      <div className="surface">
        <div className="toolbar">
          <h2>Sessions</h2>
          <button
            className="icon-button"
            onClick={() => void refresh()}
            title="Refresh"
          >
            <RefreshCw size={18} />
          </button>
        </div>
        <div className="item-list">
          {sessions.map((session) => (
            <div className="file-row" key={session.id}>
              <div className="file-main">
                <MonitorSmartphone size={22} />
                <span>{session.deviceName ?? "Device"}</span>
                <small>{session.approvalStatus}</small>
              </div>
              <div className="row-actions">
                {session.approvalStatus === "pending" && !session.revokedAt ? (
                  <>
                    <button
                      className="icon-button"
                      onClick={() => void approve(session)}
                      title="Approve device"
                    >
                      <Check size={18} />
                    </button>
                    <button
                      className="icon-button danger"
                      onClick={() => void reject(session)}
                      title="Reject device"
                    >
                      <X size={18} />
                    </button>
                  </>
                ) : (
                  <button
                    className="icon-button danger"
                    onClick={() => void revoke(session)}
                    disabled={Boolean(session.revokedAt)}
                    title="Log out device"
                  >
                    <LogOut size={18} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
        <button className="primary-button" onClick={() => void onLogout()}>
          <LogOut size={18} />
          <span>Log out</span>
        </button>
      </div>
      {confirmAction ? (
        <ConfirmDialog
          action={confirmAction}
          onClose={() => setConfirmAction(null)}
        />
      ) : null}
    </section>
  );
}

function Metric({
  icon,
  label,
  value,
}: {
  icon: ReactElement;
  label: string;
  value: string;
}): ReactElement {
  return (
    <div className="metric">
      {icon}
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function StatusBand({
  title,
  value,
}: {
  title: string;
  value: string;
}): ReactElement {
  return (
    <div className="surface status-band">
      <span>{title}</span>
      <strong>{value}</strong>
    </div>
  );
}

function ThemeSwitch({
  theme,
  setTheme,
}: {
  theme: Theme;
  setTheme: (theme: Theme) => void;
}): ReactElement {
  const nextTheme: Record<Theme, Theme> = {
    system: "light",
    light: "dark",
    dark: "system",
  };
  return (
    <button
      className="icon-button"
      onClick={() => setTheme(nextTheme[theme])}
      title="Theme"
    >
      {theme === "dark" ? (
        <Moon size={20} />
      ) : theme === "light" ? (
        <Sun size={20} />
      ) : (
        <MonitorSmartphone size={20} />
      )}
    </button>
  );
}

function ConfirmDialog({
  action,
  onClose,
}: {
  action: ConfirmAction;
  onClose: () => void;
}): ReactElement {
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);

  const confirm = async (): Promise<void> => {
    setBusy(true);
    setDialogError(null);
    try {
      await action.onConfirm();
      onClose();
    } catch (err) {
      setDialogError(readError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={action.title}
    >
      <div className="confirm-modal">
        <h2>{action.title}</h2>
        <p>{action.message}</p>
        {dialogError ? <p className="form-error">{dialogError}</p> : null}
        <div className="dialog-actions">
          <button className="secondary-button" onClick={onClose} type="button">
            <X size={18} />
            <span>Cancel</span>
          </button>
          <button
            className={
              action.tone === "danger"
                ? "primary-button danger"
                : "primary-button"
            }
            onClick={() => void confirm()}
            disabled={busy}
            type="button"
          >
            <Trash2 size={18} />
            <span>{busy ? "Working" : action.confirmLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

function LoadingScreen({ message }: { message: string }): ReactElement {
  return (
    <main className="auth-screen">
      <div className="loading-mark">
        <HardDrive size={28} />
        <span>{message}</span>
      </div>
    </main>
  );
}

const TEXT_PREVIEW_EXTENSIONS = new Set([
  ".css",
  ".csv",
  ".env",
  ".html",
  ".ini",
  ".js",
  ".json",
  ".jsx",
  ".log",
  ".md",
  ".sql",
  ".ts",
  ".tsx",
  ".txt",
  ".xml",
  ".yaml",
  ".yml",
]);

function previewKind(file: FileItem): PreviewKind {
  if (file.mimeType.startsWith("image/")) return "image";
  if (file.mimeType.startsWith("video/")) return "video";
  if (file.mimeType.startsWith("audio/")) return "audio";
  if (file.mimeType === "application/pdf") return "pdf";
  if (isTextPreview(file)) return "text";
  return "other";
}

function isTextPreview(file: FileItem): boolean {
  return (
    file.mimeType.startsWith("text/") ||
    file.mimeType === "application/json" ||
    (file.extension !== null && TEXT_PREVIEW_EXTENSIONS.has(file.extension))
  );
}

function fileIcon(file: FileItem): ReactElement {
  if (file.mimeType.startsWith("image/")) return <Image size={22} />;
  if (isTextPreview(file)) return <FileText size={22} />;
  return <File size={22} />;
}

function remoteAccessLabel(remote: RemoteAccessStatus | null): string {
  if (!remote) return "Checking";
  if (!remote.tailscaleInstalled) return "Install Tailscale";
  if (remote.tailnetConnected === false) return "Sign in to Tailscale";
  if (remote.serveEnabled) return remote.privateHttpsUrl ?? "Enabled";
  return "Run enable script";
}

function upsertProgress(
  items: UploadProgress[],
  progress: UploadProgress,
): UploadProgress[] {
  const existing = items.findIndex(
    (item) => item.filename === progress.filename,
  );
  if (existing === -1) {
    return [...items, progress];
  }

  return items.map((item, index) => (index === existing ? progress : item));
}

function formatBytes(value: string): string {
  const bytes = Number(value);
  if (!Number.isFinite(bytes)) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024)
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(1)} GB`;
}

function formatDateTime(value: string): string {
  return new Date(value).toLocaleString();
}

function readError(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong.";
}
