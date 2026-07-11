import { spawn } from "node:child_process";

const port = "5051";
const server = spawn(process.execPath, ["scripts/start-e2e-server.mjs", port], {
  stdio: "inherit",
});

let exitCode = 1;

try {
  await waitForHealth(`http://127.0.0.1:${port}/api/health`, 120_000);
  exitCode = await runPlaywright(process.argv.slice(2));
} finally {
  await stopProcessTree(server.pid);
}

process.exit(exitCode);

async function waitForHealth(url, timeoutMs) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    try {
      const response = await fetch(url);
      if (response.ok) {
        return;
      }
    } catch {
      // Keep polling until the server is ready or the timeout expires.
    }

    await sleep(250);
  }

  throw new Error(`E2E server did not become healthy: ${url}`);
}

function runPlaywright(extraArgs) {
  return new Promise((resolve, reject) => {
    const command = process.platform === "win32" ? "cmd.exe" : "npx";
    const args =
      process.platform === "win32"
        ? [
            "/d",
            "/s",
            "/c",
            [
              ".\\node_modules\\.bin\\playwright.cmd",
              "test",
              "--config",
              "playwright.config.mjs",
              ...extraArgs,
            ].join(" "),
          ]
        : [
            "playwright",
            "test",
            "--config",
            "playwright.config.mjs",
            ...extraArgs,
          ];
    const child = spawn(command, args, { stdio: "inherit" });

    child.on("error", reject);
    child.on("exit", (code) => {
      resolve(code ?? 1);
    });
  });
}

async function stopProcessTree(pid) {
  if (!pid) {
    return;
  }

  await new Promise((resolve) => {
    const command = process.platform === "win32" ? "taskkill" : "kill";
    const args =
      process.platform === "win32"
        ? ["/pid", String(pid), "/T", "/F"]
        : ["-TERM", String(pid)];
    const child = spawn(command, args, { stdio: "ignore" });

    child.on("error", () => resolve());
    child.on("exit", () => resolve());
  });
}

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}
