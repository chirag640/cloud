import { useCallback, useEffect, useState } from "react";
import type { ReactElement } from "react";
import {
  Folder,
  HardDrive,
  Image,
  LayoutDashboard,
  LogOut,
  Recycle,
  Settings,
  X,
} from "lucide-react";
import { api, type Session, type User } from "./api";
import type { Theme } from "./appTypes";
import {
  LoadingScreen,
  LoginScreen,
  SetupScreen,
} from "./components/AuthScreens";
import { Dashboard } from "./components/Dashboard";
import { FilesView } from "./components/FilesView";
import { RecycleView } from "./components/RecycleView";
import { SettingsView } from "./components/SettingsView";
import { ThemeSwitch } from "./components/ThemeSwitch";
import { readError } from "./fileUtils";

type Tab = "dashboard" | "files" | "gallery" | "recycle" | "settings";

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
    if (error) {
      return (
        <main className="auth-screen">
          <section className="auth-panel">
            <div className="brand auth-brand">
              <HardDrive size={28} />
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
