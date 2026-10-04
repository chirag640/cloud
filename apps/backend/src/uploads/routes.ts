import crypto from "node:crypto";
import path from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import Busboy from "busboy";
import type { FileInfo } from "busboy";
import { fileTypeFromFile } from "file-type";
import type { FileEntry, PrismaClient } from "@prisma/client";
import { Router } from "express";
import type { Request } from "express";
import { z } from "zod";
import type { AppConfig } from "../config/env.js";
import { PathSafetyError, validateUserFilename } from "../config/paths.js";
import { requireApprovedSession } from "../auth/session.js";
import { AppError } from "../http/errors.js";
import { asyncHandler } from "../http/asyncHandler.js";
import { sendSuccess } from "../http/response.js";
import {
  createInternalStorageName,
  createTempWriteStream,
  ensureParentDirectoryForTemp,
  assertSufficientDiskSpace,
  moveTempToOriginal,
  removeStoredFileIfExists,
  removeTempFileIfExists,
  resolveTempPath,
} from "../storage/fileStore.js";
import {
  assertSiblingNameAvailable,
  getUniqueSiblingName,
  getParentContext,
  joinLogicalPath,
  mapSiblingNameConstraintError,
  parseParentId,
  siblingNameKey,
} from "../files/hierarchy.js";
import type { ParentContext } from "../files/hierarchy.js";
import { serializeFile } from "../files/serializers.js";
import { scheduleThumbnailGeneration } from "../media/thumbnails.js";

const duplicateCheckSchema = z.object({
  sha256: z.string().regex(/^[a-fA-F0-9]{64}$/u),
  size: z.union([z.number().int().nonnegative(), z.string().regex(/^\d+$/u)]),
});

const uploadQuerySchema = z.object({
  parentId: z.string().optional(),
  duplicateAction: z.enum(["keep", "cancel"]).default("keep"),
  collection: z.enum(["files", "gallery"]).default("files"),
  token: z.string().optional(),
  apiKey: z.string().optional(),
  paths: z.string().optional(),
  path: z.string().optional(),
  filename: z.string().optional(),
  name: z.string().optional(),
});

interface UploadedFileResult {
  uploadId: string;
  file: FileEntry | null;
  duplicateMatches: Array<{
    id: string;
    originalName: string;
    logicalPath: string;
    size: string;
  }>;
  cancelled: boolean;
}

interface RequestByteBudget {
  maxBytes: number;
  bytesReceived: number;
}

export function uploadRoutes(prisma: PrismaClient, config: AppConfig): Router {
  const router = Router();
  const approved = requireApprovedSession(prisma, config);

  router.post(
    "/uploads/check-duplicate",
    ...approved,
    asyncHandler(async (request, response) => {
      const userId = requireUserId(request);
      const body = duplicateCheckSchema.parse(request.body);
      const matches = await findDuplicateMatches(
        prisma,
        userId,
        body.sha256.toLowerCase(),
        BigInt(body.size),
      );
      sendSuccess(response, request, {
        duplicate: matches.length > 0,
        matches,
      });
    }),
  );

  router.post(
    "/uploads",
    ...approved,
    asyncHandler(async (request, response) => {
      const userId = requireUserId(request);
      assertRequestWithinLimit(
        request.headers["content-length"],
        config.maxUploadSizeBytes,
      );
      await assertDiskSpaceForRequest(
        config,
        request.headers["content-length"],
      );
      const query = uploadQuerySchema.parse(request.query);
      const parentId = parseParentId(query.parentId);

      const contentType = (request.headers["content-type"] || "").toLowerCase();
      const isMultipart =
        contentType.includes("multipart/form-data") &&
        contentType.includes("boundary=");

      const results = isMultipart
        ? await receiveMultipartUpload(
            prisma,
            config,
            userId,
            request,
            parentId,
            query.duplicateAction,
            query.collection,
          )
        : await receiveDirectBinaryUpload(
            prisma,
            config,
            userId,
            request,
            parentId,
            query.duplicateAction,
            query.collection,
          );

      sendSuccess(
        response,
        request,
        {
          uploads: results.map((result) => ({
            uploadId: result.uploadId,
            file: result.file ? serializeFile(result.file) : null,
            duplicateMatches: result.duplicateMatches,
            cancelled: result.cancelled,
          })),
        },
        201,
      );
    }),
  );

  return router;
}

