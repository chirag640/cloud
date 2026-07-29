import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { nanoid } from "nanoid";
import { afterEach, describe, expect, it } from "vitest";

describe("backup verification script", () => {
  const tempRoots: string[] = [];

  afterEach(async () => {
    await Promise.all(
      tempRoots.map((root) => fs.rm(root, { recursive: true, force: true })),
    );
    tempRoots.length = 0;
  });

  it("rejects a backup whose manifest references a missing file", async () => {
    const projectRoot = path.resolve(process.cwd(), "../..");
    const backupRoot = path.join(
      process.cwd(),
      ".test-data",
      `backup-${nanoid()}`,
    );
    tempRoots.push(backupRoot);
    await fs.mkdir(backupRoot, { recursive: true });
    await fs.writeFile(
      path.join(backupRoot, "metadata.json"),
      JSON.stringify({
        format: "homevault-backup-v1",
        createdAt: new Date().toISOString(),
      }),
      "utf8",
    );
    await fs.writeFile(
      path.join(backupRoot, "manifest.json"),
      JSON.stringify({
        format: "homevault-manifest-v1",
        createdAt: new Date().toISOString(),
        files: [
          { path: "database/homevault.db", size: 1, sha256: "0".repeat(64) },
        ],
      }),
      "utf8",
    );
    const dataRoot = path.join(process.cwd(), ".test-data", `data-${nanoid()}`);
    tempRoots.push(dataRoot);

    const result = await runPowerShell(
      [
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        path.join(projectRoot, "scripts", "verify-backup.ps1"),
        "-BackupPath",
        backupRoot,
      ],
      dataRoot,
    );

    expect(result.exitCode).not.toBe(0);
    expect(`${result.stdout}\n${result.stderr}`).toContain(
      "Backup checksum verification failed",
    );
  });
});

interface ProcessResult {
  exitCode: number | null;
  stdout: string;
  stderr: string;
}

function runPowerShell(
  args: string[],
  dataRoot: string,
): Promise<ProcessResult> {
  return new Promise((resolve, reject) => {
    const child = spawn("powershell.exe", args, {
      cwd: path.resolve(process.cwd(), "../.."),
      env: {
        ...process.env,
        NODE_ENV: "test",
        DATA_ROOT: dataRoot,
        DATABASE_PATH: path.join(dataRoot, "database", "homevault.db"),
        SESSION_SECRET: "test-session-secret-with-enough-length",
        HOMEVAULT_SKIP_BACKUP_HISTORY: "1",
      },
      windowsHide: true,
    });
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];

    child.stdout.on("data", (chunk: Buffer) => {
      stdout.push(chunk);
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr.push(chunk);
    });
    child.on("error", reject);
    child.on("close", (exitCode) => {
      resolve({
        exitCode,
        stdout: Buffer.concat(stdout).toString("utf8"),
        stderr: Buffer.concat(stderr).toString("utf8"),
      });
    });
  });
}
