import { PrismaClient } from "@prisma/client";
import type { Prisma } from "@prisma/client";
import type { AppConfig } from "../config/env.js";
import { ensureDataDirectories, toPrismaSqliteUrl } from "../config/paths.js";

export type DbClient = PrismaClient | Prisma.TransactionClient;

export function createPrismaClient(config: AppConfig): PrismaClient {
  process.env.DATABASE_URL = toPrismaSqliteUrl(config.databasePath);

  return new PrismaClient({
    log: config.nodeEnv === "development" ? ["warn", "error"] : ["error"],
  });
}

export async function configureSqlite(prisma: PrismaClient): Promise<void> {
  await prisma.$queryRawUnsafe("PRAGMA journal_mode = WAL;");
  await prisma.$queryRawUnsafe("PRAGMA foreign_keys = ON;");
}

export async function runStartupIntegrityChecks(
  config: AppConfig,
  prisma: PrismaClient,
): Promise<void> {
  await ensureDataDirectories(config);
  await configureSqlite(prisma);
  const result = await prisma.$queryRawUnsafe<
    Array<{ integrity_check: string }>
  >("PRAGMA integrity_check;");
  const first = result.at(0);

  if (!first || first.integrity_check.toLowerCase() !== "ok") {
    throw new Error("SQLite integrity check failed.");
  }
}
