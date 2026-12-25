import { test, expect, signIn, stored } from "./support/supabase.mjs";

const current = async (page) => (await stored(page)).matches[0];
// What the staff sees, once every pending change is saved.
const expectMatch = (page, value) => expect.poll(() => current(page)).toMatchObject(value);
const press = (page, section, name) =>
  page
    .locator(`xpath=//*[@id="live"]//h4[text()="${section}"]/following-sibling::div`)
    .getByRole("button", { name })
    .click();

test.beforeEach(async ({ page }) => {
  await page.goto("/#partidos");
  await signIn(page);
  await page.locator("#start").getByLabel("Fecha").fill("2026-12-20");
  await page.locator("#start").getByLabel("Rival").fill("Rival A");
  await page.getByRole("button", { name: "Empezar partido" }).click();
  await page.locator("#live .picker button").first().click();
});

test("actions update the score, serve and rotation", async ({ page }) => {
  await press(page, "Saque", "Fuera");
  await expectMatch(page, { score: [0, 1], serving: false, rotation: 1 });
  await press(page, "Ataque", "Punto");
  await expectMatch(page, { score: [1, 1], serving: true, rotation: 6 });
  await press(page, "Ataque", "Continuidad");
  await expectMatch(page, { score: [1, 1], jugadores: { "alex-moreno": { ataque: [1, 1, 0, 0] } } });
  await press(page, "Ataque", "Bloqueado");
  await expectMatch(page, { score: [1, 2], jugadores: { "alex-moreno": { ataque: [1, 1, 0, 1] } } });
});

test("undo keeps the match notes", async ({ page }) => {
  await press(page, "Saque", "Ace");
  await page.locator("#live textarea").fill("Nota táctica");
  await page.locator("#live textarea").blur();
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expectMatch(page, { score: [0, 0], notas: "Nota táctica" });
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
  await expectMatch(page, { favor: 3, score: [0, 0] });
  await page.getByRole("button", { name: "Finalizar" }).click();
  await expect(page.locator("#live")).toBeHidden();
  await expectMatch(page, { live: false, favor: 3, contra: 0, parciales: "1-0 1-0 1-0" });
});

test("a player follows the live match from another device, without the notes", async ({
  page,
  browser,
  backend,
  baseURL,
}) => {
  await page.locator("#live textarea").fill("Nota táctica");
  await page.locator("#live textarea").blur();
  const { id } = await current(page);
  const context = await browser.newContext({ baseURL });
  await backend.connect(context);
  const viewer = await context.newPage();
  await viewer.goto(`/#ver-${id}`);
  await signIn(viewer, "player");
  const score = viewer.locator("#viewer .team b").first();
  await expect(score).toHaveText("0");
  await press(page, "Saque", "Ace");
  await expectMatch(page, { score: [1, 0] });
  await expect(score).toHaveText("1", { timeout: 15000 });
  await expect(viewer.locator("body")).not.toContainText("Nota táctica");
  expect((await current(viewer)).notas).toBe("");
  await expect(viewer.locator("#live")).toBeHidden();
  await context.close();
});

test("rotation and serve corrections survive a reload and can be undone", async ({ page }) => {
  await page.getByRole("button", { name: "›" }).click();
  await page.getByRole("button", { name: "Saca el rival" }).click();
  await expectMatch(page, { rotation: 2, serving: false });
  await page.reload();
  await expect(page.locator("#live .rot")).toHaveText("R2");
  await page.locator("#live").getByRole("button", { name: "+1" }).first().click();
  await expectMatch(page, { rotation: 1, serving: true, score: [1, 0] });
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expectMatch(page, { rotation: 2, serving: false, score: [0, 0] });
});

test("keeps logging without connection and saves everything once when it returns", async ({ page, backend }) => {
  backend.offline = true;
  await press(page, "Saque", "Ace");
  await press(page, "Saque", "Ace");
  await expect(page.getByRole("status")).toContainText("Sin conexión");
  await expect(page.locator("#live .team b").first()).toHaveText("2");
  backend.offline = false;
  await expect(page.getByRole("status")).toContainText("Todo está guardado", { timeout: 15000 });
  await expectMatch(page, { score: [2, 0], jugadores: { "alex-moreno": { saque: [2, 0, 0] } } });
});

test("finishing keeps actions that someone else has just logged", async ({ page }) => {
  await page.locator("#live").getByRole("button", { name: "+1" }).first().click();
  const { id } = await current(page);
  await page.evaluate(
    (match) =>
      window.Cloud.addEvents(match, [
        { id: crypto.randomUUID(), kind: "action", player_id: "bruno-vidal", skill: "saque", action_index: 0 },
      ]),
    id,
  );
  await page.getByRole("button", { name: "Finalizar" }).click();
  await expect(page.locator("#live")).toBeHidden();
  await expectMatch(page, { live: false, favor: 1, jugadores: { "bruno-vidal": { saque: [1, 0, 0] } } });
});

test("MVP card can be downloaded", async ({ page }) => {
  await press(page, "Saque", "Ace");
  await page.locator("#live").getByRole("button", { name: "MVP" }).click();
  await expect(page.getByRole("dialog")).toContainText("Tarjeta del MVP");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Descargar", exact: true }).click();
  expect((await download).suggestedFilename()).toBe("mvp-2026-12-20.png");
});
