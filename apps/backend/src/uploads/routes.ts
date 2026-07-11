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
import { validateUserFilename } from "../config/paths.js";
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
  getParentContext,
  joinLogicalPath,
  parseParentId,
} from "../files/hierarchy.js";
import { serializeFile } from "../files/serializers.js";
import { scheduleThumbnailGeneration } from "../media/thumbnails.js";

const duplicateCheckSchema = z.object({
  sha256: z.string().regex(/^[a-fA-F0-9]{64}$/u),
  size: z.union([z.number().int().nonnegative(), z.string().regex(/^\d+$/u)]),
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
      assertMultipart(request.headers["content-type"]);
      assertRequestWithinLimit(
        request.headers["content-length"],
        config.maxUploadSizeBytes,
      );
      await assertDiskSpaceForRequest(
        config,
        request.headers["content-length"],
      );
      const parentId = parseParentId(request.query.parentId);
      const duplicateAction =
        request.query.duplicateAction === "cancel" ? "cancel" : "keep";
      const results = await receiveMultipartUpload(
        prisma,
        config,
        userId,
        request,
        parentId,
        duplicateAction,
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
): Promise<UploadedFileResult[]> {
  const busboy = Busboy({
    headers: request.headers,
    limits: {
      fileSize: config.maxUploadSizeBytes,
      files: 100,
    },
  });
  const filePromises: Array<Promise<UploadedFileResult>> = [];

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

    busboy.on("file", (_fieldName: string, fileStream, info: FileInfo) => {
      const promise = handleFilePart(
        prisma,
        config,
        userId,
        parentId,
        duplicateAction,
        fileStream,
        info,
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

async function handleFilePart(
  prisma: PrismaClient,
  config: AppConfig,
  userId: string,
  parentId: string | null,
  duplicateAction: "keep" | "cancel",
  fileStream: NodeJS.ReadableStream,
  info: FileInfo,
): Promise<UploadedFileResult> {
  const originalName = validateUserFilename(path.basename(info.filename));
  const parent = await getParentContext(prisma, userId, parentId);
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

    await assertSiblingNameAvailable(
      prisma,
      userId,
      parent.parentId,
      originalName,
    );
    const detected = await fileTypeFromFile(
      resolveTempPath(config, upload.tempRelativePath),
    );
    const internal = createInternalStorageName(originalName);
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
          originalName,
          logicalPath: joinLogicalPath(parent.parentPath, originalName),
          physicalRelativePath: persistedRelativePath,
          mimeType: detected?.mime ?? sanitizeMimeType(info.mimeType),
          extension: detected?.ext
            ? `.${detected.ext}`
            : normalizedExtension(originalName),
          size: BigInt(bytesReceived),
          sha256,
          parentId: parent.parentId,
          ownerId: userId,
          thumbnailStatus: detected?.mime.startsWith("image/")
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

    await prisma.upload.update({
      where: { id: upload.id },
      data: {
        status: "failed",
        errorCode: error instanceof AppError ? error.code : "UPLOAD_FAILED",
      },
    });
    throw error;
  }
}

async function writeUploadToTemp(
  config: AppConfig,
  tempRelativePath: string,
  fileStream: NodeJS.ReadableStream,
  maxBytes: number,
): Promise<{ bytesReceived: number; sha256: string }> {
  const hash = crypto.createHash("sha256");
  let bytesReceived = 0;
  const counter = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      bytesReceived += chunk.length;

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

function assertMultipart(contentType: string | string[] | undefined): void {
  if (
    typeof contentType !== "string" ||
    !contentType.toLowerCase().includes("multipart/form-data")
  ) {
    throw new AppError(
      415,
      "MULTIPART_REQUIRED",
      "Uploads must use multipart/form-data.",
    );
  }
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
