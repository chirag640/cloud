import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadDotEnv } from "../config/dotenv.js";
import { loadConfig } from "../config/env.js";
import { ensureDataDirectories } from "../config/paths.js";
import { createPrismaClient, configureSqlite } from "./client.js";
import { applyLocalSqlMigrations } from "./localMigrations.js";
import { withMigrationLock } from "./migrationLock.js";

const currentFile = fileURLToPath(import.meta.url);
const currentDir = path.dirname(currentFile);
const migrationsRoot = path.resolve(currentDir, "../../prisma/migrations");

loadDotEnv();

async function main(): Promise<void> {
  const config = loadConfig();
  await ensureDataDirectories(config);
  const prisma = createPrismaClient(config);

  try {
    const result = await withMigrationLock(
      path.join(config.databaseDir, "homevault-migration.lock"),
      async () => {
        await configureSqlite(prisma);
        return applyLocalSqlMigrations(prisma, migrationsRoot);
      },
    );
    console.log(`Applied migrations: ${result.applied.length}`);
    console.log(`Skipped migrations: ${result.skipped.length}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
