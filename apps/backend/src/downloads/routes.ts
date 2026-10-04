import fs from "node:fs";
import os from "node:os";
import { createRequire } from "node:module";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import archiver from "archiver";
import sharp from "sharp";
import type { FileEntry, Folder, PrismaClient } from "@prisma/client";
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
import {
  TEXT_PREVIEW_LIMIT_BYTES,
  isHeicFile,
  isPreviewable,
  isTextFile,
} from "../files/previewCapabilities.js";

const zipRequestSchema = z.object({
  fileIds: z.array(z.string()).default([]),
  folderIds: z.array(z.string()).default([]),
});

const MAX_ZIP_ENTRY_COUNT = 1000;

type HeicConvert = (options: {
  buffer: Buffer;
  format: "JPEG";
  quality: number;
}) => Promise<Buffer | Uint8Array | ArrayBuffer>;

const nodeRequire = createRequire(import.meta.url);
const convertHeic = nodeRequire("heic-convert") as HeicConvert;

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

      if (isHeicFile(file)) {
        // HEIC/HEIF: browsers cannot render these natively. Convert to JPEG.
        const previewBuffer = await createHeicPreviewBuffer(verifiedPath);
        response.setHeader("Content-Type", "image/jpeg");
        response.setHeader("Content-Length", previewBuffer.length.toString());
        response.setHeader(
          "Content-Disposition",
          `inline; filename="${sanitizeDownloadFilename(file.originalName)}.jpg"`,
        );
        response.send(previewBuffer);
        return;
      }

      let contentType = previewContentType(file);
      const ext = (file.extension ?? "").toLowerCase();
      const userAgent = (request.headers["user-agent"] || "").toLowerCase();

      if (ext === ".mov") {
        if (
          userAgent.includes("safari") &&
          !userAgent.includes("chrome") &&
          !userAgent.includes("chromium")
        ) {
          contentType = "video/quicktime";
        } else {
          contentType = "video/mp4";
        }
      } else if (ext === ".mp4" || ext === ".m4v" || ext === ".hevc") {
        contentType = "video/mp4";
      } else if (ext === ".webm") {
        contentType = "video/webm";
      }

      const totalSize = Number(file.size);
      const range = request.headers.range;

      response.setHeader("Accept-Ranges", "bytes");

      if (range) {
        const parts = range.replace(/bytes=/, "").split("-");
        const rawStart = parts[0] ?? "";
        const rawEnd = parts[1] ?? "";
        const start = rawStart ? parseInt(rawStart, 10) : 0;
        const end = rawEnd ? parseInt(rawEnd, 10) : totalSize - 1;

        if (
          isNaN(start) ||
          start >= totalSize ||
          end >= totalSize ||
          start > end
        ) {
          response.status(416);
          response.setHeader("Content-Range", `bytes */${totalSize}`);
          response.end();
          return;
        }

        const chunksize = end - start + 1;
        response.status(206);
        response.setHeader("Content-Range", `bytes ${start}-${end}/${totalSize}`);
        response.setHeader("Content-Length", chunksize.toString());
        response.setHeader("Content-Type", contentType);
        response.setHeader(
          "Content-Disposition",
          `inline; filename="${sanitizeDownloadFilename(file.originalName)}"`,
        );

        fs.createReadStream(verifiedPath, { start, end }).pipe(response);
      } else {
        response.setHeader("Content-Type", contentType);
        response.setHeader("Content-Length", totalSize.toString());
        response.setHeader(
          "Content-Disposition",
          `inline; filename="${sanitizeDownloadFilename(file.originalName)}"`,
        );
        fs.createReadStream(verifiedPath).pipe(response);
      }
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
      const { files, folders, baseLogicalPath } = await collectZipContent(
        prisma,
        userId,
        body.fileIds,
        body.folderIds,
      );

      if (files.length === 0 && folders.length === 0) {
        throw new AppError(
          400,
          "ZIP_EMPTY",
          "No files or folders were selected for ZIP download.",
        );
      }

      assertZipWithinLimits(files, config.maxUploadSizeBytes);

      const zipFilename = await generateZipFilename(
        prisma,
        userId,
        body.folderIds,
        body.fileIds,
      );

      const tempPath = path.join(
        os.tmpdir(),
        `homevault-zip-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.zip`,
      );
      const archive = archiver("zip", { zlib: { level: 1 } });
      const usedEntryNames = new Set<string>();

      try {
        // Add directory entries for all folders (including empty folders)
        const sortedFolders = [...folders].sort(
          (a, b) => a.logicalPath.length - b.logicalPath.length,
        );

        for (const folder of sortedFolders) {
          const rawName = sanitizeZipEntryName(
            folder.logicalPath,
            baseLogicalPath,
          );
          const uniqueDirName = getUniqueZipEntryName(
            rawName,
            usedEntryNames,
            true,
          );
          archive.append(Buffer.from(""), { name: uniqueDirName });
        }

        // Add file entries
        for (const file of files) {
          const rawName = sanitizeZipEntryName(
            file.logicalPath,
            baseLogicalPath,
          );
          const uniqueFileName = getUniqueZipEntryName(
            rawName,
            usedEntryNames,
            false,
          );
          archive.file(
            await resolveExistingOriginalPath(
              config,
              file.physicalRelativePath,
            ),
            {
              name: uniqueFileName,
            },
          );
        }

        const writeStream = fs.createWriteStream(tempPath);
        const writePipeline = pipeline(archive, writeStream);
        await Promise.all([archive.finalize(), writePipeline]);

        await new Promise<void>((resolve, reject) => {
          response.download(
            tempPath,
            zipFilename,
            (error: Error | null) => {
              if (error) reject(error);
              else resolve();
            },
          );
        });
      } finally {
        fs.promises.rm(tempPath, { force: true }).catch(() => {
          /* ignore cleanup failures */
        });
      }
    }),
  );

  return router;
}

