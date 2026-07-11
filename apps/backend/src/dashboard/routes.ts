import { Router } from "express";
import type { PrismaClient } from "@prisma/client";
import type { AppConfig } from "../config/env.js";
import { requireApprovedSession } from "../auth/session.js";
import { AppError } from "../http/errors.js";
import { asyncHandler } from "../http/asyncHandler.js";
import { sendSuccess } from "../http/response.js";
import { getDashboardSummary } from "./service.js";

export function dashboardRoutes(
  prisma: PrismaClient,
  config: AppConfig,
): Router {
  const router = Router();
  const approved = requireApprovedSession(prisma, config);

  router.get(
    "/",
    ...approved,
    asyncHandler(async (request, response) => {
      const user = request.homevault?.user;

      if (!user) {
        throw new AppError(401, "AUTH_REQUIRED", "Authentication is required.");
      }

      sendSuccess(
        response,
        request,
        await getDashboardSummary(prisma, config, user.id),
      );
    }),
  );

  return router;
}
