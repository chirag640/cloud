import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import type { PrismaClient } from "@prisma/client";
import type { AppConfig } from "../config/env.js";
import { resolveExistingOriginalPath } from "../storage/fileStore.js";
import { resolveRelativeThumbnailPath } from "./thumbnailPaths.js";

const THUMBNAIL_SIZE = 320;
const THUMBNAIL_QUEUE_CONCURRENCY = 2;

interface ThumbnailJob {
  prisma: PrismaClient;
  config: AppConfig;
  fileId: string;
}

const thumbnailQueue: ThumbnailJob[] = [];
const queuedOrRunningFileIds = new Set<string>();
const idleResolvers: Array<() => void> = [];
let runningThumbnailJobs = 0;

export function scheduleThumbnailGeneration(
  prisma: PrismaClient,
  config: AppConfig,
  fileId: string,
): boolean {
  if (queuedOrRunningFileIds.has(fileId)) {
    return false;
  }

  queuedOrRunningFileIds.add(fileId);
  thumbnailQueue.push({ prisma, config, fileId });
  setImmediate(processThumbnailQueue);
  return true;
}

export async function schedulePendingThumbnailGeneration(
  prisma: PrismaClient,
  config: AppConfig,
): Promise<number> {
  const pending = await prisma.fileEntry.findMany({
    where: {
      deletedAt: null,
      thumbnailStatus: "pending",
      mimeType: { startsWith: "image/" },
    },
    select: { id: true },
  });

  let scheduled = 0;

  for (const file of pending) {
    if (scheduleThumbnailGeneration(prisma, config, file.id)) {
      scheduled += 1;
    }
  }

  return scheduled;
}

export async function waitForThumbnailQueueIdle(): Promise<void> {
  if (thumbnailQueue.length === 0 && runningThumbnailJobs === 0) {
    return;
  }

  await new Promise<void>((resolve) => {
    idleResolvers.push(resolve);
  });
}

export async function generateThumbnailForFile(
  prisma: PrismaClient,
  config: AppConfig,
  fileId: string,
): Promise<void> {
  const file = await prisma.fileEntry.findFirst({
    where: {
      id: fileId,
      deletedAt: null,
    },
  });

  if (!file || !file.mimeType.startsWith("image/")) {
    return;
  }

  const thumbnailRelativePath = resolveRelativeThumbnailPath(
    file.physicalRelativePath,
  );
  const thumbnailPath = path.join(config.thumbnailsDir, thumbnailRelativePath);
  await fs.mkdir(path.dirname(thumbnailPath), { recursive: true });
  await sharp(
    await resolveExistingOriginalPath(config, file.physicalRelativePath),
  )
    .rotate()
    .resize({
      width: THUMBNAIL_SIZE,
      height: THUMBNAIL_SIZE,
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({ quality: 78 })
    .toFile(thumbnailPath);

  await prisma.fileEntry.updateMany({
    where: {
      id: file.id,
      deletedAt: null,
    },
    data: {
      thumbnailStatus: "ready",
      thumbnailRelativePath,
    },
  });
}

function processThumbnailQueue(): void {
  while (
    runningThumbnailJobs < THUMBNAIL_QUEUE_CONCURRENCY &&
    thumbnailQueue.length > 0
  ) {
    const job = thumbnailQueue.shift();
    if (!job) {
      continue;
    }

    runningThumbnailJobs += 1;
    void runThumbnailJob(job).finally(() => {
      runningThumbnailJobs -= 1;
      queuedOrRunningFileIds.delete(job.fileId);
      processThumbnailQueue();
      resolveIdleWaitersIfIdle();
    });
  }

  resolveIdleWaitersIfIdle();
}

async function runThumbnailJob(job: ThumbnailJob): Promise<void> {
  try {
    await generateThumbnailForFile(job.prisma, job.config, job.fileId);
  } catch {
    await markThumbnailFailed(job.prisma, job.fileId);
  }
}

async function markThumbnailFailed(
  prisma: PrismaClient,
  fileId: string,
): Promise<void> {
  try {
    await prisma.fileEntry.updateMany({
      where: { id: fileId, deletedAt: null },
      data: { thumbnailStatus: "failed" },
    });
  } catch {
    // The app may be shutting down or a test may have already disconnected the
    // database. The thumbnail queue must never surface unhandled background
    // errors after the original request has completed.
  }
}

function resolveIdleWaitersIfIdle(): void {
  if (thumbnailQueue.length > 0 || runningThumbnailJobs > 0) {
    return;
  }

  const resolvers = idleResolvers.splice(0);
  for (const resolve of resolvers) {
    resolve();
  }
}
