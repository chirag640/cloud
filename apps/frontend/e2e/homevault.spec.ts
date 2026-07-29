import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const adminPassword = "Correct-Horse-42!";

test.describe.serial("HomeVault browser smoke", () => {
  test("creates the first admin and uploads a file on desktop", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openAuthenticated(page);

    await expect(page.getByRole("heading", { name: "Files" })).toBeVisible();
    await fileInput(page).setInputFiles({
      name: "playwright-note.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("hello from playwright", "utf8"),
    });

    await expect(
      page.getByRole("button", { name: "Preview playwright-note.txt" }),
    ).toBeVisible();
  });

  test("shows mobile bottom navigation and dashboard health", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openAuthenticated(page);

    const mobileNav = page.getByRole("navigation", { name: "Mobile primary" });
    await expect(mobileNav).toBeVisible();
    await mobileNav.getByRole("button", { name: "Dashboard" }).click();
    await expect(
      page.getByRole("heading", { name: "Dashboard" }),
    ).toBeVisible();
    await expect(page.getByText("Storage", { exact: true })).toBeVisible();
  });

  test("keeps Files and Gallery uploads separate", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openAuthenticated(page);

    const uploadRoot = await fs.mkdtemp(
      path.join(os.tmpdir(), "homevault-upload-"),
    );
    const folderName = path.basename(uploadRoot);

    try {
      await fs.mkdir(path.join(uploadRoot, "Docs"), { recursive: true });
      await fs.mkdir(path.join(uploadRoot, "Docs", "Nested"), {
        recursive: true,
      });
      await fs.writeFile(
        path.join(uploadRoot, "root.txt"),
        "root folder upload check",
        "utf8",
      );
      await fs.writeFile(
        path.join(uploadRoot, "Docs", "inside.txt"),
        "folder upload check",
        "utf8",
      );
      await fs.writeFile(
        path.join(uploadRoot, "Docs", "Nested", "deep.txt"),
        "deep folder upload check",
        "utf8",
      );

      const folderChooser = page.waitForEvent("filechooser");
      await page.getByRole("button", { name: "Upload folder" }).click();
      await (await folderChooser).setFiles(uploadRoot);
      await page.getByRole("button", { name: folderName }).click();
      await expect(
        page.getByRole("button", { name: "Preview root.txt" }),
      ).toBeVisible();
      await page.getByRole("button", { name: "Docs" }).click();
      await expect(
        page.getByRole("button", { name: "Preview inside.txt" }),
      ).toBeVisible();
      await page.getByRole("button", { name: "Nested" }).click();
      await expect(
        page.getByRole("button", { name: "Preview deep.txt" }),
      ).toBeVisible();
      await page.locator(".breadcrumb").getByText("Files").click();

      const pdfName = `files-${Date.now()}.pdf`;
      await fileInput(page).setInputFiles({
        name: pdfName,
        mimeType: "application/pdf",
        buffer: Buffer.from("%PDF-1.4\n%HomeVault\n", "utf8"),
      });
      await expect(
        page.getByRole("button", { name: `Preview ${pdfName}` }),
      ).toBeVisible();

      await primaryNav(page).getByRole("button", { name: "Gallery" }).click();
      await expect(
        page.locator(".breadcrumb").getByRole("button", { name: "Gallery" }),
      ).toBeVisible();
      await expect(
        page.locator(".gallery-card").filter({ hasText: pdfName }),
      ).toHaveCount(0);

      const imageName = `gallery-${Date.now()}.png`;
      await fileInput(page).setInputFiles({
        name: imageName,
        mimeType: "image/png",
        buffer: Buffer.from(
          "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
          "base64",
        ),
      });
      const card = page.locator(".gallery-card").filter({ hasText: imageName });
      await expect(card).toBeVisible();
      await expect(
        card.getByRole("link", { name: `Download ${imageName}` }),
      ).toBeVisible();

      await primaryNav(page).getByRole("button", { name: "Files" }).click();
      await expect(
        page.getByRole("button", { name: `Preview ${imageName}` }),
      ).toHaveCount(0);
    } finally {
      await fs.rm(uploadRoot, { recursive: true, force: true });
    }
  });

  test("shows account and backup settings", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openAuthenticated(page);

    await primaryNav(page).getByRole("button", { name: "Settings" }).click();
    await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Password" })).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Change password" }),
    ).toBeVisible();
    await expect(page.getByText("Latest backup")).toBeVisible();
    await expect(page.getByText("New device approval")).toBeVisible();
  });

  test("previews files and confirms delete on mobile", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openAuthenticated(page);

    const filename = `mobile-preview-${Date.now()}.txt`;
    await fileInput(page).setInputFiles({
      name: filename,
      mimeType: "text/plain",
      buffer: Buffer.from("mobile preview check", "utf8"),
    });

    const row = page.locator(".file-row").filter({ hasText: filename });
    await expect(row).toBeVisible();
    await row.getByRole("button", { name: `Preview ${filename}` }).click();
    const preview = page.getByRole("dialog", { name: `Preview ${filename}` });
    await expect(preview).toContainText(filename);
    await expect(
      preview.getByRole("link", { name: `Download ${filename}` }),
    ).toBeVisible();
    await preview.getByRole("button", { name: "Close" }).click();

    await row.getByRole("button", { name: `Delete ${filename}` }).click();
    const confirmDelete = page.getByRole("dialog", {
      name: "Move to recycle bin",
    });
    await expect(confirmDelete).toBeVisible();
    await confirmDelete.getByRole("button", { name: "Cancel" }).click();
    await expect(row).toBeVisible();
  });
});

function fileInput(page: Page) {
  return page.locator('input[type="file"][multiple]:not([webkitdirectory])');
}

function primaryNav(page: Page) {
  return page.locator('nav[aria-label="Primary"]');
}

async function openAuthenticated(page: Page): Promise<void> {
  await page.goto("/");

  const createAdminButton = page.getByRole("button", { name: "Create admin" });
  const loginButton = page.getByRole("button", { name: "Log in" });
  const mode = await Promise.race([
    createAdminButton.waitFor({ state: "visible" }).then(() => "setup"),
    loginButton.waitFor({ state: "visible" }).then(() => "login"),
  ]);

  if (mode === "setup") {
    await page.getByLabel("Username").fill("admin");
    await page.getByLabel("Password").fill(adminPassword);
    await createAdminButton.click();
    await expect(page.getByRole("heading", { name: "Files" })).toBeVisible();
    return;
  }

  await page.getByLabel("Username").fill("admin");
  await page.getByLabel("Password").fill(adminPassword);
  await loginButton.click();
  await expect(page.getByRole("heading", { name: "Files" })).toBeVisible();
}