async function generateZipFilename(
  prisma: PrismaClient,
  ownerId: string,
  folderIds: string[],
  fileIds: string[],
): Promise<string> {
  const singleFolderId = folderIds.length === 1 ? folderIds[0] : undefined;
  const singleFileId = fileIds.length === 1 ? fileIds[0] : undefined;

  if (singleFolderId && fileIds.length === 0) {
    const folder = await prisma.folder.findFirst({
      where: { id: singleFolderId, ownerId, deletedAt: null },
    });
    if (folder) {
      return `${sanitizeDownloadFilename(folder.name)}.zip`;
    }
  }

  if (singleFileId && folderIds.length === 0) {
    const file = await prisma.fileEntry.findFirst({
      where: { id: singleFileId, ownerId, deletedAt: null },
    });
    if (file) {
      return `${sanitizeDownloadFilename(file.originalName)}.zip`;
    }
  }

  // Check if all selected files & folders share the exact same parent folder
  const [directFiles, directFolders] = await Promise.all([
    fileIds.length > 0
      ? prisma.fileEntry.findMany({
          where: { ownerId, id: { in: fileIds }, deletedAt: null },
          select: { parentId: true },
        })
      : [],
    folderIds.length > 0
      ? prisma.folder.findMany({
          where: { ownerId, id: { in: folderIds }, deletedAt: null },
          select: { parentId: true },
        })
      : [],
  ]);

  const allParentIds = [
    ...directFiles.map((f) => f.parentId),
    ...directFolders.map((f) => f.parentId),
  ];
  const firstParentId = allParentIds[0] ?? null;
  const sameParent =
    allParentIds.length > 0 &&
    allParentIds.every((pid) => pid === firstParentId);

  if (sameParent && typeof firstParentId === "string") {
    const parentFolder = await prisma.folder.findFirst({
      where: { id: firstParentId, ownerId, deletedAt: null },
    });
    if (parentFolder) {
      return `${sanitizeDownloadFilename(parentFolder.name)}.zip`;
    }
  }

  const total = folderIds.length + fileIds.length;
  if (total > 0) {
    return `selection-${total}-items.zip`;
  }

  return "homevault-download.zip";
}

interface ZipContentResult {
  files: FileEntry[];
  folders: Folder[];
  baseLogicalPath: string;
}

