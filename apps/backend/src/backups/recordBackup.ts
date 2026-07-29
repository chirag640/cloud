import { parseArgs } from "node:util";
import { loadDotEnv } from "../config/dotenv.js";
import { loadConfig } from "../config/env.js";
import { ensureDataDirectories } from "../config/paths.js";
import { configureSqlite, createPrismaClient } from "../database/client.js";
import {
  backupRecordInputSchema,
  recordBackupResult,
} from "./backupRecords.js";

loadDotEnv();

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      destination: { type: "string" },
      backup: { type: "string" },
      status: { type: "string" },
      manifest: { type: "string" },
      startedAt: { type: "string" },
      completedAt: { type: "string" },
      verifiedAt: { type: "string" },
      errorCode: { type: "string" },
      log: { type: "string" },
    },
  });
  const input = backupRecordInputSchema.parse({
    destinationPath: requireOption(values.destination, "--destination"),
    backupPath: requireOption(values.backup, "--backup"),
    status: values.status ?? "completed",
    manifestSha256: values.manifest,
    startedAt: values.startedAt,
    completedAt: values.completedAt,
    verifiedAt: values.verifiedAt,
    errorCode: values.errorCode,
    logPath: values.log,
  });
  const config = loadConfig();
  await ensureDataDirectories(config);
  const prisma = createPrismaClient(config);

  try {
    await configureSqlite(prisma);
    const backup = await recordBackupResult(prisma, input);
    console.log(
      `Backup record ${backup.id} saved with status ${backup.status}.`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

function requireOption(
  value: string | boolean | undefined,
  optionName: string,
): string {
  if (typeof value !== "string" || value.length === 0) {
    throw new Error(`Missing required option: ${optionName}`);
  }

  return value;
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
