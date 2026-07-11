import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const currentFile = fileURLToPath(import.meta.url);
const projectRoot = path.resolve(path.dirname(currentFile), "..");
const port = process.argv[2] ?? "5051";
const testRoot = path.join(projectRoot, "apps", "backend", ".test-data");
const dataRoot = path.join(testRoot, `e2e-server-${port}`);

await fs.mkdir(testRoot, { recursive: true });

try {
  const [resolvedTestRoot, resolvedDataRoot] = await Promise.all([
    fs.realpath(testRoot),
    realpathIfExists(dataRoot),
  ]);
  if (resolvedDataRoot) {
    const testRootWithSeparator = resolvedTestRoot.endsWith(path.sep)
      ? resolvedTestRoot
      : `${resolvedTestRoot}${path.sep}`;
    if (
      !resolvedDataRoot
        .toLowerCase()
        .startsWith(testRootWithSeparator.toLowerCase())
    ) {
      throw new Error(
        `Refusing to reset E2E data outside test root: ${resolvedDataRoot}`,
      );
    }
    await fs.rm(resolvedDataRoot, { recursive: true, force: true });
  }
} catch (error) {
  console.error(error);
  process.exit(1);
}

await fs.mkdir(dataRoot, { recursive: true });

const env = {
  ...process.env,
  NODE_ENV: "development",
  HOST: "127.0.0.1",
  PORT: port,
  DATA_ROOT: dataRoot,
  DATABASE_PATH: path.join(dataRoot, "database", "homevault.db"),
  SESSION_SECRET: "development-e2e-session-secret-not-production",
  ALLOWED_ORIGINS: `http://127.0.0.1:${port},http://localhost:${port}`,
};

const migrationCommand = process.platform === "win32" ? "cmd.exe" : "npm";
const migrationArgs =
  process.platform === "win32"
    ? ["/d", "/s", "/c", "npm.cmd run db:migrate:local"]
    : ["run", "db:migrate:local"];
const migration = spawnSync(migrationCommand, migrationArgs, {
  cwd: projectRoot,
  env,
  stdio: "inherit",
});

if (migration.status !== 0) {
  process.exit(migration.status ?? 1);
}

const server = spawn(
  process.execPath,
  [path.join(projectRoot, "apps", "backend", "dist", "index.js")],
  {
    cwd: projectRoot,
    env,
    stdio: "inherit",
  },
);

let shuttingDown = false;
const shutdown = () => {
  if (shuttingDown) {
    return;
  }

  shuttingDown = true;

  if (server.pid && process.platform === "win32") {
    spawnSync("taskkill", ["/pid", String(server.pid), "/T", "/F"], {
      stdio: "ignore",
    });
  } else if (!server.killed) {
    server.kill("SIGTERM");
  }

  setTimeout(() => {
    process.exit(0);
  }, 1500).unref();
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

server.on("exit", (code, signal) => {
  if (shuttingDown) {
    process.exit(0);
  }

  if (signal === "SIGTERM" || signal === "SIGINT") {
    process.exit(0);
  }

  process.exit(code ?? 0);
});

async function realpathIfExists(value) {
  try {
    return await fs.realpath(value);
  } catch {
    return null;
  }
}