async function collectZipContent(
  prisma: PrismaClient,
  ownerId: string,
  fileIds: string[],
  folderIds: string[],
): Promise<ZipContentResult> {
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

  const directFolders =
    folderIds.length > 0
      ? await prisma.folder.findMany({
          where: {
            ownerId,
            deletedAt: null,
            id: { in: folderIds },
          },
        })
      : [];

  const folderFiles: FileEntry[] = [];
  const childFolders: Folder[] = [];

  for (const folder of directFolders) {
    const files = await prisma.fileEntry.findMany({
      where: {
        ownerId,
        deletedAt: null,
        logicalPath: { startsWith: `${folder.logicalPath}/` },
      },
    });
    folderFiles.push(...files);

    const subFolders = await prisma.folder.findMany({
      where: {
        ownerId,
        deletedAt: null,
        logicalPath: { startsWith: `${folder.logicalPath}/` },
      },
    });
    childFolders.push(...subFolders);
  }

  const uniqueFilesMap = new Map<string, FileEntry>();
  for (const file of [...directFiles, ...folderFiles]) {
    uniqueFilesMap.set(file.id, file);
  }
  const files = [...uniqueFilesMap.values()];

  const uniqueFoldersMap = new Map<string, Folder>();
  for (const folder of [...directFolders, ...childFolders]) {
    uniqueFoldersMap.set(folder.id, folder);
  }
  const folders = [...uniqueFoldersMap.values()];

  let baseLogicalPath = "/";

  if (folderIds.length === 1 && fileIds.length === 0) {
    const selectedFolder = directFolders[0];
    if (selectedFolder) {
      const lastSlash = selectedFolder.logicalPath.lastIndexOf("/");
      baseLogicalPath =
        lastSlash > 0 ? selectedFolder.logicalPath.slice(0, lastSlash) : "/";
    }
  } else {
    const allSelectedParentIds = [
      ...directFiles.map((f) => f.parentId),
      ...directFolders.map((f) => f.parentId),
    ];
    const firstParentId = allSelectedParentIds[0] ?? null;
    const sameParent =
      allSelectedParentIds.length > 0 &&
      allSelectedParentIds.every((pid) => pid === firstParentId);

    if (sameParent && typeof firstParentId === "string") {
      const parentFolder = await prisma.folder.findFirst({
        where: { id: firstParentId, ownerId, deletedAt: null },
      });
      if (parentFolder) {
        baseLogicalPath = parentFolder.logicalPath;
      }
    }
  }

  return { files, folders, baseLogicalPath };
}

function assertZipWithinLimits(files: FileEntry[], maxBytes: number): void {
  if (files.length > MAX_ZIP_ENTRY_COUNT) {
    throw new AppError(
      413,
      "ZIP_TOO_MANY_FILES",
      `ZIP downloads are limited to ${MAX_ZIP_ENTRY_COUNT} files.`,
    );
  }

  const totalBytes = files.reduce((sum, file) => sum + file.size, 0n);
  if (totalBytes > BigInt(maxBytes)) {
    throw new AppError(
      413,
      "ZIP_TOO_LARGE",
      "Selected files exceed the configured ZIP download size limit.",
      {
        maxBytes: maxBytes.toString(),
        selectedBytes: totalBytes.toString(),
      },
    );
  }
}

function previewContentType(file: FileEntry): string {
  if (isTextFile(file)) {
    return file.extension === ".json"
      ? "application/json; charset=utf-8"
      : "text/plain; charset=utf-8";
  }

  const ext = (file.extension ?? "").toLowerCase();
  if (file.mimeType && file.mimeType !== "application/octet-stream") {
    return file.mimeType;
  }

  const extMap: Record<string, string> = {
    ".mov": "video/quicktime",
    ".mp4": "video/mp4",
    ".m4v": "video/x-m4v",
    ".webm": "video/webm",
    ".mkv": "video/x-matroska",
    ".avi": "video/x-msvideo",
    ".heic": "image/heic",
    ".heif": "image/heif",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".svg": "image/svg+xml",
    ".bmp": "image/bmp",
    ".pdf": "application/pdf",
    ".mp3": "audio/mpeg",
    ".m4a": "audio/mp4",
    ".wav": "audio/wav",
  };

  return extMap[ext] || file.mimeType || "application/octet-stream";
}

