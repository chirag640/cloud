import { EventEmitter } from "node:events";
import { spawn } from "node:child_process";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import type { BackupRecord } from "@prisma/client";

const MAX_RECORDED_JOBS = 20;
const MAX_OUTPUT_TAIL_CHARS = 4000;

export type BackupJobType = "verify";
export type BackupJobStatus = "running" | "succeeded" | "failed";

export interface BackupJob {
  id: string;
  type: BackupJobType;
  status: BackupJobStatus;
  backupId: string;
  backupPath: string;
  startedAt: Date;
  completedAt: Date | null;
  exitCode: number | null;
  message: string | null;
  outputTail: string;
}

export interface SerializedBackupJob {
  id: string;
  type: BackupJobType;
  status: BackupJobStatus;
  backupId: string;
  backupPath: string;
  startedAt: Date;
  completedAt: Date | null;
  exitCode: number | null;
  message: string | null;
  outputTail: string;
}

export interface BackupJobRunner {
  startVerify(backup: Pick<BackupRecord, "id" | "backupPath">): BackupJob;
  listJobs(): BackupJob[];
  getJob(id: string): BackupJob | null;
}

export interface BackupProcess extends EventEmitter {
  stdout: EventEmitter;
  stderr: EventEmitter;
}

export type SpawnBackupProcess = (
  args: string[],
  projectRoot: string,
) => BackupProcess;

export class BackupJobAlreadyRunningError extends Error {
  public constructor() {
    super("A backup job is already running.");
    this.name = "BackupJobAlreadyRunningError";
  }
}

export function createPowerShellBackupJobRunner(
  options: {
    projectRoot?: string;
    spawnProcess?: SpawnBackupProcess;
  } = {},
): BackupJobRunner {
  const projectRoot = options.projectRoot ?? getProjectRoot();
  const spawnProcess = options.spawnProcess ?? spawnPowerShellProcess;
  const jobs = new Map<string, BackupJob>();

  return {
    startVerify(backup) {
      if (findRunningJob(jobs)) {
        throw new BackupJobAlreadyRunningError();
      }

      const job: BackupJob = {
        id: randomUUID(),
        type: "verify",
        status: "running",
        backupId: backup.id,
        backupPath: backup.backupPath,
        startedAt: new Date(),
        completedAt: null,
        exitCode: null,
        message: null,
        outputTail: "",
      };
      jobs.set(job.id, job);
      pruneJobs(jobs);

      const args = [
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        path.join(projectRoot, "scripts", "verify-backup.ps1"),
        "-BackupPath",
        backup.backupPath,
      ];
      const child = spawnProcess(args, projectRoot);

      child.stdout.on("data", (chunk: Buffer | string) =>
        appendOutput(job, chunk),
      );
      child.stderr.on("data", (chunk: Buffer | string) =>
        appendOutput(job, chunk),
      );
      child.on("error", (error: Error) => failJob(job, error.message));
      child.on("close", (exitCode: number | null) => {
        if (job.status !== "running") {
          return;
        }

        job.completedAt = new Date();
        job.exitCode = exitCode;
        if (exitCode === 0) {
          job.status = "succeeded";
          job.message = "Backup verification completed.";
        } else {
          job.status = "failed";
          job.message =
            lastMeaningfulLine(job.outputTail) ?? "Backup verification failed.";
        }
      });

      return job;
    },
    listJobs() {
      return [...jobs.values()].sort(
        (left, right) => right.startedAt.getTime() - left.startedAt.getTime(),
      );
    },
    getJob(id) {
      return jobs.get(id) ?? null;
    },
  };
}

export function serializeBackupJob(job: BackupJob): SerializedBackupJob {
  return {
    id: job.id,
    type: job.type,
    status: job.status,
    backupId: job.backupId,
    backupPath: job.backupPath,
    startedAt: job.startedAt,
    completedAt: job.completedAt,
    exitCode: job.exitCode,
    message: job.message,
    outputTail: job.outputTail,
  };
}

function spawnPowerShellProcess(
  args: string[],
  projectRoot: string,
): BackupProcess {
  return spawn("powershell.exe", args, {
    cwd: projectRoot,
    windowsHide: true,
  }) as BackupProcess;
}

function appendOutput(job: BackupJob, chunk: unknown): void {
  job.outputTail = `${job.outputTail}${String(chunk)}`.slice(
    -MAX_OUTPUT_TAIL_CHARS,
  );
}

function failJob(job: BackupJob, message: string): void {
  job.status = "failed";
  job.completedAt = new Date();
  job.exitCode = null;
  job.message = message;
}

function findRunningJob(jobs: Map<string, BackupJob>): BackupJob | null {
  return [...jobs.values()].find((job) => job.status === "running") ?? null;
}

function pruneJobs(jobs: Map<string, BackupJob>): void {
  const ordered = [...jobs.values()].sort(
    (left, right) => right.startedAt.getTime() - left.startedAt.getTime(),
  );

  for (const job of ordered.slice(MAX_RECORDED_JOBS)) {
    if (job.status !== "running") {
      jobs.delete(job.id);
    }
  }
}

function lastMeaningfulLine(output: string): string | null {
  const line = output
    .split(/\r?\n/u)
    .map((candidate) => candidate.trim())
    .filter((candidate) => candidate.length > 0)
    .at(-1);

  return line ?? null;
}

function getProjectRoot(): string {
  const currentFile = fileURLToPath(import.meta.url);
  return path.resolve(path.dirname(currentFile), "../../../..");
}
