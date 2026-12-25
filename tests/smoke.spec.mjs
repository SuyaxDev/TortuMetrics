import { test, expect } from "@playwright/test";

test("loads the three sections without errors", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("requestfailed", (r) => {
    if (!r.url().includes("/photos/")) errors.push(`${r.url()} ${r.failure()?.errorText}`);
  });

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Nota media de la plantilla (1–100)" })).toBeVisible();

  await page.getByRole("link", { name: "Jugadores" }).click();
  await expect(page.locator("#roster li")).toHaveCount(18);
  await expect(page.locator("#detail .radar svg")).toBeVisible();

  await page.getByRole("link", { name: "Partidos", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Partidos grabados" })).toBeVisible();

  // Both CDN libraries must be available for the Excel/CSV import.
  expect(await page.evaluate(() => Boolean(window.XLSX && window.Papa))).toBe(true);
  expect(errors).toEqual([]);
});
