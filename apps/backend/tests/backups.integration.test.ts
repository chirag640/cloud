import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import type { TestServer } from "./helpers/testServer.js";
import { createTestServer } from "./helpers/testServer.js";
import { getCsrfToken, setupAdmin } from "./helpers/auth.js";
import {
  BackupJobAlreadyRunningError,
  type BackupJob,
  type BackupJobRunner,
} from "../src/backups/jobs.js";

const backupSchema = z.object({
  id: z.string(),
  destinationPath: z.string(),
  backupPath: z.string(),
  status: z.string(),
  manifestSha256: z.string().nullable(),
  startedAt: z.string(),
  completedAt: z.string().nullable(),
  verifiedAt: z.string().nullable(),
  errorCode: z.string().nullable(),
  logPath: z.string().nullable(),
});

const backupListSchema = z.object({
  data: z.object({
    backups: z.array(backupSchema),
  }),
});

const backupStatusSchema = z.object({
  data: z.object({
    latest: backupSchema.nullable(),
    totalCount: z.number(),
    lastVerifiedAt: z.string().nullable(),
  }),
});

const backupRecordSchema = z.object({
  data: z.object({
    backup: backupSchema,
  }),
});

const backupJobSchema = z.object({
  id: z.string(),
  type: z.literal("verify"),
  status: z.enum(["running", "succeeded", "failed"]),
  backupId: z.string(),
  backupPath: z.string(),
  startedAt: z.string(),
  completedAt: z.string().nullable(),
  exitCode: z.number().nullable(),
  message: z.string().nullable(),
  outputTail: z.string(),
});

const backupJobResponseSchema = z.object({
  data: z.object({
    job: backupJobSchema,
  }),
});

const backupJobsResponseSchema = z.object({
  data: z.object({
    jobs: z.array(backupJobSchema),
  }),
});

const errorResponseSchema = z.object({
  error: z.object({
    code: z.string(),
  }),
});

