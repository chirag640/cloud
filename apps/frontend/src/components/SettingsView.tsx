import { useCallback, useEffect, useState } from "react";
import type { FormEvent, ReactElement } from "react";
import {
  Check,
  HardDrive,
  LogOut,
  MonitorSmartphone,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
  X,
} from "lucide-react";
import {
  api,
  type BackupJob,
  type BackupRecord,
  type DashboardSummary,
  type Session,
  type User,
} from "../api";
import type { Theme } from "../appTypes";
import { formatDateTime, readError } from "../fileUtils";
import { ConfirmDialog, type ConfirmAction } from "./ConfirmDialog";
import { StatusBand } from "./StatusBand";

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
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [settingsMessage, setSettingsMessage] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(
    null,
  );

  const refresh = useCallback(async () => {
    const [sessionData, dashboardData, backupData, backupJobData] =
      await Promise.all([
        api.get<{ sessions: Session[] }>("/api/v1/auth/sessions"),
        api.get<DashboardSummary>("/api/v1/dashboard"),
        api.get<{ backups: BackupRecord[] }>("/api/v1/backups?limit=5"),
        api.get<{ jobs: BackupJob[] }>("/api/v1/backups/jobs"),
      ]);
    setSessions(sessionData.sessions);
    setDashboard(dashboardData);
    setBackups(backupData.backups);
    setBackupJobs(backupJobData.jobs);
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

  const verifyBackup = async (backup: BackupRecord): Promise<void> => {
    setSettingsError(null);
    setSettingsMessage(null);
    try {
      await api.post<{ job: BackupJob }>(`/api/v1/backups/${backup.id}/verify`);
      setSettingsMessage("Backup verification started.");
      await refresh();
    } catch (err) {
      setSettingsError(readError(err));
    }
  };

  const backupJobRunning = backupJobs.some((job) => job.status === "running");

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
        <div className="toolbar">
          <h2>Backup history</h2>
          <button
            className="icon-button"
            onClick={() => void refresh()}
            title="Refresh backups"
          >
            <RefreshCw size={18} />
          </button>
        </div>
        <div className="item-list">
          {backups.length > 0 ? (
            backups.map((backup) => (
              <div className="file-row" key={backup.id}>
                <div className="file-main">
                  <HardDrive size={22} />
                  <span>{backup.status}</span>
                  <small>{backup.backupPath}</small>
                  <small>
                    {backup.verifiedAt
                      ? `Verified ${formatDateTime(backup.verifiedAt)}`
                      : `Started ${formatDateTime(backup.startedAt)}`}
                  </small>
                  {backup.errorCode ? <small>{backup.errorCode}</small> : null}
                </div>
                <div className="row-actions">
                  <button
                    className="icon-button"
                    onClick={() => void verifyBackup(backup)}
                    disabled={backupJobRunning}
                    title="Verify backup"
                  >
                    <ShieldCheck size={18} />
                  </button>
                </div>
              </div>
            ))
          ) : (
            <p className="empty-state">No backups recorded yet.</p>
          )}
        </div>
        {backupJobs.length > 0 ? (
          <div className="item-list">
            {backupJobs.slice(0, 3).map((job) => (
              <div className="file-row" key={job.id}>
                <div className="file-main">
                  <ShieldCheck size={22} />
                  <span>{job.status}</span>
                  <small>{job.backupPath}</small>
                  <small>
                    {job.completedAt
                      ? formatDateTime(job.completedAt)
                      : `Started ${formatDateTime(job.startedAt)}`}
                  </small>
                  {job.message ? <small>{job.message}</small> : null}
                </div>
              </div>
            ))}
          </div>
        ) : null}
      </div>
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
          <div className="row-actions">
            <button
              className="secondary-button"
              onClick={() => void revokeOthers()}
              title="Revoke all other active sessions"
            >
              Clear Other Sessions
            </button>
            <button
              className="icon-button"
              onClick={() => void refresh()}
              title="Refresh"
            >
              <RefreshCw size={18} />
            </button>
          </div>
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
