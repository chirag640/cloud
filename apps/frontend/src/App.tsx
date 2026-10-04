import { useCallback, useEffect, useState } from "react";
import type { ReactElement } from "react";
import {
  ArrowUp,
  Folder,
  HardDrive,
  Image,
  LayoutDashboard,
  LogOut,
  Recycle,
  Search,
  Settings,
  Smartphone,
  X,
  Zap,
} from "lucide-react";
import { api, type FileItem, type Session, type User } from "./api";
import type { Theme } from "./appTypes";
import {
  LoadingScreen,
  LoginScreen,
  SetupScreen,
} from "./components/AuthScreens";
import { CommandPalette } from "./components/CommandPalette";
import { Dashboard } from "./components/Dashboard";
import { FilesView } from "./components/FilesView";
import { MobileSyncView } from "./components/MobileSyncView";
import { PreviewDialog } from "./components/PreviewDialog";
import { RecycleView } from "./components/RecycleView";
import { SettingsView } from "./components/SettingsView";
import { StorageInsightsView } from "./components/StorageInsightsView";
import { ThemeSwitch } from "./components/ThemeSwitch";
import { readError } from "./fileUtils";

export type Tab =
  | "files"
  | "gallery"
  | "mobile"
  | "insights"
  | "dashboard"
  | "recycle"
  | "settings";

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
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [standalonePreview, setStandalonePreview] = useState<FileItem | null>(null);
  const [showScrollTop, setShowScrollTop] = useState(false);

  useEffect(() => {
    const handleScroll = (): void => {
      setShowScrollTop(window.scrollY > 260);
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const scrollToTop = (): void => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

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

  // Global keyboard shortcut for Command Palette (Ctrl+K / Cmd+K)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent): void => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const handleLogout = async (): Promise<void> => {
    await api.post("/api/v1/auth/logout");
    await refreshAuth();
  };

  if (!auth) {
    if (error) {
      return (
        <main className="auth-screen">
          <section className="auth-panel">
            <div className="brand auth-brand">
              <HardDrive size={32} />
              <h1>HomeVault</h1>
            </div>
            <div className="notice error" style={{ marginBottom: "1rem" }}>
              <span>{error}</span>
            </div>
            <button
              className="primary-button"
              onClick={() => {
                setError(null);
                void refreshAuth();
              }}
            >
              <span>Retry Connection</span>
            </button>
          </section>
        </main>
      );
    }

    return <LoadingScreen message="HomeVault" />;
  }

  if (auth.needsSetup) {
    return <SetupScreen onDone={refreshAuth} />;
  }

  if (!auth.user || !auth.session) {
    return <LoginScreen onDone={refreshAuth} />;
  }

  // Desktop sidebar navigation groups (macOS style)
  const navSections = [
    {
      title: "Library",
      items: [
        { tab: "files" as Tab, label: "Files", icon: <Folder size={18} /> },
        { tab: "gallery" as Tab, label: "Gallery", icon: <Image size={18} /> },
        { tab: "dashboard" as Tab, label: "Dashboard", icon: <LayoutDashboard size={18} /> },
      ],
    },
    {
      title: "Sync & Storage",
      items: [
        {
          tab: "mobile" as Tab,
          label: "iPhone Backup",
          icon: <Smartphone size={18} />,
          badge: "iOS",
        },
        {
          tab: "insights" as Tab,
          label: "Storage & Duplicates",
          icon: <Zap size={18} />,
        },
        { tab: "recycle" as Tab, label: "Recycle Bin", icon: <Recycle size={18} /> },
      ],
    },
    {
      title: "System",
      items: [
        { tab: "settings" as Tab, label: "Settings", icon: <Settings size={18} /> },
      ],
    },
  ];

  // Mobile bottom tab bar items (Apple HIG 5-tab paradigm)
  const mobileTabs: Array<{ tab: Tab; label: string; icon: ReactElement }> = [
    { tab: "dashboard", label: "Dashboard", icon: <LayoutDashboard size={22} /> },
    { tab: "files", label: "Files", icon: <Folder size={22} /> },
    { tab: "gallery", label: "Gallery", icon: <Image size={22} /> },
    { tab: "mobile", label: "Sync", icon: <Smartphone size={22} /> },
    { tab: "settings", label: "Settings", icon: <Settings size={22} /> },
  ];

  const currentTabLabel =
    navSections.flatMap((s) => s.items).find((i) => i.tab === activeTab)?.label ?? "HomeVault";

  return (
    <div className="app-shell">
      {/* Desktop macOS-style Sidebar */}
      <aside className="sidebar" aria-label="Desktop Primary Navigation">
        <div className="brand">
          <div className="brand-icon-wrapper">
            <HardDrive size={20} />
          </div>
          <div className="brand-text">
            <span className="brand-title">HomeVault</span>
            <span className="brand-status">
              <span className="status-dot online" /> Local Vault
            </span>
          </div>
        </div>

        <nav className="nav-list" aria-label="Primary">
          {navSections.map((section) => (
            <div key={section.title} className="nav-group">
              <div className="nav-group-header">{section.title}</div>
              {section.items.map((item) => (
                <button
                  key={item.tab}
                  className={`nav-button ${activeTab === item.tab ? "active" : ""}`}
                  onClick={() => setActiveTab(item.tab)}
                  title={item.label}
                  aria-label={item.label}
                  type="button"
                >
                  <span className="nav-icon">{item.icon}</span>
                  <span className="nav-label">{item.label}</span>
                  {"badge" in item && item.badge ? (
                    <span className="nav-pill-badge">{item.badge}</span>
                  ) : null}
                </button>
              ))}
            </div>
          ))}
        </nav>

        {/* Sidebar Footer User Card */}
        <div className="sidebar-footer">
          <div className="user-profile-pill">
            <div className="user-avatar">
              {auth.user.username.slice(0, 2).toUpperCase()}
            </div>
            <div className="user-meta">
              <span className="user-name">{auth.user.username}</span>
              <span className="user-role">{auth.user.role}</span>
            </div>
            <button
              className="user-logout-btn"
              onClick={() => void handleLogout()}
              title="Log out"
              aria-label="Log out"
              type="button"
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Workspace */}
      <main className="workspace">
        {/* Apple Translucent Liquid Glass Top Bar */}
        <header className="topbar">
          <div className="topbar-left">
            <div className="mobile-brand-mark">
              <HardDrive size={18} />
              <span>HomeVault</span>
            </div>
            <h1 className="view-title">{currentTabLabel}</h1>
          </div>

          <div className="topbar-actions">
            {/* Quick spotlight search button */}
            <button
              className="command-trigger-btn"
              onClick={() => setCommandPaletteOpen(true)}
              title="Search and Commands (Ctrl+K / Cmd+K)"
              aria-label="Open command palette"
              type="button"
            >
              <Search size={15} />
              <span className="command-label">Search or Jump to…</span>
              <kbd className="command-kbd">⌘K</kbd>
            </button>

            <ThemeSwitch theme={theme} setTheme={setTheme} />

            {/* Mobile-only logout button in topbar */}
            <button
              className="mobile-logout-btn"
              onClick={() => void handleLogout()}
              title="Log out"
              aria-label="Log out"
              type="button"
            >
              <LogOut size={18} />
            </button>
          </div>
        </header>

        {/* Global Error Banner */}
        {error ? (
          <div className="notice error">
            <span>{error}</span>
            <button
              onClick={() => setError(null)}
              title="Dismiss error"
              aria-label="Dismiss error"
              type="button"
            >
              <X size={18} />
            </button>
          </div>
        ) : null}

        {/* Mobile secondary segmented bar for quick access to Dashboard / Recycle when on Files */}
        {activeTab === "files" || activeTab === "dashboard" || activeTab === "recycle" ? (
          <div className="mobile-segmented-bar" role="tablist">
            <button
              className={`segmented-tab ${activeTab === "files" ? "active" : ""}`}
              onClick={() => setActiveTab("files")}
              type="button"
            >
              Files
            </button>
            <button
              className={`segmented-tab ${activeTab === "dashboard" ? "active" : ""}`}
              onClick={() => setActiveTab("dashboard")}
              type="button"
            >
              Dashboard
            </button>
            <button
              className={`segmented-tab ${activeTab === "recycle" ? "active" : ""}`}
              onClick={() => setActiveTab("recycle")}
              type="button"
            >
              Recycle Bin
            </button>
          </div>
        ) : null}

        {/* Active View Container */}
        <div className="view-container">
          {activeTab === "dashboard" ? (
            <Dashboard
              onNavigate={(tab) => setActiveTab(tab)}
              onPreviewFile={(file) => setStandalonePreview(file)}
            />
          ) : null}
          {activeTab === "files" ? <FilesView galleryOnly={false} /> : null}
          {activeTab === "gallery" ? <FilesView galleryOnly={true} /> : null}
          {activeTab === "mobile" ? (
            <MobileSyncView onPreviewFile={(file) => setStandalonePreview(file)} />
          ) : null}
          {activeTab === "insights" ? (
            <StorageInsightsView onPreviewFile={(file) => setStandalonePreview(file)} />
          ) : null}
          {activeTab === "recycle" ? <RecycleView /> : null}
          {activeTab === "settings" ? (
            <SettingsView
              onLogout={handleLogout}
              theme={theme}
              setTheme={setTheme}
              user={auth.user}
            />
          ) : null}
        </div>
      </main>

      {/* Apple Floating Liquid Glass Bottom Tab Bar (iOS Mobile) */}
      <nav className="bottom-nav" aria-label="Mobile primary">
        <div className="bottom-nav-inner">
          {mobileTabs.map((item) => (
            <button
              key={item.tab}
              className={`bottom-button ${activeTab === item.tab ? "active" : ""}`}
              onClick={() => setActiveTab(item.tab)}
              title={item.label}
              aria-label={item.label}
              type="button"
            >
              <div className="bottom-icon-wrap">
                {item.icon}
                {item.tab === "mobile" ? <span className="bottom-sync-dot" /> : null}
              </div>
              <span className="bottom-label">{item.label}</span>
            </button>
          ))}
        </div>
      </nav>

      {/* Standalone Preview Dialog for Insights / Command Palette */}
      {standalonePreview ? (
        <PreviewDialog
          file={standalonePreview}
          onClose={() => setStandalonePreview(null)}
        />
      ) : null}

      {/* Command Palette Spotlight Modal */}
      <CommandPalette
        isOpen={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        onNavigateTab={(tab) => {
          setActiveTab(tab);
          setCommandPaletteOpen(false);
        }}
        theme={theme}
        setTheme={setTheme}
        onSelectFile={(file) => setStandalonePreview(file)}
      />
      {/* Floating Scroll to Top Button */}
      {showScrollTop ? (
        <button
          className="scroll-top-btn"
          onClick={scrollToTop}
          title="Back to Top"
          aria-label="Scroll to top"
          type="button"
        >
          <ArrowUp size={20} />
        </button>
      ) : null}
    </div>
  );
}
