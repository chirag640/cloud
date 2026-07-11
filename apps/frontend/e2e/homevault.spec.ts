import { expect, test } from "@playwright/test";

const adminPassword = "Correct-Horse-42!";

test.describe.serial("HomeVault browser smoke", () => {
  test("creates the first admin and uploads a file on desktop", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openAuthenticated(page);

    await expect(page.getByRole("heading", { name: "Files" })).toBeVisible();
    await page.locator('input[type="file"][multiple]').setInputFiles({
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

  test("shows account and backup settings", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openAuthenticated(page);

    await page.getByRole("button", { name: "Settings" }).click();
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
    await page.locator('input[type="file"][multiple]').setInputFiles({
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

async function openAuthenticated(
  page: import("@playwright/test").Page,
): Promise<void> {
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
