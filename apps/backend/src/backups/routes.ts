import { Router } from "express";
import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import type { AppConfig } from "../config/env.js";
import { requireApprovedSession } from "../auth/session.js";
import { asyncHandler } from "../http/asyncHandler.js";
import { AppError } from "../http/errors.js";
import { sendSuccess } from "../http/response.js";
import {
  BackupJobAlreadyRunningError,
  serializeBackupJob,
  type BackupJobRunner,
} from "./jobs.js";
import {
  backupRecordInputSchema,
  recordBackupResult,
  serializeBackup,
} from "./backupRecords.js";

const listQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export function backupRoutes(
  prisma: PrismaClient,
  config: AppConfig,
  backupJobRunner: BackupJobRunner,
): Router {
  const router = Router();
  const approved = requireApprovedSession(prisma, config);

  router.get(
    "/",
    ...approved,
    asyncHandler(async (request, response) => {
      const query = listQuerySchema.parse(request.query);
      const backups = await prisma.backupRecord.findMany({
        orderBy: { startedAt: "desc" },
        take: query.limit,
      });

      sendSuccess(response, request, {
        backups: backups.map(serializeBackup),
      });
    }),
  );

  router.get(
    "/status",
    ...approved,
    asyncHandler(async (request, response) => {
      const [latest, totalCount, latestVerified] = await Promise.all([
        prisma.backupRecord.findFirst({ orderBy: { startedAt: "desc" } }),
        prisma.backupRecord.count(),
        prisma.backupRecord.findFirst({
          where: { verifiedAt: { not: null } },
          orderBy: { verifiedAt: "desc" },
        }),
      ]);

      sendSuccess(response, request, {
        latest: latest ? serializeBackup(latest) : null,
        totalCount,
        lastVerifiedAt: latestVerified?.verifiedAt ?? null,
      });
    }),
  );

  router.post(
    "/record",
    ...approved,
    asyncHandler(async (request, response) => {
      const userId = request.homevault?.user.id;
      if (!userId) {
        throw new AppError(401, "AUTH_REQUIRED", "Authentication is required.");
      }

      const body = backupRecordInputSchema.parse(request.body);
      const backup = await recordBackupResult(prisma, body);

      await prisma.activityLog.create({
        data: {
          actorUserId: userId,
          action: "backups.record",
          entityType: "backup",
          entityId: backup.id,
          outcome: backup.status === "failed" ? "failure" : "success",
        },
      });

      sendSuccess(response, request, { backup: serializeBackup(backup) }, 201);
    }),
  );

  router.get(
    "/jobs",
    ...approved,
    asyncHandler((request, response) => {
      sendSuccess(response, request, {
        jobs: backupJobRunner.listJobs().map(serializeBackupJob),
      });
    }),
  );

  router.get(
    "/jobs/:id",
    ...approved,
    asyncHandler((request, response) => {
      const job = backupJobRunner.getJob(requireParam(request.params.id));

      if (!job) {
        throw new AppError(
          404,
          "BACKUP_JOB_NOT_FOUND",
          "Backup job was not found.",
        );
      }

      sendSuccess(response, request, { job: serializeBackupJob(job) });
    }),
  );

  router.post(
    "/:id/verify",
    ...approved,
    asyncHandler(async (request, response) => {
      const userId = request.homevault?.user.id;
      if (!userId) {
        throw new AppError(401, "AUTH_REQUIRED", "Authentication is required.");
      }

      const backup = await prisma.backupRecord.findUnique({
        where: { id: requireParam(request.params.id) },
      });

      if (!backup) {
        throw new AppError(
          404,
          "BACKUP_NOT_FOUND",
          "Backup record was not found.",
        );
      }

      try {
        const job = backupJobRunner.startVerify(backup);
        await prisma.activityLog.create({
          data: {
            actorUserId: userId,
            action: "backups.verify.start",
            entityType: "backup",
            entityId: backup.id,
            outcome: "success",
          },
        });
        sendSuccess(response, request, { job: serializeBackupJob(job) }, 202);
      } catch (error) {
        if (error instanceof BackupJobAlreadyRunningError) {
          throw new AppError(
            409,
            "BACKUP_JOB_RUNNING",
            "A backup job is already running.",
          );
        }

        throw error;
      }
    }),
  );

  return router;
}

function requireParam(value: string | string[] | undefined): string {
  if (typeof value !== "string" || value.length === 0) {
    throw new AppError(
      400,
      "ROUTE_PARAM_MISSING",
      "Route parameter is missing.",
    );
  }

  return value;
}