async function receiveMultipartUpload(
  prisma: PrismaClient,
  config: AppConfig,
  userId: string,
  request: Request,
  parentId: string | null,
  duplicateAction: "keep" | "cancel",
  collection: "files" | "gallery",
): Promise<UploadedFileResult[]> {
  const busboy = Busboy({
    headers: request.headers,
    preservePath: true,
    limits: {
      fileSize: config.maxUploadSizeBytes,
      files: 100,
    },
  });
  const filePromises: Array<Promise<UploadedFileResult>> = [];
  const pendingPaths: string[] = [];
  const requestByteBudget: RequestByteBudget = {
    maxBytes: config.maxUploadSizeBytes,
    bytesReceived: 0,
  };

  return new Promise<UploadedFileResult[]>((resolve, reject) => {
    let rejected = false;

    const fail = (error: unknown): void => {
      if (!rejected) {
        rejected = true;
        reject(
          error instanceof Error
            ? error
            : new Error("Multipart upload failed."),
        );
      }
    };

    busboy.on("field", (fieldName: string, value: string) => {
      if (fieldName === "paths") {
        pendingPaths.push(value);
      }
    });

    busboy.on("file", (_fieldName: string, fileStream, info: FileInfo) => {
      const promise = handleFilePart(
        prisma,
        config,
        userId,
        parentId,
        duplicateAction,
        collection,
        fileStream,
        info,
        pendingPaths.shift() ?? info.filename,
        requestByteBudget,
      ).catch((error: unknown) => {
        fileStream.resume();
        throw error;
      });
      filePromises.push(promise);
    });

    busboy.on("error", fail);
    busboy.on("filesLimit", () => {
      fail(
        new AppError(
          413,
          "TOO_MANY_FILES",
          "Too many files were uploaded at once.",
        ),
      );
    });
    busboy.on("finish", () => {
      void Promise.all(filePromises)
        .then((results) => {
          if (results.length === 0) {
            fail(
              new AppError(
                400,
                "NO_FILES_UPLOADED",
                "No files were included in the upload.",
              ),
            );
            return;
          }

          resolve(results);
        })
        .catch(fail);
    });

    request.pipe(busboy);
  });
}

async function receiveDirectBinaryUpload(
  prisma: PrismaClient,
  config: AppConfig,
  userId: string,
  request: Request,
  parentId: string | null,
  duplicateAction: "keep" | "cancel",
  collection: "files" | "gallery",
): Promise<UploadedFileResult[]> {
  const requestByteBudget: RequestByteBudget = {
    maxBytes: config.maxUploadSizeBytes,
    bytesReceived: 0,
  };

  const rawContentType = (request.headers["content-type"] || "application/octet-stream").toLowerCase();
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");

  let filename = extractFilenameFromRequest(request);
  if (!filename) {
    const isVideo = rawContentType.startsWith("video/");
    const fallbackExt = isVideo ? ".mov" : ".jpg";
    const timestamp = now.toISOString().replace(/[-:T]/g, "").slice(0, 14);
    filename = `iPhone_${timestamp}${fallbackExt}`;
  }

  const isVideo =
    rawContentType.startsWith("video/") ||
    /\.(mov|mp4|m4v|hevc)$/i.test(filename);

  let submittedPath = typeof request.query.paths === "string" ? request.query.paths : "";
  if (!submittedPath && typeof request.query.path === "string") {
    submittedPath = `${request.query.path.replace(/\/+$/, "")}/${filename}`;
  }
  if (!submittedPath) {
    if (collection === "gallery") {
      const subFolder = isVideo ? "Videos" : "Photos";
      submittedPath = `iPhone/${subFolder}/${year}-${month}/${filename}`;
    } else {
      submittedPath = filename;
    }
  }

  const info: FileInfo = {
    filename,
    mimeType: rawContentType,
    encoding: "binary",
  };

  const result = await handleFilePart(
    prisma,
    config,
    userId,
    parentId,
    duplicateAction,
    collection,
    request,
    info,
    submittedPath,
    requestByteBudget,
  );

  return [result];
}

