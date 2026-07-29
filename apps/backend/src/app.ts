import express from "express";
import type { IncomingMessage } from "node:http";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { PrismaClient } from "@prisma/client";
import type pino from "pino";
import type { AppConfig } from "./config/env.js";
import { authRoutes } from "./auth/routes.js";
import { fileAndFolderRoutes } from "./files/routes.js";
import { uploadRoutes } from "./uploads/routes.js";
import { downloadRoutes } from "./downloads/routes.js";
import { recycleRoutes } from "./recycle/routes.js";
import { dashboardRoutes } from "./dashboard/routes.js";
import { backupRoutes } from "./backups/routes.js";
import {
  createPowerShellBackupJobRunner,
  type BackupJobRunner,
} from "./backups/jobs.js";
import { contextMiddleware } from "./middleware/context.js";
import { csrfProtection } from "./security/csrf.js";
import { securityMiddleware } from "./security/http.js";
import { requestIdMiddleware } from "./http/requestId.js";
import { errorHandler, notFoundHandler } from "./http/errors.js";
import { systemRoutes } from "./system/routes.js";
import { sendSuccess } from "./http/response.js";

type PinoHttpFactory = (options: {
  logger: pino.Logger;
  customProps: (
    request: IncomingMessage & { id?: string },
  ) => Record<string, string>;
}) => express.RequestHandler;

const require = createRequire(import.meta.url);
const pinoHttp = require("pino-http") as PinoHttpFactory;

export interface CreateAppOptions {
  backupJobRunner?: BackupJobRunner;
}

export function createApp(
  config: AppConfig,
  prisma: PrismaClient,
  logger: pino.Logger,
  options: CreateAppOptions = {},
): express.Express {
  const app = express();
  const backupJobRunner =
    options.backupJobRunner ?? createPowerShellBackupJobRunner();

  if (config.trustProxyLoopback) {
    app.set("trust proxy", "loopback");
  }

  app.disable("x-powered-by");
  app.use(requestIdMiddleware);
  app.use(
    pinoHttp({
      logger,
      customProps: (request: IncomingMessage & { id?: string }) => ({
        requestId: request.id ?? "unknown",
      }),
    }),
  );
  app.use(contextMiddleware(config, prisma, logger));
  app.use(securityMiddleware(config));
  app.use(csrfProtection());

  app.get("/api/health", (request, response) => {
    sendSuccess(response, request, { status: "ok" });
  });

  app.use("/api/v1/auth", authRoutes(prisma, config));
  app.use("/api/v1", fileAndFolderRoutes(prisma, config));
  app.use("/api/v1", uploadRoutes(prisma, config));
  app.use("/api/v1", downloadRoutes(prisma, config));
  app.use("/api/v1", recycleRoutes(prisma, config));
  app.use("/api/v1/dashboard", dashboardRoutes(prisma, config));
  app.use("/api/v1/backups", backupRoutes(prisma, config, backupJobRunner));
  app.use("/api/v1/system", systemRoutes(prisma, config));

  serveFrontendIfBuilt(app);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

function serveFrontendIfBuilt(app: express.Express): void {
  const currentFile = fileURLToPath(import.meta.url);
  const frontendDist = path.resolve(
    path.dirname(currentFile),
    "../../frontend/dist",
  );
  const indexHtml = path.join(frontendDist, "index.html");

  if (!fs.existsSync(indexHtml)) {
    return;
  }

  app.use(express.static(frontendDist, { index: false }));
  app.get(/^\/(?!api\/).*/u, (_request, response) => {
    response.sendFile(indexHtml);
  });
}
