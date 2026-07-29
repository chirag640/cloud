import fs from "node:fs/promises";
import { Router } from "express";
import type { PrismaClient } from "@prisma/client";
import type { AppConfig } from "../config/env.js";
import { requiredDataDirectories } from "../config/paths.js";
import { requireApprovedSession } from "../auth/session.js";
import { asyncHandler } from "../http/asyncHandler.js";
import { sendSuccess } from "../http/response.js";
import { getSafeNetworkInfo } from "./network.js";
import { getRemoteAccessStatus } from "./remoteAccess.js";
import { runtimeHealth } from "./runtimeHealth.js";

export function systemRoutes(prisma: PrismaClient, config: AppConfig): Router {
  const router = Router();
  const approved = requireApprovedSession(prisma, config);

  router.get(
    "/health",
    ...approved,
    asyncHandler(async (request, response) => {
      const storage = await checkStorage(config);
      const database = await checkDatabase(prisma);

      sendSuccess(response, request, {
        status: storage.ok && database.ok ? "healthy" : "degraded",
        storage,
        database,
        remoteAccess: {
          backendBindAddress: `${config.host}:${config.port}`,
          publicExposureAllowed: false,
        },
        runtime: runtimeHealth.health(),
      });
    }),
  );

  router.get("/network-info", ...approved, (request, response) => {
    sendSuccess(response, request, getSafeNetworkInfo(config.port));
  });

  router.get(
    "/remote-access",
    ...approved,
    asyncHandler(async (request, response) => {
      sendSuccess(response, request, await getRemoteAccessStatus());
    }),
  );

  return router;
}

async function checkStorage(
  config: AppConfig,
): Promise<{ ok: boolean; missing: string[] }> {
  const missing: string[] = [];

  await Promise.all(
    requiredDataDirectories(config).map(async (directory) => {
      try {
        await fs.access(directory);
      } catch {
        missing.push(directory);
      }
    }),
  );

  return {
    ok: missing.length === 0,
    missing,
  };
}

async function checkDatabase(prisma: PrismaClient): Promise<{ ok: boolean }> {
  try {
    await prisma.$queryRawUnsafe("SELECT 1;");
    return { ok: true };
  } catch {
    return { ok: false };
  }
}
