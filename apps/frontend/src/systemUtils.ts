import type { RemoteAccessStatus } from "./api";

export function remoteAccessLabel(
  remote: Pick<
    RemoteAccessStatus,
    | "tailscaleInstalled"
    | "tailnetConnected"
    | "serveEnabled"
    | "privateHttpsUrl"
  > | null,
): string {
  if (!remote) return "Checking";
  if (!remote.tailscaleInstalled) return "Install Tailscale";
  if (remote.tailnetConnected === false) return "Sign in to Tailscale";
  if (remote.serveEnabled) return remote.privateHttpsUrl ?? "Enabled";
  return "Run enable script";
}
