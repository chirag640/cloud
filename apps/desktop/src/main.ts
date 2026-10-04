import {
  app,
  BrowserWindow,
  Tray,
  Menu,
  nativeImage,
  shell,
  ipcMain,
  Notification,
} from "electron";
import path from "node:path";
import http from "node:http";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let backendProcess: ChildProcess | null = null;

const BACKEND_URL = "http://127.0.0.1:5050";
const FRONTEND_DEV_URL = "http://127.0.0.1:5173";

function checkServerAvailable(url: string): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const parsedUrl = new URL(url);
      const req = http.request(
        {
          host: parsedUrl.hostname,
          port: parsedUrl.port,
          path: "/api/health",
          method: "GET",
          timeout: 1000,
        },
        (res) => {
          resolve(res.statusCode === 200);
        },
      );
      req.on("error", () => resolve(false));
      req.on("timeout", () => {
        req.destroy();
        resolve(false);
      });
      req.end();
    } catch {
      resolve(false);
    }
  });
}

async function startBackendIfNeeded(): Promise<boolean> {
  const isAlreadyRunning = await checkServerAvailable(BACKEND_URL);
  if (isAlreadyRunning) {
    console.log("[Desktop] HomeVault backend already running on port 5050");
    return true;
  }

  console.log("[Desktop] Starting local HomeVault backend service...");
  const backendScript = path.resolve(__dirname, "../../backend/dist/index.js");
  const backendCwd = path.resolve(__dirname, "../../backend");

  try {
    backendProcess = spawn(process.execPath, [backendScript], {
      cwd: backendCwd,
      env: {
        ...process.env,
        HOST: "127.0.0.1",
        PORT: "5050",
        NODE_ENV: process.env.NODE_ENV || "production",
      },
      stdio: "pipe",
    });

    backendProcess.on("error", (err) => {
      console.error("[Desktop] Backend process failed to start:", err);
    });

    backendProcess.on("exit", (code) => {
      console.log(`[Desktop] Backend process exited with code ${code}`);
      backendProcess = null;
    });

    // Poll until backend is healthy (timeout 15 seconds)
    const start = Date.now();
    while (Date.now() - start < 15000) {
      if (await checkServerAvailable(BACKEND_URL)) {
        console.log("[Desktop] HomeVault backend successfully started and healthy");
        return true;
      }
      await new Promise((r) => setTimeout(r, 300));
    }
  } catch (err) {
    console.error("[Desktop] Failed to spawn backend process:", err);
  }

  return false;
}

function cleanupBackend(): void {
  if (backendProcess && backendProcess.pid) {
    console.log("[Desktop] Stopping spawned HomeVault backend service...");
    try {
      if (process.platform === "win32") {
        spawnSync("taskkill", ["/pid", String(backendProcess.pid), "/T", "/F"], {
          stdio: "ignore",
        });
      } else {
        backendProcess.kill("SIGTERM");
      }
    } catch {
      // ignore
    }
    backendProcess = null;
  }
}

function createTrayIcon(): Electron.NativeImage {
  // 16x16 emerald icon generated programmatically so no external file dependency is needed
  const size = 16;
  const canvas = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const isBorder = x === 0 || x === size - 1 || y === 0 || y === size - 1;
      const isInner = x >= 2 && x <= size - 3 && y >= 2 && y <= size - 3;

      if (isInner || isBorder) {
        canvas[idx] = 16; // R
        canvas[idx + 1] = 185; // G (Emerald)
        canvas[idx + 2] = 129; // B
        canvas[idx + 3] = 255; // Alpha
      } else {
        canvas[idx] = 15;
        canvas[idx + 1] = 23;
        canvas[idx + 2] = 42;
        canvas[idx + 3] = 255;
      }
    }
  }

  return nativeImage.createFromBuffer(canvas, { width: size, height: size });
}

