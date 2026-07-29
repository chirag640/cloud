import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export interface RemoteAccessStatus {
  checkedAt: string;
  cloudflaredInstalled: boolean;
  tunnelRunning: boolean;
  publicHttpsUrl: string | null;
  notes: string[];
}

export async function getRemoteAccessStatus(): Promise<RemoteAccessStatus> {
  const checkedAt = new Date().toISOString();
  const version = await runCloudflared(["--version"]);

  if (!version.ok) {
    return {
      checkedAt,
      cloudflaredInstalled: false,
      tunnelRunning: false,
      publicHttpsUrl: null,
      notes: ["Cloudflare Tunnel CLI (cloudflared) was not found."],
    };
  }

  const running = await isCloudflaredProcessRunning();
  let publicHttpsUrl: string | null = null;
  const notes: string[] = [];

  try {
    const logPath = "D:\\PersonalServer\\logs\\cloudflared.log";
    const logContent = await fs.readFile(logPath, "utf-8");
    const match = /https:\/\/[a-zA-Z0-9-]+\.trycloudflare\.com/u.exec(
      logContent,
    );
    if (match) {
      publicHttpsUrl = match[0];
    }
  } catch {
    // Log file may not exist yet
  }

  if (!running) {
    notes.push(
      "Cloudflare Tunnel is not running. Run .\\scripts\\enable-remote-access.ps1 to start.",
    );
  }

  return {
    checkedAt,
    cloudflaredInstalled: true,
    tunnelRunning: running,
    publicHttpsUrl,
    notes,
  };
}

async function runCloudflared(
  args: string[],
): Promise<{ ok: true; stdout: string } | { ok: false; error: string }> {
  try {
    const result = await execFileAsync("cloudflared", args, {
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
          : "Unknown Cloudflare Tunnel command error.",
    };
  }
}

async function isCloudflaredProcessRunning(): Promise<boolean> {
  try {
    const { stdout } = await execFileAsync("tasklist", [
      "/FI",
      "IMAGENAME eq cloudflared.exe",
      "/NH",
    ]);
    return stdout.includes("cloudflared.exe");
  } catch {
    return false;
  }
}
