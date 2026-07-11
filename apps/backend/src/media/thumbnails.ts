import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import type { PrismaClient } from "@prisma/client";
import type { AppConfig } from "../config/env.js";
import { resolveExistingOriginalPath } from "../storage/fileStore.js";
import { resolveRelativeThumbnailPath } from "./thumbnailPaths.js";

const THUMBNAIL_SIZE = 320;

export function scheduleThumbnailGeneration(
  prisma: PrismaClient,
  config: AppConfig,
  fileId: string,
): void {
  setImmediate(() => {
    void generateThumbnailForFile(prisma, config, fileId).catch(async () => {
      await prisma.fileEntry.updateMany({
        where: { id: fileId, deletedAt: null },
        data: { thumbnailStatus: "failed" },
      });
    });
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
