import { Router } from "express";
import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import type { AppConfig } from "../config/env.js";
import { requireApprovedSession } from "../auth/session.js";
import { asyncHandler } from "../http/asyncHandler.js";
import { AppError } from "../http/errors.js";
import { sendSuccess } from "../http/response.js";
import {
  addFavorite,
  listFavorites,
  removeFavorite,
} from "./favoritesService.js";
import {
  copyFile,
  getFileOrThrow,
  listFolderContents,
  moveFile,
  renameFile,
  searchFilesAndFolders,
} from "./fileService.js";
import {
  copyFolder,
  createFolder,
  moveFolder,
  renameFolder,
} from "./folderService.js";
import { getFolderStatsMap } from "./folderStats.js";
import {
  getFolderBreadcrumbs,
  getFolderOrThrow,
  parseParentId,
} from "./hierarchy.js";
import { serializeFile, serializeFolder } from "./serializers.js";
import {
  deleteFileToRecycle,
  deleteFolderToRecycle,
} from "../recycle/recycleService.js";

const listQuerySchema = z.object({
  parentId: z.string().optional(),
  search: z.string().optional(),
  fileType: z.string().optional(),
  collection: z.enum(["files", "gallery"]).optional(),
  sortBy: z.enum(["name", "size", "type", "date"]).default("name"),
  direction: z.enum(["asc", "desc"]).default("asc"),
});

const createFolderSchema = z.object({
  name: z.string().min(1).max(255),
  parentId: z.string().nullable().optional(),
});

const renameSchema = z.object({
  name: z.string().min(1).max(255),
});

const moveSchema = z.object({
  targetParentId: z.string().nullable().optional(),
});

const copySchema = z.object({
  targetParentId: z.string().nullable().optional(),
  name: z.string().min(1).max(255).optional(),
});

const favoriteSchema = z.object({
  fileId: z.string().optional(),
  folderId: z.string().optional(),
});

const searchSchema = z.object({
  q: z.string().min(1),
  collection: z.enum(["files", "gallery"]).optional(),
});

const checkUnuploadedSchema = z.object({
  filenames: z.array(z.string().min(1).max(500)).max(5000).optional(),
  files: z
    .array(
      z.object({
        name: z.string().min(1).max(500),
        size: z.number().int().nonnegative().optional(),
      }),
    )
    .max(5000)
    .optional(),
});

