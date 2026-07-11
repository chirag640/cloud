import { Router } from "express";
import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import type { AppConfig } from "../config/env.js";
import { requireApprovedSession } from "../auth/session.js";
import { AppError } from "../http/errors.js";
import { asyncHandler } from "../http/asyncHandler.js";
import { sendSuccess } from "../http/response.js";
import { serializeFile, serializeFolder } from "../files/serializers.js";
import {
  emptyRecycleBin,
  listRecycleBin,
  permanentlyDeleteFile,
  permanentlyDeleteFolder,
  restoreFileFromRecycle,
  restoreFolderFromRecycle,
} from "./recycleService.js";

const itemTypeSchema = z.enum(["file", "folder"]);
const restoreSchema = z.object({
  type: itemTypeSchema,
  targetParentId: z.string().nullable().optional(),
});

export function recycleRoutes(prisma: PrismaClient, config: AppConfig): Router {
  const router = Router();
  const approved = requireApprovedSession(prisma, config);

  router.get(
    "/recycle-bin",
    ...approved,
    asyncHandler(async (request, response) => {
      const userId = requireUserId(request);
      const contents = await listRecycleBin(prisma, userId);
      sendSuccess(response, request, {
        folders: contents.folders.map((folder) => serializeFolder(folder)),
        files: contents.files.map(serializeFile),
      });
    }),
  );

  router.post(
    "/recycle-bin/:id/restore",
    ...approved,
    asyncHandler(async (request, response) => {
      const userId = requireUserId(request);
      const body = restoreSchema.parse(request.body);
      const id = requireParam(request.params.id);

      if (body.type === "file") {
        const file = await restoreFileFromRecycle(
          prisma,
          config,
          userId,
          id,
          body.targetParentId,
        );
        sendSuccess(response, request, { file: serializeFile(file) });
        return;
      }

      const folder = await restoreFolderFromRecycle(
        prisma,
        config,
        userId,
        id,
        body.targetParentId,
      );
      sendSuccess(response, request, { folder: serializeFolder(folder) });
    }),
  );

  router.delete(
    "/recycle-bin/:id",
    ...approved,
    asyncHandler(async (request, response) => {
      const userId = requireUserId(request);
      const type = itemTypeSchema.parse(request.query.type);
      const id = requireParam(request.params.id);

      if (type === "file") {
        await permanentlyDeleteFile(prisma, config, userId, id);
      } else {
        await permanentlyDeleteFolder(prisma, config, userId, id);
      }

      sendSuccess(response, request, { deleted: true });
    }),
  );

  router.post(
    "/recycle-bin/empty",
    ...approved,
    asyncHandler(async (request, response) => {
      const userId = requireUserId(request);
      sendSuccess(
        response,
        request,
        await emptyRecycleBin(prisma, config, userId),
      );
    }),
  );

  return router;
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
