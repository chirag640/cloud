import fs from "node:fs/promises";
import path from "node:path";
import type { Prisma, PrismaClient } from "@prisma/client";
import { sha256Hex } from "../security/tokens.js";

export interface AppliedMigration {
  id: string;
  checksum: string;
}

export interface MigrationResult {
  applied: AppliedMigration[];
  skipped: AppliedMigration[];
}

const MIGRATION_TABLE = "_homevault_migrations";

export async function applyLocalSqlMigrations(
  prisma: PrismaClient,
  migrationsRoot: string,
): Promise<MigrationResult> {
  await prisma.$executeRawUnsafe(
    `CREATE TABLE IF NOT EXISTS "${MIGRATION_TABLE}" (` +
      '"id" TEXT NOT NULL PRIMARY KEY, ' +
      '"checksum" TEXT NOT NULL, ' +
      '"appliedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP' +
      ");",
  );

  const migrationDirectories = await listMigrationDirectories(migrationsRoot);
  const appliedRows = await prisma.$queryRawUnsafe<
    Array<{ id: string; checksum: string }>
  >(`SELECT "id", "checksum" FROM "${MIGRATION_TABLE}";`);
  const appliedById = new Map(appliedRows.map((row) => [row.id, row.checksum]));
  const result: MigrationResult = {
    applied: [],
    skipped: [],
  };

  for (const directory of migrationDirectories) {
    const migrationId = path.basename(directory);
    const sql = await fs.readFile(
      path.join(directory, "migration.sql"),
      "utf8",
    );
    const checksum = sha256Hex(sql);
    const existingChecksum = appliedById.get(migrationId);

    if (existingChecksum) {
      if (existingChecksum !== checksum) {
        throw new Error(`Migration checksum mismatch for ${migrationId}.`);
      }

      result.skipped.push({ id: migrationId, checksum });
      continue;
    }

    const statements = splitSqlStatements(sql);
    await prisma.$transaction(async (transaction) => {
      for (const statement of statements) {
        await transaction.$executeRawUnsafe(statement);
      }

      await transaction.$executeRawUnsafe(
        `INSERT INTO "${MIGRATION_TABLE}" ("id", "checksum") VALUES (?, ?);`,
        migrationId,
        checksum,
      );
    });

    result.applied.push({ id: migrationId, checksum });
  }

  return result;
}

export function splitSqlStatements(sql: string): string[] {
  return sql
    .split(/;\s*(?:\r?\n|$)/u)
    .map((statement) => stripSqlComments(statement).trim())
    .filter((statement) => statement.length > 0)
    .map((statement) => `${statement};`);
}

async function listMigrationDirectories(
  migrationsRoot: string,
): Promise<string[]> {
  const entries = await fs.readdir(migrationsRoot, { withFileTypes: true });
  const directories: string[] = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) {
      continue;
    }

    const migrationSql = path.join(migrationsRoot, entry.name, "migration.sql");
    try {
      await fs.access(migrationSql);
      directories.push(path.join(migrationsRoot, entry.name));
    } catch {
      continue;
    }
  }

  return directories.sort((left, right) => left.localeCompare(right));
}

function stripSqlComments(statement: string): string {
  return statement
    .split(/\r?\n/u)
    .filter((line) => !line.trimStart().startsWith("--"))
    .join("\n");
}

export type MigrationTransaction = Prisma.TransactionClient;
