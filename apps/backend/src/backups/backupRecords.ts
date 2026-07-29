import type { BackupRecord, PrismaClient } from "@prisma/client";
import { z } from "zod";

export const backupStatusSchema = z.enum([
  "started",
  "completed",
  "verified",
  "failed",
]);

const nullableDateSchema = z
  .string()
  .datetime()
  .transform((value) => new Date(value))
  .nullable()
  .optional();

export const backupRecordInputSchema = z.object({
  destinationPath: z.string().trim().min(1).max(1024),
  backupPath: z.string().trim().min(1).max(1024),
  status: backupStatusSchema.default("completed"),
  manifestSha256: z
    .string()
    .regex(/^[a-fA-F0-9]{64}$/u)
    .transform((value) => value.toLowerCase())
    .nullable()
    .optional(),
  startedAt: nullableDateSchema,
  completedAt: nullableDateSchema,
  verifiedAt: nullableDateSchema,
  errorCode: z.string().trim().min(1).max(100).nullable().optional(),
  logPath: z.string().trim().min(1).max(1024).nullable().optional(),
});

export type BackupRecordInput = z.infer<typeof backupRecordInputSchema>;

export async function recordBackupResult(
  prisma: PrismaClient,
  input: BackupRecordInput,
): Promise<BackupRecord> {
  const now = new Date();
  const existing = await prisma.backupRecord.findFirst({
    where: { backupPath: input.backupPath },
    orderBy: { startedAt: "desc" },
  });
  const startedAt = input.startedAt ?? existing?.startedAt ?? now;
  const completedAt =
    input.completedAt ??
    (input.status === "started"
      ? (existing?.completedAt ?? null)
      : (existing?.completedAt ?? now));
  const verifiedAt =
    input.verifiedAt ??
    (input.status === "verified"
      ? (input.completedAt ?? now)
      : input.status === "failed"
        ? null
        : (existing?.verifiedAt ?? null));
  const data = {
    destinationPath: input.destinationPath,
    backupPath: input.backupPath,
    status: input.status,
    manifestSha256: input.manifestSha256 ?? existing?.manifestSha256 ?? null,
    startedAt,
    completedAt,
    verifiedAt,
    errorCode:
      input.errorCode ?? (input.status === "failed" ? "BACKUP_FAILED" : null),
    logPath: input.logPath ?? existing?.logPath ?? null,
  };

  if (existing) {
    return prisma.backupRecord.update({
      where: { id: existing.id },
      data,
    });
  }

  return prisma.backupRecord.create({ data });
}

export function serializeBackup(backup: BackupRecord): SerializedBackup {
  return {
    id: backup.id,
    destinationPath: backup.destinationPath,
    backupPath: backup.backupPath,
    status: backup.status,
    manifestSha256: backup.manifestSha256,
    startedAt: backup.startedAt,
    completedAt: backup.completedAt,
    verifiedAt: backup.verifiedAt,
    errorCode: backup.errorCode,
    logPath: backup.logPath,
  };
}

export interface SerializedBackup {
  id: string;
  destinationPath: string;
  backupPath: string;
  status: string;
  manifestSha256: string | null;
  startedAt: Date;
  completedAt: Date | null;
  verifiedAt: Date | null;
  errorCode: string | null;
  logPath: string | null;
}
