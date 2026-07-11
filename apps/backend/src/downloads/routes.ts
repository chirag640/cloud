import fs from "node:fs";
import path from "node:path";
import archiver from "archiver";
import type { FileEntry, PrismaClient } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import type { AppConfig } from "../config/env.js";
import { requireApprovedSession } from "../auth/session.js";
import { allowSelfFraming } from "../security/http.js";
import { AppError } from "../http/errors.js";
import { asyncHandler } from "../http/asyncHandler.js";
import { resolveExistingOriginalPath } from "../storage/fileStore.js";
import { getFileOrThrow } from "../files/fileService.js";
import { resolveThumbnailPath } from "../media/thumbnailPaths.js";

const zipRequestSchema = z.object({
  fileIds: z.array(z.string()).default([]),
  folderIds: z.array(z.string()).default([]),
});

const TEXT_PREVIEW_LIMIT_BYTES = 512 * 1024;
const TEXT_PREVIEW_EXTENSIONS = new Set([
  ".css",
  ".csv",
  ".env",
  ".html",
  ".ini",
  ".js",
  ".json",
  ".jsx",
  ".log",
  ".md",
  ".sql",
  ".ts",
  ".tsx",
  ".txt",
  ".xml",
  ".yaml",
  ".yml",
]);

export function downloadRoutes(
  prisma: PrismaClient,
  config: AppConfig,
): Router {
  const router = Router();
  const approved = requireApprovedSession(prisma, config);

  router.get(
    "/downloads/files/:id",
    ...approved,
    asyncHandler(async (request, response) => {
      const userId = requireUserId(request);
      const file = await getFileOrThrow(
        prisma,
        userId,
        requireParam(request.params.id),
      );
      const verifiedPath = await resolveExistingOriginalPath(
        config,
        file.physicalRelativePath,
      );
      response.setHeader("Content-Type", file.mimeType);
      response.setHeader("Content-Length", file.size.toString());
      response.setHeader(
        "Content-Disposition",
        `attachment; filename="${sanitizeDownloadFilename(file.originalName)}"`,
      );
      fs.createReadStream(verifiedPath).pipe(response);
    }),
  );

  router.get(
    "/previews/files/:id",
    allowSelfFraming(),
    ...approved,
    asyncHandler(async (request, response) => {
      const userId = requireUserId(request);
      const file = await getFileOrThrow(
        prisma,
        userId,
        requireParam(request.params.id),
      );

      if (!isPreviewable(file)) {
        throw new AppError(
          415,
          "PREVIEW_UNSUPPORTED",
          "This file type cannot be previewed in the browser.",
        );
      }

      if (isTextFile(file) && file.size > BigInt(TEXT_PREVIEW_LIMIT_BYTES)) {
        throw new AppError(
          413,
          "TEXT_PREVIEW_TOO_LARGE",
          "Text preview is limited to 512 KB.",
        );
      }

      const verifiedPath = await resolveExistingOriginalPath(
        config,
        file.physicalRelativePath,
      );
      response.setHeader("Content-Type", previewContentType(file));
      response.setHeader("Content-Length", file.size.toString());
      response.setHeader(
        "Content-Disposition",
        `inline; filename="${sanitizeDownloadFilename(file.originalName)}"`,
      );
      fs.createReadStream(verifiedPath).pipe(response);
    }),
  );

  router.get(
    "/thumbnails/files/:id",
    ...approved,
    asyncHandler(async (request, response) => {
      const userId = requireUserId(request);
      const file = await getFileOrThrow(
        prisma,
        userId,
        requireParam(request.params.id),
      );

      if (file.thumbnailStatus !== "ready" || !file.thumbnailRelativePath) {
        throw new AppError(
          404,
          "THUMBNAIL_NOT_READY",
          "Thumbnail is not ready.",
        );
      }

      response.setHeader("Content-Type", "image/webp");
      response.setHeader(
        "Content-Disposition",
        `inline; filename="${sanitizeDownloadFilename(file.originalName)}.webp"`,
      );
      response.sendFile(
        resolveThumbnailPath(config, file.thumbnailRelativePath),
      );
    }),
  );

  router.post(
    "/downloads/zip",
    ...approved,
    asyncHandler(async (request, response) => {
      const userId = requireUserId(request);
      const body = zipRequestSchema.parse(request.body);
      const files = await collectZipFiles(
        prisma,
        userId,
        body.fileIds,
        body.folderIds,
      );

      if (files.length === 0) {
        throw new AppError(
          400,
          "ZIP_EMPTY",
          "No files were selected for ZIP download.",
        );
      }

      response.setHeader("Content-Type", "application/zip");
      response.setHeader(
        "Content-Disposition",
        'attachment; filename="homevault-download.zip"',
      );
      const archive = archiver("zip", { zlib: { level: 9 } });
      archive.on("error", (error) => {
        response.destroy(error);
      });
      archive.pipe(response);

      for (const file of files) {
        archive.file(
          await resolveExistingOriginalPath(config, file.physicalRelativePath),
          {
            name: sanitizeZipEntryName(file.logicalPath),
          },
        );
      }

      await archive.finalize();
    }),
  );

  return router;
}

