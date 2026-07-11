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
      page.getByRole("button", { name: /playwright-note\.txt/ }),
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
});

async function openAuthenticated(
  page: import("@playwright/test").Page,
): Promise<void> {
  await page.goto("/");

  const createAdminButton = page.getByRole("button", { name: "Create admin" });
  if (await createAdminButton.isVisible().catch(() => false)) {
    await page.getByLabel("Username").fill("admin");
    await page.getByLabel("Password").fill(adminPassword);
    await createAdminButton.click();
    await expect(page.getByRole("heading", { name: "Files" })).toBeVisible();
    return;
  }

  await page.getByLabel("Username").fill("admin");
  await page.getByLabel("Password").fill(adminPassword);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByRole("heading", { name: "Files" })).toBeVisible();
}