function setupTray(): void {
  const icon = createTrayIcon();
  tray = new Tray(icon);
  tray.setToolTip("HomeVault - Personal Storage");

  const contextMenu = Menu.buildFromTemplate([
    {
      label: "Open HomeVault",
      click: () => {
        if (mainWindow) {
          mainWindow.show();
          mainWindow.focus();
        }
      },
    },
    { type: "separator" },
    {
      label: "Server: 127.0.0.1:5050",
      enabled: false,
    },
    {
      label: "Open Web in Browser",
      click: () => {
        void shell.openExternal(BACKEND_URL);
      },
    },
    {
      label: "Open Storage Directory",
      click: () => {
        const storagePath =
          process.env.DATA_ROOT ||
          path.resolve(__dirname, "../../../.homevault-dev-data");
        void shell.openPath(storagePath);
      },
    },
    { type: "separator" },
    {
      label: "Quit HomeVault",
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(contextMenu);

  tray.on("double-click", () => {
    if (mainWindow) {
      if (mainWindow.isVisible()) {
        mainWindow.hide();
      } else {
        mainWindow.show();
        mainWindow.focus();
      }
    }
  });
}

async function createWindow(): Promise<void> {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 860,
    minHeight: 600,
    title: "HomeVault - Personal Cloud Storage",
    backgroundColor: "#0c0d12",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // Minimize to tray on close
  mainWindow.on("close", (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow?.hide();

      if (Notification.isSupported()) {
        new Notification({
          title: "HomeVault Running in Background",
          body: "HomeVault is minimized to the system tray. Your iPhone and devices can still sync files.",
        }).show();
      }
    }
  });

  // Check dev server first (if developer is running Vite on 5173 for HMR)
  const devAvailable = await checkServerAvailable(FRONTEND_DEV_URL);
  if (devAvailable) {
    await mainWindow.loadURL(FRONTEND_DEV_URL);
    return;
  }

  // Otherwise, ensure the backend is running and load production build
  const backendReady = await startBackendIfNeeded();
  if (backendReady) {
    await mainWindow.loadURL(BACKEND_URL);
  } else {
    // Friendly local recovery page if startup failed
    await mainWindow.loadURL(
      `data:text/html;charset=utf-8,${encodeURIComponent(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>HomeVault - Connection</title>
        <style>
          body { background: #0c0d12; color: #f0f2f5; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; }
          .card { background: #15171f; border: 1px solid #282c37; border-radius: 14px; padding: 32px; max-width: 440px; text-align: center; }
          h2 { margin: 0 0 8px; font-size: 20px; font-weight: 600; color: #ffffff; }
          p { margin: 0 0 20px; color: #8a8f98; font-size: 14px; line-height: 1.5; }
          button { background: #0a84ff; color: white; border: none; padding: 10px 20px; border-radius: 8px; font-weight: 600; cursor: pointer; font-size: 14px; }
          button:hover { background: #0071e3; }
        </style>
      </head>
      <body>
        <div class="card">
          <h2>Connecting to HomeVault</h2>
          <p>The local backend service is starting up on 127.0.0.1:5050. Click below to retry connecting.</p>
          <button onclick="window.location.href='${BACKEND_URL}'">Retry Connection</button>
        </div>
      </body>
      </html>
    `)}`,
    );
  }
}

// IPC Handlers
ipcMain.handle("desktop:open-external", async (_event, url: string) => {
  if (
    typeof url === "string" &&
    (url.startsWith("http://") || url.startsWith("https://"))
  ) {
    await shell.openExternal(url);
  }
});

ipcMain.handle("desktop:open-storage-folder", async () => {
  const storagePath =
    process.env.DATA_ROOT ||
    path.resolve(__dirname, "../../../.homevault-dev-data");
  await shell.openPath(storagePath);
});

ipcMain.handle(
  "desktop:show-notification",
  (_event, { title, body }: { title: string; body: string }) => {
    if (Notification.isSupported()) {
      new Notification({ title, body }).show();
    }
  },
);

ipcMain.handle("desktop:get-server-status", async () => {
  const isHealthy = await checkServerAvailable(BACKEND_URL);
  return { running: isHealthy, url: BACKEND_URL };
});

// App Lifecycle
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    setupTray();
    await createWindow();

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        void createWindow();
      } else {
        mainWindow?.show();
      }
    });
  });

  app.on("before-quit", () => {
    isQuitting = true;
    cleanupBackend();
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
      // In Windows, stay running in tray unless explicit quit
      if (isQuitting) {
        app.quit();
      }
    }
  });
}