export function fileAndFolderRoutes(
  prisma: PrismaClient,
  config: AppConfig,
): Router {
  const router = Router();
  const approved = requireApprovedSession(prisma, config);

  router.get(
    "/files",
    ...approved,
    asyncHandler(async (request, response) => {
      const user = requireUserId(request);
      const query = listQuerySchema.parse(request.query);
      const options = {
        parentId: parseParentId(query.parentId),
        sortBy: query.sortBy,
        direction: query.direction,
      };

      const [contents, breadcrumbs] = await Promise.all([
        listFolderContents(prisma, user.id, {
          ...options,
          ...(query.search ? { search: query.search } : {}),
          ...(query.fileType ? { fileType: query.fileType } : {}),
          ...(query.collection ? { collection: query.collection } : {}),
        }),
        getFolderBreadcrumbs(prisma, user.id, options.parentId),
      ]);
      const folderStats = await getFolderStatsMap(
        prisma,
        user.id,
        contents.folders,
      );

      sendSuccess(response, request, {
        breadcrumbs,
        folders: contents.folders.map((folder) =>
          serializeFolder(folder, folderStats.get(folder.id)),
        ),
        files: contents.files.map(serializeFile),
      });
    }),
  );

  router.get(
    "/files/insights",
    ...approved,
    asyncHandler(async (request, response) => {
      const user = requireUserId(request);
      const files = await prisma.fileEntry.findMany({
        where: { ownerId: user.id, deletedAt: null },
        orderBy: { size: "desc" },
      });
      const folderCount = await prisma.folder.count({
        where: { ownerId: user.id, deletedAt: null },
      });

      let totalBytes = 0n;
      const categories = {
        photos: { count: 0, bytes: 0n },
        videos: { count: 0, bytes: 0n },
        audio: { count: 0, bytes: 0n },
        documents: { count: 0, bytes: 0n },
        archives: { count: 0, bytes: 0n },
        other: { count: 0, bytes: 0n },
      };

      const shaMap = new Map<string, typeof files>();

      for (const f of files) {
        totalBytes += f.size;
        const ext = (f.extension ?? "").toLowerCase();
        const mime = f.mimeType.toLowerCase();

        if (
          mime.startsWith("image/") ||
          [".heic", ".heif", ".raw", ".dng"].includes(ext)
        ) {
          categories.photos.count += 1;
          categories.photos.bytes += f.size;
        } else if (
          mime.startsWith("video/") ||
          [".mov", ".mp4", ".mkv", ".avi", ".webm"].includes(ext)
        ) {
          categories.videos.count += 1;
          categories.videos.bytes += f.size;
        } else if (
          mime.startsWith("audio/") ||
          [".mp3", ".m4a", ".wav", ".flac", ".aac", ".ogg"].includes(ext)
        ) {
          categories.audio.count += 1;
          categories.audio.bytes += f.size;
        } else if (
          mime.includes("pdf") ||
          mime.startsWith("text/") ||
          [
            ".pdf",
            ".doc",
            ".docx",
            ".xls",
            ".xlsx",
            ".ppt",
            ".pptx",
            ".txt",
            ".md",
            ".json",
            ".csv",
          ].includes(ext)
        ) {
          categories.documents.count += 1;
          categories.documents.bytes += f.size;
        } else if (
          [".zip", ".tar", ".gz", ".7z", ".rar", ".bz2"].includes(ext)
        ) {
          categories.archives.count += 1;
          categories.archives.bytes += f.size;
        } else {
          categories.other.count += 1;
          categories.other.bytes += f.size;
        }

        if (!shaMap.has(f.sha256)) {
          shaMap.set(f.sha256, []);
        }
        shaMap.get(f.sha256)!.push(f);
      }

      let duplicateGroupsCount = 0;
      let duplicateFilesCount = 0;
      let reclaimableBytes = 0n;

      for (const list of shaMap.values()) {
        if (list.length > 1 && list[0]) {
          duplicateGroupsCount += 1;
          duplicateFilesCount += list.length - 1;
          reclaimableBytes += BigInt(list.length - 1) * list[0].size;
        }
      }

      sendSuccess(response, request, {
        totalFiles: files.length,
        totalFolders: folderCount,
        totalBytes: totalBytes.toString(),
        categories: {
          photos: {
            count: categories.photos.count,
            bytes: categories.photos.bytes.toString(),
          },
          videos: {
            count: categories.videos.count,
            bytes: categories.videos.bytes.toString(),
          },
          audio: {
            count: categories.audio.count,
            bytes: categories.audio.bytes.toString(),
          },
          documents: {
            count: categories.documents.count,
            bytes: categories.documents.bytes.toString(),
          },
          archives: {
            count: categories.archives.count,
            bytes: categories.archives.bytes.toString(),
          },
          other: {
            count: categories.other.count,
            bytes: categories.other.bytes.toString(),
          },
        },
        duplicates: {
          duplicateGroupsCount,
          duplicateFilesCount,
          reclaimableBytes: reclaimableBytes.toString(),
        },
        largestFiles: files.slice(0, 10).map(serializeFile),
      });
    }),
  );

  router.get(
    "/files/duplicates",
    ...approved,
    asyncHandler(async (request, response) => {
      const user = requireUserId(request);
      const files = await prisma.fileEntry.findMany({
        where: { ownerId: user.id, deletedAt: null },
        orderBy: { createdAt: "asc" },
      });

      const shaMap = new Map<string, typeof files>();
      for (const f of files) {
        if (!shaMap.has(f.sha256)) shaMap.set(f.sha256, []);
        shaMap.get(f.sha256)!.push(f);
      }

      const groups: Array<{
        sha256: string;
        size: string;
        count: number;
        reclaimableBytes: string;
        files: Array<ReturnType<typeof serializeFile>>;
      }> = [];

      let totalDuplicateFiles = 0;
      let totalReclaimableBytes = 0n;

      for (const [sha256, list] of shaMap.entries()) {
        const first = list[0];
        if (list.length > 1 && first) {
          const extraCount = list.length - 1;
          const groupReclaimable = BigInt(extraCount) * first.size;
          totalDuplicateFiles += extraCount;
          totalReclaimableBytes += groupReclaimable;

          groups.push({
            sha256,
            size: first.size.toString(),
            count: list.length,
            reclaimableBytes: groupReclaimable.toString(),
            files: list.map(serializeFile),
          });
        }
      }

      sendSuccess(response, request, {
        groups,
        totalDuplicateFiles,
        totalReclaimableBytes: totalReclaimableBytes.toString(),
      });
    }),
  );

  router.post(
    "/files/duplicates/clean",
    ...approved,
    asyncHandler(async (request, response) => {
      const user = requireUserId(request);
      const cleanSchema = z.object({
        keep: z.enum(["oldest", "newest"]).default("oldest"),
      });
      const body = cleanSchema.parse(request.body ?? {});

      const files = await prisma.fileEntry.findMany({
        where: { ownerId: user.id, deletedAt: null },
        orderBy: { createdAt: body.keep === "oldest" ? "asc" : "desc" },
      });

      const shaMap = new Map<string, typeof files>();
      for (const f of files) {
        if (!shaMap.has(f.sha256)) shaMap.set(f.sha256, []);
        shaMap.get(f.sha256)!.push(f);
      }

      let cleanedCount = 0;
      let bytesReclaimed = 0n;

      for (const list of shaMap.values()) {
        if (list.length > 1) {
          const toDelete = list.slice(1);
          for (const item of toDelete) {
            await deleteFileToRecycle(prisma, config, user.id, item.id);
            cleanedCount += 1;
            bytesReclaimed += item.size;
          }
        }
      }

      sendSuccess(response, request, {
        cleanedCount,
        bytesReclaimed: bytesReclaimed.toString(),
      });
    }),
  );

  router.get(
    "/files/iphone-backups",
    ...approved,
    asyncHandler(async (request, response) => {
      const user = requireUserId(request);
      const files = await prisma.fileEntry.findMany({
        where: {
          ownerId: user.id,
          deletedAt: null,
          OR: [
            { logicalPath: { startsWith: "/iPhone" } },
            { logicalPath: { startsWith: "iPhone" } },
            { logicalPath: { contains: "/iPhone/" } },
          ],
        },
        orderBy: { createdAt: "desc" },
      });

      let totalPhotoBytes = 0n;
      let totalVideoBytes = 0n;
      let photoCount = 0;
      let videoCount = 0;

      for (const f of files) {
        const mime = f.mimeType.toLowerCase();
        const ext = (f.extension ?? "").toLowerCase();
        if (
          mime.startsWith("video/") ||
          [
            ".mov",
            ".mp4",
            ".m4v",
            ".hevc",
            ".webm",
            ".mkv",
            ".avi",
            ".flv",
            ".wmv",
            ".3gp",
            ".ts",
            ".mts",
            ".m2ts",
          ].includes(ext)
        ) {
          videoCount += 1;
          totalVideoBytes += f.size;
        } else {
          photoCount += 1;
          totalPhotoBytes += f.size;
        }
      }

      sendSuccess(response, request, {
        totalFiles: files.length,
        totalBytes: (totalPhotoBytes + totalVideoBytes).toString(),
        photoCount,
        totalPhotoBytes: totalPhotoBytes.toString(),
        videoCount,
        totalVideoBytes: totalVideoBytes.toString(),
        files: files.map(serializeFile),
      });
    }),
  );

  router.get(
    "/files/iphone-backups/manifest",
    ...approved,
    asyncHandler(async (request, response) => {
      const user = requireUserId(request);
      const files = await prisma.fileEntry.findMany({
        where: {
          ownerId: user.id,
          deletedAt: null,
          OR: [
            { logicalPath: { startsWith: "/iPhone" } },
            { logicalPath: { startsWith: "iPhone" } },
            { logicalPath: { contains: "/iPhone/" } },
            { collection: "gallery" },
          ],
        },
        select: {
          id: true,
          originalName: true,
          size: true,
          sha256: true,
          logicalPath: true,
          createdAt: true,
        },
        orderBy: { createdAt: "desc" },
      });

      sendSuccess(response, request, {
        total: files.length,
        filenames: files.map((f) => f.originalName),
        files: files.map((f) => ({
          id: f.id,
          name: f.originalName,
          size: f.size.toString(),
          sha256: f.sha256,
          logicalPath: f.logicalPath,
          createdAt: f.createdAt.toISOString(),
        })),
      });
    }),
  );

  router.post(
    "/files/iphone-backups/check-unuploaded",
    ...approved,
    asyncHandler(async (request, response) => {
      const user = requireUserId(request);
      const body = checkUnuploadedSchema.parse(request.body);

      const candidateNames = Array.from(
        new Set([
          ...(body.filenames ?? []),
          ...(body.files?.map((f) => f.name) ?? []),
        ]),
      );

      if (candidateNames.length === 0) {
        sendSuccess(response, request, {
          backedUpNames: [],
          unuploadedNames: [],
          summary: {
            totalChecked: 0,
            alreadyBackedUp: 0,
            pendingUpload: 0,
          },
        });
        return;
      }

      const existingFiles = await prisma.fileEntry.findMany({
        where: {
          ownerId: user.id,
          deletedAt: null,
          originalName: { in: candidateNames },
          OR: [
            { logicalPath: { startsWith: "/iPhone" } },
            { logicalPath: { startsWith: "iPhone" } },
            { logicalPath: { contains: "/iPhone/" } },
            { collection: "gallery" },
          ],
        },
        select: {
          originalName: true,
        },
      });

      const existingNameSet = new Set(
        existingFiles.map((f) => f.originalName.toLowerCase()),
      );
      const backedUpNames: string[] = [];
      const unuploadedNames: string[] = [];

      for (const name of candidateNames) {
        if (existingNameSet.has(name.toLowerCase())) {
          backedUpNames.push(name);
        } else {
          unuploadedNames.push(name);
        }
      }

      sendSuccess(response, request, {
        backedUpNames,
        unuploadedNames,
        summary: {
          totalChecked: candidateNames.length,
          alreadyBackedUp: backedUpNames.length,
          pendingUpload: unuploadedNames.length,
        },
      });
    }),
  );

  router.get(
    "/files/:id",
    ...approved,
    asyncHandler(async (request, response) => {
      const user = requireUserId(request);
      const file = await getFileOrThrow(
        prisma,
        user.id,
        requireParam(request.params.id),
      );
      sendSuccess(response, request, { file: serializeFile(file) });
    }),
  );

  router.patch(
    "/files/:id",
    ...approved,
    asyncHandler(async (request, response) => {
      const user = requireUserId(request);
      const body = renameSchema.parse(request.body);
      const file = await renameFile(
        prisma,
        user.id,
        requireParam(request.params.id),
        body.name,
      );
      sendSuccess(response, request, { file: serializeFile(file) });
    }),
  );

  router.post(
    "/files/:id/move",
    ...approved,
    asyncHandler(async (request, response) => {
      const user = requireUserId(request);
      const body = moveSchema.parse(request.body);
      const file = await moveFile(
        prisma,
        user.id,
        requireParam(request.params.id),
        parseParentId(body.targetParentId),
      );
      sendSuccess(response, request, { file: serializeFile(file) });
    }),
  );

  router.post(
    "/files/:id/copy",
    ...approved,
    asyncHandler(async (request, response) => {
      const user = requireUserId(request);
      const body = copySchema.parse(request.body);
      const file = await copyFile(
        prisma,
        config,
        user.id,
        requireParam(request.params.id),
        parseParentId(body.targetParentId),
        body.name,
      );
      sendSuccess(response, request, { file: serializeFile(file) }, 201);
    }),
  );

  router.delete(
    "/files/:id",
    ...approved,
    asyncHandler(async (request, response) => {
      const user = requireUserId(request);
      const file = await deleteFileToRecycle(
        prisma,
        config,
        user.id,
        requireParam(request.params.id),
      );
      sendSuccess(response, request, { file: serializeFile(file) });
    }),
  );

  router.post(
    "/folders",
    ...approved,
    asyncHandler(async (request, response) => {
      const user = requireUserId(request);
      const body = createFolderSchema.parse(request.body);
      const folder = await createFolder(
        prisma,
        user.id,
        parseParentId(body.parentId),
        body.name,
      );
      sendSuccess(response, request, { folder: serializeFolder(folder) }, 201);
    }),
  );

  router.get(
    "/folders/:id",
    ...approved,
    asyncHandler(async (request, response) => {
      const user = requireUserId(request);
      const folder = await getFolderOrThrow(
        prisma,
        user.id,
        requireParam(request.params.id),
      );
      const folderStats = await getFolderStatsMap(prisma, user.id, [folder]);
      sendSuccess(response, request, {
        folder: serializeFolder(folder, folderStats.get(folder.id)),
      });
    }),
  );

  router.patch(
    "/folders/:id",
    ...approved,
    asyncHandler(async (request, response) => {
      const user = requireUserId(request);
      const body = renameSchema.parse(request.body);
      const folder = await renameFolder(
        prisma,
        user.id,
        requireParam(request.params.id),
        body.name,
      );
      sendSuccess(response, request, { folder: serializeFolder(folder) });
    }),
  );

  router.post(
    "/folders/:id/move",
    ...approved,
    asyncHandler(async (request, response) => {
      const user = requireUserId(request);
      const body = moveSchema.parse(request.body);
      const folder = await moveFolder(
        prisma,
        user.id,
        requireParam(request.params.id),
        parseParentId(body.targetParentId),
      );
      sendSuccess(response, request, { folder: serializeFolder(folder) });
    }),
  );

  router.post(
    "/folders/:id/copy",
    ...approved,
    asyncHandler(async (request, response) => {
      const user = requireUserId(request);
      const body = copySchema.parse(request.body);
      const folder = await copyFolder(
        prisma,
        config,
        user.id,
        requireParam(request.params.id),
        parseParentId(body.targetParentId),
        body.name,
      );
      sendSuccess(response, request, { folder: serializeFolder(folder) }, 201);
    }),
  );

  router.delete(
    "/folders/:id",
    ...approved,
    asyncHandler(async (request, response) => {
      const user = requireUserId(request);
      const folder = await deleteFolderToRecycle(
        prisma,
        config,
        user.id,
        requireParam(request.params.id),
      );
      sendSuccess(response, request, { folder: serializeFolder(folder) });
    }),
  );

  router.get(
    "/search",
    ...approved,
    asyncHandler(async (request, response) => {
      const user = requireUserId(request);
      const query = searchSchema.parse(request.query);
      const results = await searchFilesAndFolders(prisma, user.id, query.q, {
        ...(query.collection ? { collection: query.collection } : {}),
      });
      sendSuccess(response, request, {
        folders: results.folders.map((folder) => serializeFolder(folder)),
        files: results.files.map(serializeFile),
      });
    }),
  );

  router.get(
    "/favorites",
    ...approved,
    asyncHandler(async (request, response) => {
      const user = requireUserId(request);
      sendSuccess(response, request, {
        favorites: await listFavorites(prisma, user.id),
      });
    }),
  );

  router.post(
    "/favorites",
    ...approved,
    asyncHandler(async (request, response) => {
      const user = requireUserId(request);
      const body = favoriteSchema.parse(request.body);
      const favorite = await addFavorite(prisma, user.id, body);
      sendSuccess(response, request, { favorite }, 201);
    }),
  );

  router.delete(
    "/favorites/:id",
    ...approved,
    asyncHandler(async (request, response) => {
      const user = requireUserId(request);
      await removeFavorite(prisma, user.id, requireParam(request.params.id));
      sendSuccess(response, request, { removed: true });
    }),
  );

  return router;
}

function requireUserId(request: Express.Request): { id: string } {
  const user = request.homevault?.user;

  if (!user) {
    throw new AppError(401, "AUTH_REQUIRED", "Authentication is required.");
  }

  return { id: user.id };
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
