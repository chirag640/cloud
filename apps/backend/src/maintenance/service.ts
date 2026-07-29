import fs from "node:fs/promises";
import path from "node:path";
import type { PrismaClient } from "@prisma/client";
import type { AppConfig } from "../config/env.js";
import { resolveRelativePathInsideRoot } from "../config/paths.js";
import { removeTempFileIfExists } from "../storage/fileStore.js";
import {
  permanentlyDeleteFile,
  permanentlyDeleteFolder,
} from "../recycle/recycleService.js";
import { schedulePendingThumbnailGeneration } from "../media/thumbnails.js";

const ABANDONED_UPLOAD_AGE_MS = 24 * 60 * 60 * 1000;

export interface MaintenanceResult {
  abandonedUploadsMarkedFailed: number;
  tempFilesRemoved: number;
  expiredRecycleFilesDeleted: number;
  expiredRecycleFoldersDeleted: number;
  pendingThumbnailsQueued: number;
}

export async function runStartupMaintenance(
  config: AppConfig,
  prisma: PrismaClient,
  now = new Date(),
): Promise<MaintenanceResult> {
  const abandoned = await cleanupAbandonedUploads(config, prisma, now);
  const expired = await cleanupExpiredRecycleBin(config, prisma, now);
  const pendingThumbnailsQueued = await schedulePendingThumbnailGeneration(
    prisma,
    config,
  );

  return {
    abandonedUploadsMarkedFailed: abandoned.uploadsMarkedFailed,
    tempFilesRemoved: abandoned.tempFilesRemoved,
    expiredRecycleFilesDeleted: expired.filesDeleted,
    expiredRecycleFoldersDeleted: expired.foldersDeleted,
    pendingThumbnailsQueued,
  };
}

export async function cleanupAbandonedUploads(
  config: AppConfig,
  prisma: PrismaClient,
  now = new Date(),
): Promise<{ uploadsMarkedFailed: number; tempFilesRemoved: number }> {
  const cutoff = new Date(now.getTime() - ABANDONED_UPLOAD_AGE_MS);
  const uploads = await prisma.upload.findMany({
    where: {
      status: { in: ["receiving", "failed"] },
      startedAt: { lt: cutoff },
    },
  });
  let tempFilesRemoved = 0;

  for (const upload of uploads) {
    await removeTempFileIfExists(config, upload.tempRelativePath);
    tempFilesRemoved += 1;
  }

  const updated = await prisma.upload.updateMany({
    where: {
      id: {
        in: uploads
          .filter((upload) => upload.status === "receiving")
          .map((upload) => upload.id),
      },
    },
    data: {
      status: "failed",
      errorCode: "ABANDONED_UPLOAD_CLEANUP",
    },
  });

  tempFilesRemoved += await cleanupOrphanPartialFiles(config, cutoff);

  return {
    uploadsMarkedFailed: updated.count,
    tempFilesRemoved,
  };
}

export async function cleanupExpiredRecycleBin(
  config: AppConfig,
  prisma: PrismaClient,
  now = new Date(),
): Promise<{ filesDeleted: number; foldersDeleted: number }> {
  const cutoff = new Date(
    now.getTime() - config.recycleBinRetentionDays * 24 * 60 * 60 * 1000,
  );
  const [files, folders] = await Promise.all([
    prisma.fileEntry.findMany({
      where: {
        deletedAt: { lt: cutoff },
        parentId: null,
      },
      select: { id: true, ownerId: true },
    }),
    prisma.folder.findMany({
      where: {
        deletedAt: { lt: cutoff },
        parentId: null,
      },
      select: { id: true, ownerId: true },
    }),
  ]);

  for (const file of files) {
    await permanentlyDeleteFile(prisma, config, file.ownerId, file.id);
  }

  for (const folder of folders) {
    await permanentlyDeleteFolder(prisma, config, folder.ownerId, folder.id);
  }

  return {
    filesDeleted: files.length,
    foldersDeleted: folders.length,
  };
}

async function cleanupOrphanPartialFiles(
  config: AppConfig,
  cutoff: Date,
): Promise<number> {
  const files = await listPartialFiles(config.tempDir);
  let removed = 0;

  for (const file of files) {
    const stat = await fs.stat(file);

    if (stat.mtime >= cutoff) {
      continue;
    }

    const relativePath = path.relative(config.tempDir, file);
    if (relativePath.startsWith("..") || path.isAbsolute(relativePath)) {
      continue;
    }

    resolveRelativePathInsideRoot(config.tempDir, relativePath);
    await fs.rm(file, { force: true });
    removed += 1;
  }

  return removed;
}

async function listPartialFiles(root: string): Promise<string[]> {
  const results: string[] = [];
  const entries = await fs.readdir(root, { withFileTypes: true });

  for (const entry of entries) {
    const fullPath = path.join(root, entry.name);

    if (entry.isDirectory()) {
      results.push(...(await listPartialFiles(fullPath)));
      continue;
    }

    if (entry.isFile() && entry.name.endsWith(".partial")) {
      results.push(fullPath);
    }
  }

  return results;
}
