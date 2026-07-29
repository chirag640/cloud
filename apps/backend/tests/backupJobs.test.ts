import { EventEmitter } from "node:events";
import { describe, expect, it } from "vitest";
import {
  BackupJobAlreadyRunningError,
  createPowerShellBackupJobRunner,
  type BackupProcess,
} from "../src/backups/jobs.js";

describe("backup job runner", () => {
  it("starts verify-backup.ps1 with safe arguments and records success", () => {
    const process = new FakeBackupProcess();
    let capturedArgs: string[] = [];
    let capturedProjectRoot = "";
    const runner = createPowerShellBackupJobRunner({
      projectRoot: "C:\\HomeVault",
      spawnProcess: (args, projectRoot) => {
        capturedArgs = args;
        capturedProjectRoot = projectRoot;
        return process;
      },
    });

    const job = runner.startVerify({
      id: "backup-1",
      backupPath: "E:\\Backups\\HomeVault-Backup-20260714-120000",
    });
    process.stdout.emit("data", Buffer.from("SQLite integrity check passed."));
    process.emit("close", 0);

    expect(capturedProjectRoot).toBe("C:\\HomeVault");
    expect(capturedArgs).toEqual([
      "-NoProfile",
      "-ExecutionPolicy",
      "Bypass",
      "-File",
      "C:\\HomeVault\\scripts\\verify-backup.ps1",
      "-BackupPath",
      "E:\\Backups\\HomeVault-Backup-20260714-120000",
    ]);
    expect(runner.getJob(job.id)).toMatchObject({
      status: "succeeded",
      exitCode: 0,
      message: "Backup verification completed.",
    });
  });

  it("rejects concurrent jobs and preserves failure output", () => {
    const firstProcess = new FakeBackupProcess();
    const secondProcess = new FakeBackupProcess();
    const processes = [firstProcess, secondProcess];
    const runner = createPowerShellBackupJobRunner({
      projectRoot: "C:\\HomeVault",
      spawnProcess: () => processes.shift() ?? new FakeBackupProcess(),
    });

    const firstJob = runner.startVerify({
      id: "backup-1",
      backupPath: "E:\\Backups\\first",
    });
    expect(() =>
      runner.startVerify({
        id: "backup-2",
        backupPath: "E:\\Backups\\second",
      }),
    ).toThrow(BackupJobAlreadyRunningError);

    firstProcess.stderr.emit("data", Buffer.from("Backup checksum failed."));
    firstProcess.emit("close", 1);

    expect(runner.getJob(firstJob.id)).toMatchObject({
      status: "failed",
      exitCode: 1,
      message: "Backup checksum failed.",
      outputTail: "Backup checksum failed.",
    });

    const secondJob = runner.startVerify({
      id: "backup-2",
      backupPath: "E:\\Backups\\second",
    });
    secondProcess.emit("error", new Error("PowerShell failed to start."));

    expect(runner.getJob(secondJob.id)).toMatchObject({
      status: "failed",
      exitCode: null,
      message: "PowerShell failed to start.",
    });
  });
});

class FakeBackupProcess extends EventEmitter implements BackupProcess {
  public readonly stdout = new EventEmitter();
  public readonly stderr = new EventEmitter();
}
