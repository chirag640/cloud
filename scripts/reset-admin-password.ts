import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../apps/backend/src/security/password.js";
import { loadConfig } from "../apps/backend/src/config/env.js";
import { toPrismaSqliteUrl } from "../apps/backend/src/config/paths.js";
import { loadDotEnv } from "../apps/backend/src/config/dotenv.js";

async function main(): Promise<void> {
  loadDotEnv();
  const config = loadConfig();
  const newPassword = process.argv[2] || "Password123!";

  console.log(`Using database at: ${config.databasePath}`);
  console.log(`Setting admin password to: ${newPassword}`);

  const prisma = new PrismaClient({
    datasources: {
      db: {
        url: toPrismaSqliteUrl(config.databasePath),
      },
    },
  });

  try {
    const passwordHash = await hashPassword(newPassword);
    const updated = await prisma.user.updateMany({
      where: { role: "admin" },
      data: {
        passwordHash,
        failedLoginCount: 0,
        lockedUntil: null,
      },
    });

    if (updated.count === 0) {
      console.log("No admin user found. Creating first admin user...");
      await prisma.user.create({
        data: {
          username: "admin",
          passwordHash,
          role: "admin",
          failedLoginCount: 0,
          lockedUntil: null,
        },
      });
      console.log("Admin user created successfully!");
    } else {
      console.log(
        `Successfully updated ${updated.count} admin user(s) and cleared lockouts!`,
      );
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err: unknown) => {
  console.error("Failed to reset admin password:", err);
  process.exit(1);
});