async function createHeicPreviewBuffer(filePath: string): Promise<Buffer> {
  try {
    return await sharp(filePath).rotate().jpeg({ quality: 90 }).toBuffer();
  } catch {
    try {
      const converted = await convertHeic({
        buffer: await fs.promises.readFile(filePath),
        format: "JPEG",
        quality: 0.9,
      });
      return converted instanceof ArrayBuffer
        ? Buffer.from(new Uint8Array(converted))
        : Buffer.from(converted);
    } catch {
      throw new AppError(
        422,
        "PREVIEW_CONVERSION_FAILED",
        "This HEIC or HEIF file could not be converted for preview.",
      );
    }
  }
}

function sanitizeDownloadFilename(filename: string): string {
  // Strip control characters, quotes, and path separators.
  return (
    filename
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u001F\u007F]/gu, "")
      .replace(/[/\\:*?"<>|]/gu, "_")
      .replace(/[\r\n]/gu, "_")
      .trim()
      .replace(/[\s.]+$/gu, "") || "download"
  );
}

function relativeLogicalPath(
  logicalPath: string,
  baseLogicalPath: string,
): string {
  if (baseLogicalPath === "/") {
    return logicalPath.startsWith("/") ? logicalPath.slice(1) : logicalPath;
  }

  if (logicalPath === baseLogicalPath) {
    const lastSlash = logicalPath.lastIndexOf("/");
    return lastSlash >= 0 ? logicalPath.slice(lastSlash + 1) : logicalPath;
  }

  if (logicalPath.startsWith(`${baseLogicalPath}/`)) {
    return logicalPath.slice(baseLogicalPath.length + 1);
  }

  return logicalPath.startsWith("/") ? logicalPath.slice(1) : logicalPath;
}

function sanitizeZipEntryName(
  logicalPath: string,
  baseLogicalPath: string,
): string {
  const relPath = relativeLogicalPath(logicalPath, baseLogicalPath);
  const rawSegments = relPath
    .split("/")
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 0);

  if (rawSegments.some((segment) => segment === ".." || segment === ".")) {
    throw new AppError(
      400,
      "ZIP_ENTRY_UNSAFE",
      "Selected file path cannot be added to a ZIP safely.",
    );
  }

  const segments = rawSegments.map((segment) => sanitizeZipSegment(segment));
  const safePath = segments.join("/");

  if (
    safePath.length === 0 ||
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

function sanitizeZipSegment(segment: string): string {
  return (
    segment
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u001F\u007F]/gu, "")
      .replace(/[/\\:*?"<>|]/gu, "_")
      .replace(/[\r\n]/gu, "_")
      .trim()
      .replace(/[\s.]+$/gu, "") || "item"
  );
}

function getUniqueZipEntryName(
  entryName: string,
  usedNames: Set<string>,
  isDirectory = false,
): string {
  const cleanPath = entryName.replace(/\/+$/g, "");
  const isDir = isDirectory || entryName.endsWith("/");

  const targetKey = isDir ? `${cleanPath}/` : cleanPath;
  if (!usedNames.has(targetKey)) {
    usedNames.add(targetKey);
    return targetKey;
  }

  const dotIndex = cleanPath.lastIndexOf("/");
  const filename = dotIndex >= 0 ? cleanPath.slice(dotIndex + 1) : cleanPath;
  const dirPrefix = dotIndex >= 0 ? cleanPath.slice(0, dotIndex + 1) : "";

  const extDotIndex = filename.lastIndexOf(".");
  const hasExt = !isDir && extDotIndex > 0;
  const baseName = hasExt ? filename.slice(0, extDotIndex) : filename;
  const ext = hasExt ? filename.slice(extDotIndex) : "";

  let counter = 1;
  while (counter <= 9999) {
    const candidateName = `${dirPrefix}${baseName} (${counter})${ext}`;
    const candidateKey = isDir ? `${candidateName}/` : candidateName;
    if (!usedNames.has(candidateKey)) {
      usedNames.add(candidateKey);
      return candidateKey;
    }
    counter++;
  }

  const fallbackKey = isDir ? `${cleanPath}_dup/` : `${cleanPath}_dup`;
  usedNames.add(fallbackKey);
  return fallbackKey;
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
