import fs from "node:fs/promises";
import path from "node:path";
import { nanoid } from "nanoid";
import type { PrismaClient } from "@prisma/client";
import { createApp, type CreateAppOptions } from "../../src/app.js";
import type { AppConfig } from "../../src/config/env.js";
import { loadConfig } from "../../src/config/env.js";
import { ensureDataDirectories } from "../../src/config/paths.js";
import {
  configureSqlite,
  createPrismaClient,
} from "../../src/database/client.js";
import { applyLocalSqlMigrations } from "../../src/database/localMigrations.js";
import { createLogger } from "../../src/logger.js";

export interface TestServer {
  app: ReturnType<typeof createApp>;
  config: AppConfig;
  prisma: PrismaClient;
  cleanup: () => Promise<void>;
}

export async function createTestServer(
  options: { appOptions?: CreateAppOptions } = {},
): Promise<TestServer> {
  const dataRoot = path.join(process.cwd(), ".test-data", nanoid());
  const config = loadConfig(
    {
      NODE_ENV: "test",
      HOST: "127.0.0.1",
      PORT: "5050",
      DATA_ROOT: dataRoot,
      DATABASE_PATH: path.join(dataRoot, "database", "homevault.db"),
      SESSION_SECRET: "test-session-secret-with-enough-length",
      ALLOWED_ORIGINS: "http://localhost:5050",
    },
    process.cwd(),
  );

  await ensureDataDirectories(config);
  const prisma = createPrismaClient(config);
  await configureSqlite(prisma);
  await applyLocalSqlMigrations(
    prisma,
    path.resolve(process.cwd(), "prisma", "migrations"),
  );

  return {
    app: createApp(config, prisma, createLogger(config), options.appOptions),
    config,
    prisma,
    cleanup: async () => {
      await prisma.$disconnect();
      await fs.rm(dataRoot, { recursive: true, force: true });
    },
  };
}
