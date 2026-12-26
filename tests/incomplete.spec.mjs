import { test, expect, addMatch, signIn, stored } from "./support/supabase.mjs";

const MATCH = {
  id: "m1",
  fecha: "2026-12-20",
  rival: "Rival A",
  lugar: "Local",
  favor: 3,
  contra: 1,
  parciales: "25-20 25-20 20-25 25-20",
  incompleto: true,
  jugadores: { "alex-moreno": { saque: [2, 0, 0] } },
};
const only = async (page) => (await stored(page)).matches[0];
const press = (page, section, name) =>
  page
    .locator(`xpath=//*[@id="live"]//h4[text()="${section}"]/following-sibling::div`)
    .getByRole("button", { name })
    .click();
async function join({ browser, backend, baseURL }, who) {
  const context = await browser.newContext({ baseURL });
  await backend.connect(context);
  const page = await context.newPage();
  page.on("dialog", (d) => d.accept());
  await page.goto("/");
  await signIn(page, who);
  return page;
}

test("an incomplete match is announced, completed by two people and closed", async ({
  page,
  browser,
  backend,
  baseURL,
}) => {
  await page.goto("/");
  await signIn(page);
  await expect(page.getByRole("link", { name: "Equipo", exact: true })).toBeVisible();
  await expect(page.locator("#incomplete")).toHaveCount(0);
  await addMatch(page, MATCH);
  await page.reload();
  await expect(page.locator("#incomplete")).toContainText("vs Rival A · 20/12/2026");
  // What there is already counts.
  await expect(page.locator("#v-equipo tr", { hasText: "Álex Moreno" }).last()).toContainText("+2");

  const other = await join({ browser, backend, baseURL }, "staff2");
  for (const [i, p] of [page, other].entries()) {
    await p.locator("#incomplete").getByRole("button", { name: "Completar" }).click();
    await expect(p.locator("#live")).toContainText("Completando acciones");
    await expect(p.locator("#live").getByRole("button", { name: "+1" })).toHaveCount(0);
    await p.locator("#live .picker button").nth(i).click();
  }
  await Promise.all([press(page, "Saque", "Ace"), press(other, "Ataque", "Error")]);
  for (const p of [page, other]) await expect(p.locator("#live .recent")).toContainText("Bruno Vidal · Ataque: Error");
  await expect(other.locator("#live .recent")).toContainText("Álex Moreno · Saque: Ace");

  // Leaving updates the home page.
  await page.getByRole("link", { name: "Equipo", exact: true }).click();
  await expect(page.locator("#v-equipo tr", { hasText: "Álex Moreno" }).last()).toContainText("+3");
  await page.getByRole("link", { name: "Partidos", exact: true }).click();
  await page.locator("#live").getByRole("button", { name: "Marcar como completo" }).click();
  await expect(page.locator("#live")).toBeHidden();
  await expect(other.locator("#live")).toBeHidden({ timeout: 15000 });
  await page.getByRole("link", { name: "Equipo", exact: true }).click();
  await expect(page.locator("#incomplete")).toHaveCount(0);
  const match = await only(page);
  expect(match).toMatchObject({
    favor: 3,
    contra: 1,
    parciales: MATCH.parciales,
    jugadores: { "alex-moreno": { saque: [3, 0, 0] }, "bruno-vidal": { ataque: [0, 0, 1, 0] } },
  });
  expect(match.incompleto).toBeUndefined();
  await other.context().close();
});

test("a live match can be finished as incomplete and keeps its rallies", async ({ page }) => {
  await page.goto("/#partidos");
  await signIn(page);
  await page.locator("#start").getByLabel("Fecha").fill("2026-12-20");
  await page.locator("#start").getByLabel("Rival").fill("Rival A");
  await page.getByRole("button", { name: "Empezar partido" }).click();
  await page.getByRole("button", { name: "Ahora no" }).click();
  await page.locator("#live .picker button").first().click();
  await press(page, "Saque", "Ace");
  await page.getByRole("button", { name: "Finalizar incompleto" }).click();
  await expect(page.locator("#matches")).toContainText("(incompleto)");
  await expect(page.locator("#start")).toBeVisible();
  await page.locator("#matches").getByRole("button", { name: "Completar" }).click();
  await press(page, "Ataque", "Punto");
  await expect(page.locator("#live .recent")).toContainText("Ataque: Punto");
  await page.locator("#live").getByRole("button", { name: "Cerrar" }).click();
  await expect(page.locator("#start")).toBeVisible();
  await expect
    .poll(() => only(page))
    .toMatchObject({
      incompleto: true,
      favor: 1,
      contra: 0,
      parciales: "1-0",
      sets: [[1, 0]],
      jugadores: { "alex-moreno": { saque: [1, 0, 0], ataque: [1, 0, 0, 0] } },
    });
});

test("correcting a match in the form keeps what others logged meanwhile", async ({ page }) => {
  await page.goto("/#partidos");
  await signIn(page);
  await expect(page.locator("#matches")).toContainText("Todavía no hay");
  await addMatch(page, MATCH);
  await page.reload();
  await page.locator("#matches").getByRole("button", { name: "Editar" }).click();
  await expect(page.getByLabel(/Faltan acciones por anotar/)).toBeChecked();
  await page.evaluate(() =>
    window.Cloud.addEvents("m1", [
      { id: crypto.randomUUID(), kind: "action", player_id: "alex-moreno", skill: "saque", action_index: 0 },
      { id: crypto.randomUUID(), kind: "action", player_id: "bruno-vidal", skill: "bloqueo", action_index: 0 },
    ]),
  );
  await page.getByLabel("Álex Moreno, Saque, Fuera").fill("4");
  await page.getByLabel(/Faltan acciones por anotar/).uncheck();
  await page.getByRole("button", { name: "Guardar partido" }).click();
  await expect(page.locator("#message")).toContainText("guardado");
  const match = await only(page);
  expect(match.jugadores).toEqual({ "alex-moreno": { saque: [3, 0, 4] }, "bruno-vidal": { bloqueo: [1, 0, 0] } });
  expect(match.incompleto).toBeUndefined();
});

test("players see the notice but cannot complete the match", async ({ page, browser, backend, baseURL }) => {
  const staff = await join({ browser, backend, baseURL }, "staff");
  await expect(staff.getByRole("link", { name: "Equipo", exact: true })).toBeVisible();
  await addMatch(staff, MATCH);
  await page.goto("/");
  await signIn(page, "player");
  await expect(page.locator("#incomplete")).toContainText("Rival A");
  await expect(page.locator("#incomplete").getByRole("button", { name: "Completar" })).toBeHidden();
  const result = await page.evaluate(() =>
    window.Cloud.completeMatch("m1").then(
      () => "saved",
      (e) => e.message,
    ),
  );
  expect(result).toContain("permiso");
  await staff.context().close();
});
