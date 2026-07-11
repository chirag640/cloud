import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { toPrismaSqliteUrl } from "../config/paths.js";

async function main(): Promise<void> {
  const databasePath = process.argv[2];

  if (!databasePath) {
    throw new Error(
      "Usage: node dist/database/checkIntegrity.js <database-path>",
    );
  }

  process.env.DATABASE_URL = toPrismaSqliteUrl(path.resolve(databasePath));

  const prisma = new PrismaClient({ log: ["error"] });

  try {
    const result = await prisma.$queryRawUnsafe<
      Array<{ integrity_check: string }>
    >("PRAGMA integrity_check;");
    const first = result.at(0);

    if (!first || first.integrity_check.toLowerCase() !== "ok") {
      throw new Error(
        `SQLite integrity check failed: ${first?.integrity_check ?? "no result"}`,
      );
    }

    console.log("SQLite integrity check passed.");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