function extractFilenameFromRequest(request: Request): string | null {
  const xFilename = request.header("x-filename") || request.header("x-file-name");
  if (xFilename && xFilename.trim().length > 0) {
    try {
      return path.basename(xFilename.trim());
    } catch {
      // ignore
    }
  }

  if (typeof request.query.filename === "string" && request.query.filename.trim().length > 0) {
    try {
      return path.basename(request.query.filename.trim());
    } catch {
      // ignore
    }
  }

  if (typeof request.query.name === "string" && request.query.name.trim().length > 0) {
    try {
      return path.basename(request.query.name.trim());
    } catch {
      // ignore
    }
  }

  const disposition = request.header("content-disposition");
  if (disposition) {
    const match = /filename\*?=['"]?(?:UTF-\d['"]*)?([^;\r\n"']*)['"]?/i.exec(disposition);
    if (match && match[1]) {
      try {
        return path.basename(decodeURIComponent(match[1]));
      } catch {
        return path.basename(match[1]);
      }
    }
  }

  return null;
}

async function handleFilePart(
  prisma: PrismaClient,
  config: AppConfig,
  userId: string,
  parentId: string | null,
  duplicateAction: "keep" | "cancel",
  collection: "files" | "gallery",
  fileStream: NodeJS.ReadableStream,
  info: FileInfo,
  submittedPath: string,
  requestByteBudget: RequestByteBudget,
): Promise<UploadedFileResult> {
  const uploadPath = uploadPathParts(submittedPath);
  const originalName = uploadPath.at(-1);
  if (!originalName) {
    throw new PathSafetyError("Filename length is invalid.");
  }
  const parent = await getOrCreateUploadParent(
    prisma,
    userId,
    parentId,
    uploadPath.slice(0, -1),
  );
  const upload = await prisma.upload.create({
    data: {
      userId,
      parentId: parent.parentId,
      originalName,
      tempRelativePath: `uploads/${crypto.randomUUID()}.partial`,
      status: "receiving",
    },
  });
  let finalRelativePath: string | null = null;

  try {
    await ensureParentDirectoryForTemp(config, upload.tempRelativePath);
    const { bytesReceived, sha256 } = await writeUploadToTemp(
      config,
      upload.tempRelativePath,
      fileStream,
      config.maxUploadSizeBytes,
      requestByteBudget,
    );
    const duplicateMatches = await findDuplicateMatches(
      prisma,
      userId,
      sha256,
      BigInt(bytesReceived),
    );

    if (duplicateMatches.length > 0 && duplicateAction === "cancel") {
      await removeTempFileIfExists(config, upload.tempRelativePath);
      await prisma.upload.update({
        where: { id: upload.id },
        data: {
          status: "cancelled",
          bytesReceived,
          sha256,
          duplicateFileId: firstDuplicateId(duplicateMatches),
          cancelledAt: new Date(),
        },
      });
      return {
        uploadId: upload.id,
        file: null,
        duplicateMatches,
        cancelled: true,
      };
    }

    let finalName = originalName;
    if (duplicateAction === "keep") {
      finalName = await getUniqueSiblingName(
        prisma,
        userId,
        parent.parentId,
        originalName,
      );
    } else {
      try {
        await assertSiblingNameAvailable(
          prisma,
          userId,
          parent.parentId,
          originalName,
        );
      } catch (error) {
        if (duplicateAction === "cancel") {
          await removeTempFileIfExists(config, upload.tempRelativePath);
          await prisma.upload.update({
            where: { id: upload.id },
            data: {
              status: "cancelled",
              bytesReceived,
              sha256,
              cancelledAt: new Date(),
            },
          });
          return {
            uploadId: upload.id,
            file: null,
            duplicateMatches: [],
            cancelled: true,
          };
        }
        throw error;
      }
    }

    const detected = await fileTypeFromFile(
      resolveTempPath(config, upload.tempRelativePath),
    );
    let mimeType = detected?.mime ?? sanitizeMimeType(info.mimeType);
    let extension = detected?.ext
      ? `.${detected.ext}`
      : normalizedExtension(finalName);

    // If filename has an autogenerated iPhone fallback name (like iPhone_...jpg) but detected is a video or another format
    if (finalName.startsWith("iPhone_") && detected?.ext) {
      const correctExt = `.${detected.ext}`;
      if (extension !== correctExt) {
        extension = correctExt;
        finalName = finalName.replace(/\.[^.]+$/, "") + correctExt;
      }
    }

    // Infer mimeType from extension if undetected or octet-stream
    if (!detected && (!mimeType || mimeType === "application/octet-stream")) {
      const ext = (extension || "").toLowerCase();
      const extMimeMap: Record<string, string> = {
        ".mov": "video/quicktime",
        ".mp4": "video/mp4",
        ".m4v": "video/x-m4v",
        ".webm": "video/webm",
        ".mkv": "video/x-matroska",
        ".avi": "video/x-msvideo",
        ".hevc": "video/mp4",
        ".heic": "image/heic",
        ".heif": "image/heif",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".png": "image/png",
        ".webp": "image/webp",
        ".gif": "image/gif",
        ".svg": "image/svg+xml",
        ".pdf": "application/pdf",
        ".mp3": "audio/mpeg",
        ".m4a": "audio/mp4",
        ".wav": "audio/wav",
      };
      if (extMimeMap[ext]) {
        mimeType = extMimeMap[ext];
      }
    }

    let finalCollection = collection;
    if (finalCollection === "gallery" && !isGalleryUpload(mimeType, extension)) {
      finalCollection = "files";
    }
    const internal = createInternalStorageName(finalName);
    const persistedRelativePath = internal.physicalRelativePath;
    finalRelativePath = persistedRelativePath;
    await moveTempToOriginal(
      config,
      upload.tempRelativePath,
      persistedRelativePath,
    );

    const created = await prisma.$transaction(async (transaction) => {
      const file = await transaction.fileEntry.create({
        data: {
          internalName: internal.internalName,
          originalName: finalName,
          nameKey: siblingNameKey(finalName),
          logicalPath: joinLogicalPath(parent.parentPath, finalName),
          physicalRelativePath: persistedRelativePath,
          mimeType,
          extension,
          size: BigInt(bytesReceived),
          sha256,
          parentId: parent.parentId,
          ownerId: userId,
          collection: finalCollection,
          thumbnailStatus: mimeType.startsWith("image/")
            ? "pending"
            : "not_applicable",
        },
      });

      await transaction.upload.update({
        where: { id: upload.id },
        data: {
          status: "completed",
          bytesReceived,
          sha256,
          duplicateFileId: firstDuplicateId(duplicateMatches),
          completedAt: new Date(),
        },
      });

      return file;
    });

    if (created.thumbnailStatus === "pending") {
      scheduleThumbnailGeneration(prisma, config, created.id);
    }

    return {
      uploadId: upload.id,
      file: created,
      duplicateMatches,
      cancelled: false,
    };
  } catch (error) {
    await removeTempFileIfExists(config, upload.tempRelativePath);

    if (finalRelativePath) {
      await removeStoredFileIfExists(config, finalRelativePath);
    }

    const mappedError = mapSiblingNameConstraintError(error);

    await prisma.upload.update({
      where: { id: upload.id },
      data: {
        status: "failed",
        errorCode:
          mappedError instanceof AppError ? mappedError.code : "UPLOAD_FAILED",
      },
    });
    throw mappedError;
  }
}

async function getOrCreateUploadParent(
  prisma: PrismaClient,
  ownerId: string,
  rootParentId: string | null,
  folderNames: string[],
): Promise<ParentContext> {
  let parent = await getParentContext(prisma, ownerId, rootParentId);

  for (const name of folderNames) {
    const key = siblingNameKey(name);
    const existing = await prisma.folder.findFirst({
      where: {
        ownerId,
        parentId: parent.parentId,
        deletedAt: null,
        nameKey: key,
      },
      select: { id: true, logicalPath: true },
    });

    if (existing) {
      parent = { parentId: existing.id, parentPath: existing.logicalPath };
      continue;
    }

    await assertSiblingNameAvailable(prisma, ownerId, parent.parentId, name);
    const folder = await prisma.folder.create({
      data: {
        name,
        nameKey: key,
        logicalPath: joinLogicalPath(parent.parentPath, name),
        parentId: parent.parentId,
        ownerId,
      },
    });
    parent = { parentId: folder.id, parentPath: folder.logicalPath };
  }

  return parent;
}

function uploadPathParts(filename: string): string[] {
  if (/^(?:[A-Za-z]:|[\\/])/u.test(filename)) {
    throw new PathSafetyError("Absolute and UNC paths are not allowed.");
  }

  const parts = filename.split(/[\\/]+/u);
  if (parts.some((part) => part.length === 0)) {
    throw new PathSafetyError("Upload path contains an empty segment.");
  }

  return parts.map(validateUserFilename);
}

function isGalleryUpload(mimeType: string, extension: string | null): boolean {
  const ext = (extension || "").toLowerCase();
  const mime = (mimeType || "").toLowerCase();
  return (
    mime.startsWith("image/") ||
    mime.startsWith("video/") ||
    mime.startsWith("audio/") ||
    [
      ".heic",
      ".heif",
      ".mov",
      ".mp4",
      ".m4v",
      ".hevc",
      ".avi",
      ".mkv",
      ".webm",
      ".flv",
      ".wmv",
      ".3gp",
      ".ts",
      ".mts",
      ".m2ts",
      ".vob",
      ".ogv",
      ".jpg",
      ".jpeg",
      ".png",
      ".gif",
      ".webp",
      ".bmp",
      ".tiff",
      ".tif",
      ".svg",
      ".raw",
      ".dng",
      ".cr2",
      ".nef",
    ].includes(ext)
  );
}

async function writeUploadToTemp(
  config: AppConfig,
  tempRelativePath: string,
  fileStream: NodeJS.ReadableStream,
  maxBytes: number,
  requestByteBudget: RequestByteBudget,
): Promise<{ bytesReceived: number; sha256: string }> {
  const hash = crypto.createHash("sha256");
  let bytesReceived = 0;
  const counter = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      bytesReceived += chunk.length;
      requestByteBudget.bytesReceived += chunk.length;

      if (bytesReceived > maxBytes) {
        callback(
          new AppError(
            413,
            "UPLOAD_TOO_LARGE",
            "Uploaded file exceeds the configured size limit.",
          ),
        );
        return;
      }

      if (requestByteBudget.bytesReceived > requestByteBudget.maxBytes) {
        callback(
          new AppError(
            413,
            "UPLOAD_REQUEST_TOO_LARGE",
            "Upload request exceeds the configured size limit.",
          ),
        );
        return;
      }

      hash.update(chunk);
      callback(null, chunk);
    },
  });

  await pipeline(
    fileStream,
    counter,
    createTempWriteStream(config, tempRelativePath),
  );
  return {
    bytesReceived,
    sha256: hash.digest("hex"),
  };
}

