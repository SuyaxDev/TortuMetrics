import { test, expect } from "@playwright/test";

const current = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("radar-equipo:partidos:v1"))[0]);
const press = (page, section, name) =>
  page
    .locator(`xpath=//*[@id="live"]//h4[text()="${section}"]/following-sibling::div`)
    .getByRole("button", { name })
    .click();

test.beforeEach(async ({ page }) => {
  page.pageErrors = [];
  page.on("pageerror", (e) => page.pageErrors.push(e.message));
  page.on("dialog", (d) => d.accept());
  await page.goto("/#partidos");
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.getByLabel("Usuario").fill("admin");
  await page.getByLabel("Contraseña").fill("admin");
  await page.locator("#login-form").getByRole("button", { name: "Entrar" }).click();
  await page.locator("#start").getByLabel("Fecha").fill("2026-12-20");
  await page.locator("#start").getByLabel("Rival").fill("Rival A");
  await page.getByRole("button", { name: "Empezar partido" }).click();
  await page.locator("#live .picker button").first().click();
});
test.afterEach(({ page }) => expect(page.pageErrors).toEqual([]));

test("actions update the score, serve and rotation", async ({ page }) => {
  await press(page, "Saque", "Fuera");
  expect(await current(page)).toMatchObject({ score: [0, 1], serving: false, rotation: 1 });
  await press(page, "Ataque", "Punto");
  expect(await current(page)).toMatchObject({ score: [1, 1], serving: true, rotation: 6 });
  await press(page, "Ataque", "Continuidad");
  expect((await current(page)).score).toEqual([1, 1]);
  await press(page, "Ataque", "Bloqueado");
  const match = await current(page);
  expect(match.score).toEqual([1, 2]);
  expect(match.jugadores["alex-moreno"].ataque).toEqual([1, 1, 0, 1]);
});

test("undo keeps the match notes", async ({ page }) => {
  await press(page, "Saque", "Ace");
  await page.locator("#live textarea").fill("Nota táctica");
  await page.locator("#live textarea").blur();
  await page.getByRole("button", { name: "Deshacer" }).click();
  expect(await current(page)).toMatchObject({ score: [0, 0], notas: "Nota táctica" });
  await expect(page.locator("#live textarea")).toHaveValue("Nota táctica");
});

test("stops scoring at three sets and finishes the match", async ({ page }) => {
  for (let i = 0; i < 3; i++) {
    await page.locator("#live").getByRole("button", { name: "+1" }).first().click();
    await page.getByRole("button", { name: /Sumar set/ }).click();
  }
  await expect(page.getByRole("button", { name: /Sumar set/ })).toHaveCount(0);
  await expect(page.locator("#live").getByRole("button", { name: "+1" }).first()).toBeDisabled();
  // Late actions are still counted, without adding points.
  await press(page, "Saque", "Ace");
  expect(await current(page)).toMatchObject({ favor: 3, score: [0, 0] });
  await page.getByRole("button", { name: "Finalizar" }).click();
  await expect(page.locator("#live")).toBeHidden();
  expect(await current(page)).toMatchObject({ live: false, favor: 3, contra: 0, parciales: "1-0 1-0 1-0" });
});

test("read-only view follows another tab and hides notes", async ({ page, context }) => {
  await page.locator("#live textarea").fill("Nota táctica");
  await page.locator("#live textarea").blur();
  const viewer = await context.newPage();
  await viewer.goto(`/#ver-${(await current(page)).id}`);
  const score = viewer.locator("#viewer .team b").first();
  await expect(score).toHaveText("0");
  await press(page, "Saque", "Ace");
  await expect(score).toHaveText("1");
  await expect(viewer.locator("body")).not.toContainText("Nota táctica");
  await expect(viewer.locator("#live")).toBeHidden();
});

test("MVP card can be downloaded", async ({ page }) => {
  await press(page, "Saque", "Ace");
  await page.locator("#live").getByRole("button", { name: "MVP" }).click();
  await expect(page.getByRole("dialog")).toContainText("Tarjeta del MVP");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Descargar", exact: true }).click();
  expect((await download).suggestedFilename()).toBe("mvp-2026-12-20.png");
});
