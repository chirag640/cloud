import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export interface RemoteAccessStatus {
  checkedAt: string;
  tailscaleInstalled: boolean;
  tailnetConnected: boolean | null;
  serveEnabled: boolean | null;
  privateHttpsUrl: string | null;
  funnelEnabled: false;
  notes: string[];
}

export async function getRemoteAccessStatus(): Promise<RemoteAccessStatus> {
  const checkedAt = new Date().toISOString();
  const version = await runTailscale(["version"]);

  if (!version.ok) {
    return {
      checkedAt,
      tailscaleInstalled: false,
      tailnetConnected: null,
      serveEnabled: null,
      privateHttpsUrl: null,
      funnelEnabled: false,
      notes: ["Tailscale CLI was not found or did not respond."],
    };
  }

  const status = await runTailscale(["status", "--json"]);
  const serveStatus = await runTailscale(["serve", "status", "--json"]);
  const notes: string[] = [];
  let tailnetConnected: boolean | null = null;
  let serveEnabled: boolean | null = null;
  let privateHttpsUrl: string | null = null;

  if (status.ok) {
    tailnetConnected =
      status.stdout.includes('"BackendState":"Running"') ||
      status.stdout.includes('"BackendState": "Running"');
  } else {
    notes.push("Could not read Tailscale connection status.");
  }

  if (serveStatus.ok) {
    serveEnabled = serveStatus.stdout.includes("5050");
    privateHttpsUrl = extractFirstHttpsUrl(serveStatus.stdout);
  } else {
    serveEnabled = false;
    notes.push(
      "Tailscale Serve is not configured for HomeVault or status could not be read.",
    );
  }

  return {
    checkedAt,
    tailscaleInstalled: true,
    tailnetConnected,
    serveEnabled,
    privateHttpsUrl,
    funnelEnabled: false,
    notes,
  };
}

async function runTailscale(
  args: string[],
): Promise<{ ok: true; stdout: string } | { ok: false; error: string }> {
  try {
    const result = await execFileAsync("tailscale", args, {
      timeout: 2500,
      windowsHide: true,
    });

    return { ok: true, stdout: result.stdout };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : "Unknown Tailscale command error.",
    };
  }
}

function extractFirstHttpsUrl(value: string): string | null {
  const match = /https:\/\/[^\s"'<>]+/u.exec(value);
  return match?.[0] ?? null;
}