async function findDuplicateMatches(
  prisma: PrismaClient,
  ownerId: string,
  sha256: string,
  size: bigint,
): Promise<
  Array<{ id: string; originalName: string; logicalPath: string; size: string }>
> {
  const matches = await prisma.fileEntry.findMany({
    where: {
      ownerId,
      sha256: sha256.toLowerCase(),
      size,
      deletedAt: null,
    },
    select: {
      id: true,
      originalName: true,
      logicalPath: true,
      size: true,
    },
  });

  return matches.map((match) => ({
    id: match.id,
    originalName: match.originalName,
    logicalPath: match.logicalPath,
    size: match.size.toString(),
  }));
}

function assertRequestWithinLimit(
  contentLength: string | string[] | undefined,
  maxBytes: number,
): void {
  if (typeof contentLength !== "string") {
    return;
  }

  const parsed = Number(contentLength);
  if (Number.isFinite(parsed) && parsed > maxBytes) {
    throw new AppError(
      413,
      "UPLOAD_TOO_LARGE",
      "Upload request exceeds the configured size limit.",
    );
  }
}

async function assertDiskSpaceForRequest(
  config: AppConfig,
  contentLength: string | string[] | undefined,
): Promise<void> {
  if (typeof contentLength !== "string") {
    return;
  }

  const parsed = Number(contentLength);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return;
  }

  try {
    await assertSufficientDiskSpace(config.tempDir, BigInt(Math.ceil(parsed)));
  } catch {
    throw new AppError(
      507,
      "INSUFFICIENT_STORAGE",
      "There is not enough free disk space for this upload.",
    );
  }
}

function sanitizeMimeType(value: string | undefined): string {
  if (!value || !/^[A-Za-z0-9.+-]+\/[A-Za-z0-9.+-]+$/u.test(value)) {
    return "application/octet-stream";
  }

  return value.toLowerCase();
}

function normalizedExtension(filename: string): string | null {
  const extension = path.extname(filename);
  return extension ? extension.toLowerCase() : null;
}

function firstDuplicateId(matches: Array<{ id: string }>): string | null {
  return matches[0]?.id ?? null;
}

function requireUserId(request: Express.Request): string {
  const user = request.homevault?.user;

  if (!user) {
    throw new AppError(401, "AUTH_REQUIRED", "Authentication is required.");
  }

  return user.id;
}