async function collectZipFiles(
  prisma: PrismaClient,
  ownerId: string,
  fileIds: string[],
  folderIds: string[],
): Promise<FileEntry[]> {
  const directFiles =
    fileIds.length > 0
      ? await prisma.fileEntry.findMany({
          where: {
            ownerId,
            deletedAt: null,
            id: { in: fileIds },
          },
        })
      : [];
  const folderFiles: FileEntry[] = [];

  for (const folderId of folderIds) {
    const folder = await prisma.folder.findFirst({
      where: {
        id: folderId,
        ownerId,
        deletedAt: null,
      },
    });

    if (!folder) {
      continue;
    }

    const files = await prisma.fileEntry.findMany({
      where: {
        ownerId,
        deletedAt: null,
        logicalPath: { startsWith: `${folder.logicalPath}/` },
      },
    });
    folderFiles.push(...files);
  }

  const unique = new Map<string, FileEntry>();
  for (const file of [...directFiles, ...folderFiles]) {
    unique.set(file.id, file);
  }

  return [...unique.values()];
}

function isPreviewable(file: FileEntry): boolean {
  return (
    file.mimeType.startsWith("image/") ||
    file.mimeType.startsWith("video/") ||
    file.mimeType.startsWith("audio/") ||
    file.mimeType === "application/pdf" ||
    isTextFile(file)
  );
}

function isTextFile(file: FileEntry): boolean {
  return (
    file.mimeType.startsWith("text/") ||
    file.mimeType === "application/json" ||
    (file.extension !== null && TEXT_PREVIEW_EXTENSIONS.has(file.extension))
  );
}

function previewContentType(file: FileEntry): string {
  if (isTextFile(file) && !file.mimeType.startsWith("text/")) {
    return file.extension === ".json"
      ? "application/json; charset=utf-8"
      : "text/plain; charset=utf-8";
  }

  return file.mimeType;
}

function sanitizeDownloadFilename(filename: string): string {
  return (
    filename
      .replace(/[\r\n"\\]/gu, "_")
      .replace(/[^\x20-\x7E]/gu, "_")
      .slice(0, 180) || "download"
  );
}

function sanitizeZipEntryName(logicalPath: string): string {
  const segments = logicalPath
    .split("/")
    .filter((segment) => segment.length > 0)
    .map((segment) => sanitizeDownloadFilename(segment));
  const safePath = segments.join("/");

  if (
    safePath.length === 0 ||
    safePath.includes("..") ||
    path.isAbsolute(safePath) ||
    safePath.startsWith("/")
  ) {
    throw new AppError(
      400,
      "ZIP_ENTRY_UNSAFE",
      "Selected file path cannot be added to a ZIP safely.",
    );
  }

  return safePath;
}

function requireUserId(request: Express.Request): string {
  const user = request.homevault?.user;

  if (!user) {
    throw new AppError(401, "AUTH_REQUIRED", "Authentication is required.");
  }

  return user.id;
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
