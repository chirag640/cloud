import { useCallback, useEffect, useState } from "react";
import type { FormEvent, ReactElement } from "react";
import {
  Check,
  Folder,
  HardDrive,
  Laptop,
  LogOut,
  MonitorSmartphone,
  Moon,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sun,
  Tablet,
  X,
} from "lucide-react";
import { isDesktopApp, openDesktopStorageFolder } from "../desktopBridge";
import {
  api,
  type BackupJob,
  type BackupRecord,
  type DashboardSummary,
  type NetworkInfo,
  type RemoteAccessStatus,
  type Session,
  type SystemHealth,
  type User,
} from "../api";
import type { Theme } from "../appTypes";
import { formatDateTime, readError } from "../fileUtils";
import { remoteAccessLabel } from "../systemUtils";
import { ConfirmDialog, type ConfirmAction } from "./ConfirmDialog";
import { EmptyState } from "./ui/EmptyState";

function parseDevice(userAgent: string | null): { name: string; type: "desktop" | "mobile" | "tablet" } {
  if (!userAgent) return { name: "Web Browser", type: "desktop" };
  if (/iPhone/i.test(userAgent)) return { name: "iPhone • Safari", type: "mobile" };
  if (/iPad/i.test(userAgent)) return { name: "iPad • Safari", type: "tablet" };
  if (/Android/i.test(userAgent)) return { name: "Android • Chrome", type: "mobile" };
  if (/Macintosh|Mac OS/i.test(userAgent)) return { name: "Apple Mac • Safari", type: "desktop" };
  if (/Windows NT/i.test(userAgent)) {
    const browser = /Edg/i.test(userAgent) ? "Edge" : /Chrome/i.test(userAgent) ? "Chrome" : /Firefox/i.test(userAgent) ? "Firefox" : "Browser";
    return { name: `Windows PC • ${browser}`, type: "desktop" };
  }
  if (/Linux/i.test(userAgent)) return { name: "Linux PC", type: "desktop" };
  return { name: "Web Browser", type: "desktop" };
}