describe("backup routes", () => {
  let server: TestServer;
  let agent: ReturnType<typeof request.agent>;
  let csrfToken: string;
  let backupJobRunner: FakeBackupJobRunner;

  beforeEach(async () => {
    backupJobRunner = new FakeBackupJobRunner();
    server = await createTestServer({
      appOptions: { backupJobRunner },
    });
    agent = request.agent(server.app);
    csrfToken = await getCsrfToken(agent);
    await setupAdmin(agent, csrfToken);
  });

  afterEach(async () => {
    await server.cleanup();
  });

  it("requires authentication", async () => {
    await request(server.app).get("/api/v1/backups").expect(401);
    await request(server.app).get("/api/v1/backups/status").expect(401);
  });

  it("records backup results and exposes latest status", async () => {
    const response = await agent
      .post("/api/v1/backups/record")
      .set("x-csrf-token", csrfToken)
      .send({
        destinationPath: "E:\\HomeVaultBackups",
        backupPath: "E:\\HomeVaultBackups\\HomeVault-Backup-20260714-100000",
        status: "verified",
        manifestSha256: "A".repeat(64),
        startedAt: "2026-07-14T10:00:00.000Z",
        completedAt: "2026-07-14T10:01:00.000Z",
        logPath:
          "E:\\HomeVaultBackups\\HomeVault-Backup-20260714-100000\\backup.log",
      })
      .expect(201);

    const backup = backupRecordSchema.parse(response.body as unknown).data
      .backup;

    expect(backup.status).toBe("verified");
    expect(backup.manifestSha256).toBe("a".repeat(64));
    expect(backup.completedAt).toBe("2026-07-14T10:01:00.000Z");
    expect(backup.verifiedAt).toBe("2026-07-14T10:01:00.000Z");

    const statusResponse = await agent
      .get("/api/v1/backups/status")
      .expect(200);
    const status = backupStatusSchema.parse(
      statusResponse.body as unknown,
    ).data;

    expect(status.totalCount).toBe(1);
    expect(status.latest?.id).toBe(backup.id);
    expect(status.lastVerifiedAt).toBe("2026-07-14T10:01:00.000Z");

    const activity = await server.prisma.activityLog.findFirstOrThrow({
      where: { action: "backups.record" },
    });
    expect(activity.entityId).toBe(backup.id);
  });

  it("updates an existing backup record when the same backup path is verified", async () => {
    const backupPath = "E:\\HomeVaultBackups\\HomeVault-Backup-20260714-110000";

    const created = await agent
      .post("/api/v1/backups/record")
      .set("x-csrf-token", csrfToken)
      .send({
        destinationPath: "E:\\HomeVaultBackups",
        backupPath,
        status: "completed",
        manifestSha256: "b".repeat(64),
        startedAt: "2026-07-14T11:00:00.000Z",
        completedAt: "2026-07-14T11:01:00.000Z",
      })
      .expect(201);

    const initialBackup = backupRecordSchema.parse(created.body as unknown).data
      .backup;

    const verified = await agent
      .post("/api/v1/backups/record")
      .set("x-csrf-token", csrfToken)
      .send({
        destinationPath: "E:\\HomeVaultBackups",
        backupPath,
        status: "verified",
        verifiedAt: "2026-07-14T11:02:00.000Z",
      })
      .expect(201);

    const verifiedBackup = backupRecordSchema.parse(verified.body as unknown)
      .data.backup;

    expect(verifiedBackup.id).toBe(initialBackup.id);
    expect(verifiedBackup.status).toBe("verified");
    expect(verifiedBackup.completedAt).toBe("2026-07-14T11:01:00.000Z");
    expect(verifiedBackup.verifiedAt).toBe("2026-07-14T11:02:00.000Z");
    expect(verifiedBackup.manifestSha256).toBe("b".repeat(64));

    const failed = await agent
      .post("/api/v1/backups/record")
      .set("x-csrf-token", csrfToken)
      .send({
        destinationPath: "E:\\HomeVaultBackups",
        backupPath,
        status: "failed",
        errorCode: "CHECKSUM_FAILED",
      })
      .expect(201);

    const failedBackup = backupRecordSchema.parse(failed.body as unknown).data
      .backup;

    expect(failedBackup.id).toBe(initialBackup.id);
    expect(failedBackup.status).toBe("failed");
    expect(failedBackup.verifiedAt).toBeNull();
    expect(failedBackup.errorCode).toBe("CHECKSUM_FAILED");
    await expect(server.prisma.backupRecord.count()).resolves.toBe(1);
  });

  it("lists backup records newest first with a bounded limit", async () => {
    await server.prisma.backupRecord.createMany({
      data: [
        {
          destinationPath: "E:\\Backups",
          backupPath: "E:\\Backups\\old",
          status: "completed",
          startedAt: new Date("2026-07-14T08:00:00.000Z"),
        },
        {
          destinationPath: "E:\\Backups",
          backupPath: "E:\\Backups\\new",
          status: "failed",
          startedAt: new Date("2026-07-14T09:00:00.000Z"),
          errorCode: "COPY_FAILED",
        },
      ],
    });

    const response = await agent.get("/api/v1/backups?limit=1").expect(200);
    const body = backupListSchema.parse(response.body as unknown).data;

    expect(body.backups).toHaveLength(1);
    expect(body.backups[0]?.backupPath).toBe("E:\\Backups\\new");
    expect(body.backups[0]?.errorCode).toBe("COPY_FAILED");
  });

  it("rejects invalid backup record payloads", async () => {
    const response = await agent
      .post("/api/v1/backups/record")
      .set("x-csrf-token", csrfToken)
      .send({
        destinationPath: "E:\\HomeVaultBackups",
        backupPath: "E:\\HomeVaultBackups\\bad",
        status: "restored",
        manifestSha256: "not-a-hash",
      })
      .expect(400);

    expect(errorResponseSchema.parse(response.body as unknown).error.code).toBe(
      "VALIDATION_FAILED",
    );
  });

  it("starts and lists a verification job for an existing backup record", async () => {
    const backup = await server.prisma.backupRecord.create({
      data: {
        destinationPath: "E:\\Backups",
        backupPath: "E:\\Backups\\HomeVault-Backup-20260714-120000",
        status: "completed",
        completedAt: new Date("2026-07-14T12:01:00.000Z"),
      },
    });

    const response = await agent
      .post(`/api/v1/backups/${backup.id}/verify`)
      .set("x-csrf-token", csrfToken)
      .expect(202);
    const job = backupJobResponseSchema.parse(response.body as unknown).data
      .job;

    expect(job).toMatchObject({
      type: "verify",
      status: "running",
      backupId: backup.id,
      backupPath: backup.backupPath,
    });
    expect(backupJobRunner.startedBackupPath).toBe(backup.backupPath);

    const listResponse = await agent.get("/api/v1/backups/jobs").expect(200);
    const jobs = backupJobsResponseSchema.parse(listResponse.body as unknown)
      .data.jobs;
    expect(jobs[0]?.id).toBe(job.id);

    const detailResponse = await agent
      .get(`/api/v1/backups/jobs/${job.id}`)
      .expect(200);
    expect(
      backupJobResponseSchema.parse(detailResponse.body as unknown).data.job.id,
    ).toBe(job.id);

    const activity = await server.prisma.activityLog.findFirstOrThrow({
      where: { action: "backups.verify.start" },
    });
    expect(activity.entityId).toBe(backup.id);
  });

  it("rejects verification for missing backups or while another job is active", async () => {
    await agent
      .post("/api/v1/backups/missing/verify")
      .set("x-csrf-token", csrfToken)
      .expect(404);

    const backup = await server.prisma.backupRecord.create({
      data: {
        destinationPath: "E:\\Backups",
        backupPath: "E:\\Backups\\HomeVault-Backup-20260714-130000",
        status: "completed",
      },
    });
    backupJobRunner.failWithRunningJob = true;

    const response = await agent
      .post(`/api/v1/backups/${backup.id}/verify`)
      .set("x-csrf-token", csrfToken)
      .expect(409);

    expect(errorResponseSchema.parse(response.body as unknown).error.code).toBe(
      "BACKUP_JOB_RUNNING",
    );
  });
});

class FakeBackupJobRunner implements BackupJobRunner {
  public readonly jobs: BackupJob[] = [];
  public startedBackupPath: string | null = null;
  public failWithRunningJob = false;

  public startVerify(backup: { id: string; backupPath: string }): BackupJob {
    if (this.failWithRunningJob) {
      throw new BackupJobAlreadyRunningError();
    }

    this.startedBackupPath = backup.backupPath;
    const job: BackupJob = {
      id: `job-${this.jobs.length + 1}`,
      type: "verify",
      status: "running",
      backupId: backup.id,
      backupPath: backup.backupPath,
      startedAt: new Date("2026-07-14T12:02:00.000Z"),
      completedAt: null,
      exitCode: null,
      message: null,
      outputTail: "",
    };
    this.jobs.unshift(job);
    return job;
  }

  public listJobs(): BackupJob[] {
    return this.jobs;
  }

  public getJob(id: string): BackupJob | null {
    return this.jobs.find((job) => job.id === id) ?? null;
  }
}
