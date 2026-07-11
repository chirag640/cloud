import { createServer } from "node:http";
import { loadDotEnv } from "./config/dotenv.js";
import { loadConfig } from "./config/env.js";
import {
  createPrismaClient,
  runStartupIntegrityChecks,
} from "./database/client.js";
import { createLogger } from "./logger.js";
import { createApp } from "./app.js";
import { getSafeNetworkInfo } from "./system/network.js";
import { runStartupMaintenance } from "./maintenance/service.js";

loadDotEnv();

async function main(): Promise<void> {
  const config = loadConfig();
  const logger = createLogger(config);
  const prisma = createPrismaClient(config);

  await runStartupIntegrityChecks(config, prisma);
  await runStartupMaintenance(config, prisma);

  const app = createApp(config, prisma, logger);
  const server = createServer(app);

  server.listen(config.port, config.host, () => {
    const network = getSafeNetworkInfo(config.port);
    logger.info(
      { host: config.host, port: config.port },
      "HomeVault backend started",
    );
    console.log("HomeVault running:");
    console.log(`Local: http://localhost:${config.port}`);

    if (config.host === "127.0.0.1") {
      console.log(
        "Network: pending Private-profile LAN relay setup; backend is bound to 127.0.0.1 only",
      );
    } else {
      for (const address of network.addresses) {
        console.log(`Network: http://${address.address}:${config.port}`);
      }
    }
  });

  const shutdown = (signal: NodeJS.Signals): void => {
    logger.info({ signal }, "HomeVault shutting down");
    server.close(() => {
      void prisma
        .$disconnect()
        .then(() => {
          process.exit(0);
        })
        .catch((error: unknown) => {
          logger.error(
            { error },
            "Failed to disconnect database during shutdown",
          );
          process.exit(1);
        });
    });
  };

  process.on("SIGINT", () => {
    void shutdown("SIGINT");
  });
  process.on("SIGTERM", () => {
    void shutdown("SIGTERM");
  });
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
