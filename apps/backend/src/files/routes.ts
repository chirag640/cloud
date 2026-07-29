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
