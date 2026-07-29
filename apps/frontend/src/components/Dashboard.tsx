import { useCallback, useEffect, useState } from "react";
import type { ReactElement } from "react";
import { File, Folder, HardDrive, Image, Recycle, Upload } from "lucide-react";
import {
  api,
  type DashboardSummary,
  type NetworkInfo,
  type RemoteAccessStatus,
  type SystemHealth,
} from "../api";
import { formatBytes, formatDateTime } from "../fileUtils";
import { remoteAccessLabel } from "../systemUtils";
import { Metric } from "./Metric";
import { StatusBand } from "./StatusBand";

export function Dashboard(): ReactElement {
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
