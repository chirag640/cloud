import fs from "node:fs/promises";
import type {
  ActivityLog,
  BackupRecord,
  PrismaClient,
  Upload,
} from "@prisma/client";
import type { AppConfig } from "../config/env.js";

export interface DashboardSummary {
  storage: {
    totalBytes: string | null;
    freeBytes: string | null;
    usedBytes: string;
    activeBytes: string;
    recycleBinBytes: string;
  };
  counts: {
    files: number;
    folders: number;
    photos: number;
    videos: number;
    documents: number;
  };
  recentUploads: Array<{
    id: string;
    originalName: string;
    status: string;
    bytesReceived: string;
    startedAt: Date;
    completedAt: Date | null;
  }>;
  recentActivity: Array<{
    id: string;
    action: string;
    entityType: string | null;
    entityId: string | null;
    outcome: string;
    createdAt: Date;
  }>;
  backup: {
    latest: {
      id: string;
      destinationPath: string;
      backupPath: string;
      status: string;
      startedAt: Date;
      completedAt: Date | null;
      verifiedAt: Date | null;
    } | null;
  };
}

export async function getDashboardSummary(
  prisma: PrismaClient,
  config: AppConfig,
  ownerId: string,
): Promise<DashboardSummary> {
  const [
    activeStorage,
    recycleStorage,
    fileCount,
    folderCount,
    photoCount,
    videoCount,
    documentCount,
    recentUploads,
    recentActivity,
    latestBackup,
    filesystemCapacity,
  ] = await Promise.all([
    prisma.fileEntry.aggregate({
      where: { ownerId, deletedAt: null },
      _sum: { size: true },
    }),
    prisma.fileEntry.aggregate({
      where: { ownerId, deletedAt: { not: null } },
      _sum: { size: true },
    }),
    prisma.fileEntry.count({ where: { ownerId, deletedAt: null } }),
    prisma.folder.count({ where: { ownerId, deletedAt: null } }),
    prisma.fileEntry.count({
      where: { ownerId, deletedAt: null, mimeType: { startsWith: "image/" } },
    }),
    prisma.fileEntry.count({
      where: { ownerId, deletedAt: null, mimeType: { startsWith: "video/" } },
    }),
    prisma.fileEntry.count({
      where: {
        ownerId,
        deletedAt: null,
        OR: [
          { mimeType: { startsWith: "text/" } },
          { mimeType: "application/pdf" },
          { mimeType: "application/json" },
          { extension: { in: [".doc", ".docx", ".rtf", ".odt", ".md"] } },
        ],
      },
    }),
    prisma.upload.findMany({
      where: { userId: ownerId },
      orderBy: [{ completedAt: "desc" }, { startedAt: "desc" }],
      take: 8,
    }),
    prisma.activityLog.findMany({
      where: { actorUserId: ownerId },
      orderBy: { createdAt: "desc" },
      take: 8,
    }),
    prisma.backupRecord.findFirst({ orderBy: { startedAt: "desc" } }),
    getFilesystemCapacity(config.dataRoot),
  ]);

  const activeBytes = activeStorage._sum.size ?? 0n;
  const recycleBytes = recycleStorage._sum.size ?? 0n;

  return {
    storage: {
      totalBytes: filesystemCapacity.totalBytes?.toString() ?? null,
      freeBytes: filesystemCapacity.freeBytes?.toString() ?? null,
      usedBytes: (activeBytes + recycleBytes).toString(),
      activeBytes: activeBytes.toString(),
      recycleBinBytes: recycleBytes.toString(),
    },
    counts: {
      files: fileCount,
      folders: folderCount,
      photos: photoCount,
      videos: videoCount,
      documents: documentCount,
    },
    recentUploads: recentUploads.map(serializeUpload),
    recentActivity: recentActivity.map(serializeActivity),
    backup: {
      latest: latestBackup ? serializeBackup(latestBackup) : null,
    },
  };
}

async function getFilesystemCapacity(
  directory: string,
): Promise<{ totalBytes: bigint | null; freeBytes: bigint | null }> {
  try {
    const stats = await fs.statfs(directory);
    const blockSize = BigInt(stats.bsize);

    return {
      totalBytes: BigInt(stats.blocks) * blockSize,
      freeBytes: BigInt(stats.bavail) * blockSize,
    };
  } catch {
    return {
      totalBytes: null,
      freeBytes: null,
    };
  }
}

function serializeUpload(
  upload: Upload,
): DashboardSummary["recentUploads"][number] {
  return {
    id: upload.id,
    originalName: upload.originalName,
    status: upload.status,
    bytesReceived: upload.bytesReceived.toString(),
    startedAt: upload.startedAt,
    completedAt: upload.completedAt,
  };
}

function serializeActivity(
  activity: ActivityLog,
): DashboardSummary["recentActivity"][number] {
  return {
    id: activity.id,
    action: activity.action,
    entityType: activity.entityType,
    entityId: activity.entityId,
    outcome: activity.outcome,
    createdAt: activity.createdAt,
  };
}

function serializeBackup(
  backup: BackupRecord,
): NonNullable<DashboardSummary["backup"]["latest"]> {
  return {
    id: backup.id,
    destinationPath: backup.destinationPath,
    backupPath: backup.backupPath,
    status: backup.status,
    startedAt: backup.startedAt,
    completedAt: backup.completedAt,
    verifiedAt: backup.verifiedAt,
  };
}
