export interface CloudflaredRemoteAccess {
  cloudflaredInstalled?: boolean;
  tunnelRunning?: boolean;
  publicHttpsUrl?: string | null;
}

export function remoteAccessLabel(
  remote: CloudflaredRemoteAccess | null,
): string {
  if (!remote) return "Checking";
  if (remote.cloudflaredInstalled === false) return "Install cloudflared";
  if (remote.tunnelRunning) return remote.publicHttpsUrl ?? "Tunnel Active";
  return "Run enable script";
}