export function SettingsView({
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
  const [backups, setBackups] = useState<BackupRecord[]>([]);
  const [backupJobs, setBackupJobs] = useState<BackupJob[]>([]);
  const [health, setHealth] = useState<SystemHealth | null>(null);
  const [network, setNetwork] = useState<NetworkInfo | null>(null);
  const [remote, setRemote] = useState<RemoteAccessStatus | null>(null);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [settingsMessage, setSettingsMessage] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);

  const refresh = useCallback(async () => {
    const [sessionData, dashboardData, backupData, backupJobData, healthData, networkData, remoteData] =
      await Promise.all([
        api.get<{ sessions: Session[] }>("/api/v1/auth/sessions"),
        api.get<DashboardSummary>("/api/v1/dashboard"),
        api.get<{ backups: BackupRecord[] }>("/api/v1/backups?limit=5"),
        api.get<{ jobs: BackupJob[] }>("/api/v1/backups/jobs"),
        api.get<SystemHealth>("/api/v1/system/health").catch(() => null),
        api.get<NetworkInfo>("/api/v1/system/network-info").catch(() => null),
        api.get<RemoteAccessStatus>("/api/v1/system/remote-access").catch(() => null),
      ]);
    setSessions(sessionData.sessions);
    setDashboard(dashboardData);
    setBackups(backupData.backups);
    setBackupJobs(backupJobData.jobs);
    setHealth(healthData);
    setNetwork(networkData);
    setRemote(remoteData);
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
      setSettingsMessage("Password successfully updated. Other sessions logged out.");
      await refresh();
    } catch (err) {
      setSettingsError(readError(err));
    }
  };

  const revoke = (session: Session): void => {
    const device = parseDevice(session.deviceName);
    setConfirmAction({
      title: "Log out device",
      message: `Are you sure you want to revoke access for ${device.name}?`,
      confirmLabel: "Log out",
      tone: "danger",
      onConfirm: async () => {
        await api.delete(`/api/v1/auth/sessions/${session.id}`);
        await refresh();
      },
    });
  };

  const revokeOthers = async (): Promise<void> => {
    setSettingsError(null);
    setSettingsMessage(null);
    try {
      await api.post("/api/v1/auth/sessions/revoke-others");
      await refresh();
      setSettingsMessage("Revoked all other active sessions.");
    } catch (err: unknown) {
      setSettingsError(readError(err));
    }
  };

  const approve = async (session: Session): Promise<void> => {
    await api.post(`/api/v1/auth/sessions/${session.id}/approve`);
    await refresh();
  };

  const reject = (session: Session): void => {
    const device = parseDevice(session.deviceName);
    setConfirmAction({
      title: "Reject device",
      message: `Deny sign-in request from ${device.name}?`,
      confirmLabel: "Reject",
      tone: "danger",
      onConfirm: async () => {
        await api.post(`/api/v1/auth/sessions/${session.id}/reject`);
        await refresh();
      },
    });
  };

  const verifyBackup = async (backup: BackupRecord): Promise<void> => {
    setSettingsError(null);
    setSettingsMessage(null);
    try {
      await api.post<{ job: BackupJob }>(`/api/v1/backups/${backup.id}/verify`);
      setSettingsMessage("Backup verification job dispatched.");
      await refresh();
    } catch (err) {
      setSettingsError(readError(err));
    }
  };

  const backupJobRunning = backupJobs.some((job) => job.status === "running");

  // Filter ONLY active sessions (not revoked, not rejected)
  const activeSessions = sessions.filter(
    (s) => !s.revokedAt && s.approvalStatus !== "rejected",
  );

  return (
    <div className="settings-container">
      {settingsError ? <div className="notice error">{settingsError}</div> : null}
      {settingsMessage ? (
        <div className="notice success">{settingsMessage}</div>
      ) : null}

      <div className="settings-stacked-sections">
        {/* Section 1: Appearance */}
        <section className="surface settings-card">
          <div className="settings-card-header">
            <h3>Appearance &amp; Theme</h3>
            <p>Customize interface theme across devices.</p>
          </div>
          <div className="segmented theme-segmented" role="group">
            <button
              className={theme === "system" ? "active" : ""}
              onClick={() => setTheme("system")}
              type="button"
            >
              <MonitorSmartphone size={16} />
              <span>System (Auto)</span>
            </button>
            <button
              className={theme === "light" ? "active" : ""}
              onClick={() => setTheme("light")}
              type="button"
            >
              <Sun size={16} />
              <span>Light</span>
            </button>
            <button
              className={theme === "dark" ? "active" : ""}
              onClick={() => setTheme("dark")}
              type="button"
            >
              <Moon size={16} />
              <span>OLED Dark</span>
            </button>
          </div>
        </section>

        {/* Desktop Companion Card (shown exclusively in Electron) */}
        {isDesktopApp ? (
          <section className="surface settings-card">
            <div className="settings-card-header-with-actions">
              <div>
                <h3>HomeVault Desktop App</h3>
                <p>Native companion running on Windows with system tray integration.</p>
              </div>
              <button
                className="secondary-button"
                onClick={() => void openDesktopStorageFolder()}
                type="button"
              >
                <Folder size={16} />
                <span>Open Storage Folder</span>
              </button>
            </div>
          </section>
        ) : null}

        {/* Section 2: Security & Password */}
        <section className="surface settings-card">
          <div className="settings-card-header">
            <h3>Password</h3>
            <p>Signed in as <strong>{user.username}</strong> ({user.role})</p>
          </div>

          <form
            className="settings-form"
            onSubmit={(event) => void changePassword(event)}
          >
            <div className="form-fields-grid">
              <label>
                Current password
                <input
                  type="password"
                  value={currentPassword}
                  onChange={(event) => setCurrentPassword(event.target.value)}
                  autoComplete="current-password"
                  placeholder="Enter current password"
                  required
                />
              </label>
              <label>
                New password
                <input
                  type="password"
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  autoComplete="new-password"
                  placeholder="At least 8 characters"
                  required
                />
              </label>
            </div>
            <div className="form-submit-row">
              <button className="primary-button" type="submit">
                <Check size={18} />
                <span>Change password</span>
              </button>
            </div>
          </form>
        </section>

        {/* Section 3: Active Devices & Sessions */}
        <section className="surface settings-card">
          <div className="settings-card-header-with-actions">
            <div>
              <h3>Active Devices &amp; Sessions</h3>
              <p>
                Devices authenticated to your vault • New device approval: <strong>{user.requireNewDeviceApproval ? "Required" : "Off"}</strong>
              </p>
            </div>
            <div className="settings-header-actions">
              <button
                className="secondary-button"
                onClick={() => void revokeOthers()}
                title="Revoke other active sessions"
                type="button"
              >
                <span>Revoke Other Devices</span>
              </button>
              <button
                className="icon-button"
                onClick={() => void refresh()}
                title="Refresh sessions"
                type="button"
              >
                <RefreshCw size={16} />
              </button>
            </div>
          </div>

          <div className="item-list sessions-list">
            {activeSessions.length > 0 ? (
              activeSessions.map((session) => {
                const device = parseDevice(session.deviceName);
                return (
                  <div className="file-row session-row" key={session.id}>
                    <div className="session-icon">
                      {device.type === "mobile" ? (
                        <Smartphone size={22} color="var(--accent)" />
                      ) : device.type === "tablet" ? (
                        <Tablet size={22} color="var(--accent)" />
                      ) : (
                        <Laptop size={22} color="var(--accent)" />
                      )}
                    </div>
                    <div className="session-info">
                      <span className="session-device-name">{device.name}</span>
                      <small className="session-meta">
                        Signed in {formatDateTime(session.createdAt)} • Last seen {formatDateTime(session.lastSeenAt)}
                      </small>
                    </div>

                    <div className="session-actions">
                      {session.approvalStatus === "pending" ? (
                        <div className="approval-buttons">
                          <button
                            className="primary-button"
                            onClick={() => void approve(session)}
                            title="Approve device"
                            type="button"
                          >
                            <Check size={16} />
                            <span>Approve</span>
                          </button>
                          <button
                            className="icon-button danger"
                            onClick={() => void reject(session)}
                            title="Reject device"
                            type="button"
                          >
                            <X size={16} />
                          </button>
                        </div>
                      ) : (
                        <button
                          className="icon-button danger"
                          onClick={() => revoke(session)}
                          title="Log out device"
                          aria-label="Log out device"
                          type="button"
                        >
                          <LogOut size={16} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            ) : (
              <EmptyState
                icon={<Smartphone size={24} />}
                title="No other active devices"
                description="Only your current web session is actively signed into HomeVault."
              />
            )}
          </div>
        </section>

        {/* Section 4: Backup History & Verification */}
        <section className="surface settings-card">
          <div className="settings-card-header-with-actions">
            <div>
              <h3>Disaster Recovery &amp; Backups</h3>
              <p>Latest backup: <strong>{dashboard?.backup.latest?.status ?? "No backup recorded"}</strong></p>
            </div>
            <button
              className="icon-button"
              onClick={() => void refresh()}
              title="Refresh backups"
              type="button"
            >
              <RefreshCw size={16} />
            </button>
          </div>

          <div className="item-list backups-list">
            {backups.length > 0 ? (
              backups.map((backup) => (
                <div className="file-row backup-row" key={backup.id}>
                  <div className="file-main">
                    <HardDrive size={22} />
                    <div>
                      <span className="backup-status-text">{backup.status}</span>
                      <small className="backup-meta-text">
                        {backup.backupPath} • {backup.verifiedAt ? `Verified ${formatDateTime(backup.verifiedAt)}` : `Started ${formatDateTime(backup.startedAt)}`}
                      </small>
                    </div>
                  </div>
                  <div className="row-actions">
                    <button
                      className="icon-button"
                      onClick={() => void verifyBackup(backup)}
                      disabled={backupJobRunning}
                      title="Verify backup integrity"
                      type="button"
                    >
                      <ShieldCheck size={18} />
                    </button>
                  </div>
                </div>
              ))
            ) : (
              <EmptyState
                icon={<HardDrive size={24} />}
                title="No backups recorded yet"
                description="Configure scheduled Windows robocopy or snapshot backups to safeguard your files."
              />
            )}
          </div>
        </section>

        {/* Section 5: System Health & Advanced Diagnostics (Relocated from Dashboard) */}
        <section className="surface settings-card">
          <div className="settings-card-header-with-actions">
            <div>
              <h3>System Health &amp; Advanced Diagnostics</h3>
              <p>Local runtime health, database invariants, and network interfaces.</p>
            </div>
            <button
              className="icon-button"
              onClick={() => void refresh()}
              title="Refresh diagnostics"
              type="button"
            >
              <RefreshCw size={16} />
            </button>
          </div>

          <div className="settings-diagnostics-grid" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "12px", marginTop: "12px" }}>
            <div className="diagnostic-badge" style={{ padding: "12px 14px", borderRadius: "var(--radius-sm)", background: "var(--surface-secondary)", border: "1px solid var(--border)" }}>
              <small style={{ color: "var(--text-secondary)", display: "block", marginBottom: "4px" }}>Storage Subsystem</small>
              <span style={{ fontWeight: 600, color: health?.storage.ok ? "var(--system-green)" : "var(--danger)" }}>
                {health?.storage.ok ? "Ready & Bound" : "Unavailable"}
              </span>
            </div>
            <div className="diagnostic-badge" style={{ padding: "12px 14px", borderRadius: "var(--radius-sm)", background: "var(--surface-secondary)", border: "1px solid var(--border)" }}>
              <small style={{ color: "var(--text-secondary)", display: "block", marginBottom: "4px" }}>Database Engine</small>
              <span style={{ fontWeight: 600, color: health?.database.ok ? "var(--system-green)" : "var(--danger)" }}>
                {health?.database.ok ? "SQLite Ready (WAL)" : "Unavailable"}
              </span>
            </div>
            {(() => {
              const primaryAddress = network?.addresses[0]?.address;
              return (
                <div className="diagnostic-badge" style={{ padding: "12px 14px", borderRadius: "var(--radius-sm)", background: "var(--surface-secondary)", border: "1px solid var(--border)" }}>
                  <small style={{ color: "var(--text-secondary)", display: "block", marginBottom: "4px" }}>Local Network Address</small>
                  <span style={{ fontWeight: 600, color: "var(--text)" }}>
                    {primaryAddress ? `${primaryAddress}:5050` : "127.0.0.1:5050"}
                  </span>
                </div>
              );
            })()}
            <div className="diagnostic-badge" style={{ padding: "12px 14px", borderRadius: "var(--radius-sm)", background: "var(--surface-secondary)", border: "1px solid var(--border)" }}>
              <small style={{ color: "var(--text-secondary)", display: "block", marginBottom: "4px" }}>Remote Access</small>
              <span style={{ fontWeight: 600, color: remote?.tunnelRunning ? "var(--system-green)" : "var(--text-secondary)" }}>
                {remoteAccessLabel(remote)}
              </span>
            </div>
            <div className="diagnostic-badge" style={{ padding: "12px 14px", borderRadius: "var(--radius-sm)", background: "var(--surface-secondary)", border: "1px solid var(--border)" }}>
              <small style={{ color: "var(--text-secondary)", display: "block", marginBottom: "4px" }}>Sleep / Wake Monitoring</small>
              <span style={{ fontWeight: 500, fontSize: "13px", color: "var(--text-secondary)" }}>
                {health?.runtime.lastClockGapAt
                  ? `Resume seen ${formatDateTime(health.runtime.lastClockGapAt)}`
                  : "No clock gap detected"}
              </span>
            </div>
          </div>
        </section>

        {/* Log Out of Account */}
        <div className="settings-footer-actions">
          <button
            className="secondary-button logout-full-btn"
            onClick={() => void onLogout()}
            type="button"
          >
            <LogOut size={18} />
            <span>Sign Out of HomeVault</span>
          </button>
        </div>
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
