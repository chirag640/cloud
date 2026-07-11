import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./apps/frontend/e2e",
  timeout: 30_000,
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: "http://127.0.0.1:5051",
    trace: "on-first-retry",
  },
});
