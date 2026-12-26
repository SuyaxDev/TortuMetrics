import { test, expect, signIn, stored } from "./support/supabase.mjs";

const current = async (page) => (await stored(page)).matches[0];
// What the database has, once every pending change is saved.
const expectMatch = (page, value) => expect.poll(() => current(page)).toMatchObject(value);
// Another person, with their own account and device.
async function join({ browser, backend, baseURL }, who = "staff2", path = "/#partidos") {
  const context = await browser.newContext({ baseURL });
  await backend.connect(context);
  const page = await context.newPage();
  page.on("dialog", (d) => d.accept());
  await page.goto(path);
  await signIn(page, who);
  if (who !== "player") await noLineup(page);
  return page;
}
const noLineup = (page) => page.locator("#live").getByRole("button", { name: "Ahora no" }).click();
const scoreOf = (page) => page.locator("#live .team b");
const plusOne = (page, us = true) =>
  page
    .locator("#live")
    .getByRole("button", { name: "+1" })
    .nth(us ? 0 : 1)
    .click();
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
  await noLineup(page);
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
  await page.getByRole("button", { name: "Finalizar", exact: true }).click();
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
  const viewer = await join({ browser, backend, baseURL }, "player", `/#ver-${id}`);
  const score = viewer.locator("#viewer .team b").first();
  await expect(score).toHaveText("0");
  await press(page, "Saque", "Ace");
  await expectMatch(page, { score: [1, 0] });
  await expect(score).toHaveText("1", { timeout: 15000 });
  await expect(viewer.locator("body")).not.toContainText("Nota táctica");
  expect((await current(viewer)).notas).toBe("");
  await expect(viewer.locator("#live")).toBeHidden();
  await viewer.context().close();
});

test("rotation and serve corrections survive a reload and can be undone", async ({ page }) => {
  await page.getByRole("button", { name: "›" }).click();
  await page.getByRole("button", { name: "Saca el rival" }).click();
  await expectMatch(page, { rotation: 2, serving: false });
  await page.reload();
  await expect(page.locator("#live .rot")).toHaveText("R2");
  await expect(page.getByRole("button", { name: "Deshacer" })).toBeEnabled();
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
  await page.getByRole("button", { name: "Finalizar", exact: true }).click();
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

test("two people log different things and both see everything", async ({ page, browser, backend, baseURL }) => {
  const other = await join({ browser, backend, baseURL });
  await other.locator("#live .picker button").nth(1).click();
  await Promise.all([press(page, "Saque", "Ace"), press(other, "Defensa", "Con continuación")]);
  await press(other, "Defensa", "Con continuación");
  for (const p of [page, other]) {
    await expect(scoreOf(p).first()).toHaveText("1");
    await expect(p.locator("#live .recent")).toContainText("Bruno Vidal · Defensa: Con continuación");
    await expect(p.locator("#live .recent")).toContainText("Álex Moreno · Saque: Ace · Punto nuestro");
  }
  await expect(page.locator("#live .recent")).toContainText("Berta");
  // Each one keeps their own selected player.
  await expect(page.locator("#live")).toContainText("Registra la acción · Álex Moreno");
  await expectMatch(page, {
    score: [1, 0],
    jugadores: { "alex-moreno": { saque: [1, 0, 0] }, "bruno-vidal": { defensa: [2, 0, 0] } },
  });
  // Undo takes back what this person logged, not the last thing on the screen.
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expect(scoreOf(other).first()).toHaveText("0");
  await expectMatch(page, { score: [0, 0], jugadores: { "bruno-vidal": { defensa: [2, 0, 0] } } });
  await other.context().close();
});

test("the same rally logged by two people counts once", async ({ page, browser, backend, baseURL }) => {
  const other = await join({ browser, backend, baseURL });
  await expect(scoreOf(other).first()).toHaveText("0");
  await plusOne(page, false);
  await expect(scoreOf(other).nth(1)).toHaveText("1");
  // Both win back the serve in the same rally: one point and one rotation.
  await Promise.all([plusOne(page), plusOne(other)]);
  await expectMatch(page, { score: [1, 1], rotation: 6, serving: true });
  // Both close the set.
  await plusOne(page);
  await expect(scoreOf(other).first()).toHaveText("2");
  await Promise.all([page, other].map((p) => p.getByRole("button", { name: /Sumar set/ }).click()));
  await expectMatch(page, { favor: 1, contra: 0, sets: [[2, 1]], score: [0, 0] });
  await other.context().close();
});

test("a disagreement is shown and can be solved", async ({ page, browser, backend, baseURL }) => {
  const other = await join({ browser, backend, baseURL });
  await expect(scoreOf(other).first()).toHaveText("0");
  await Promise.all([plusOne(page), plusOne(other, false)]);
  for (const p of [page, other]) await expect(p.locator("#live .live-alert")).toContainText("a equipos distintos");
  const mine = page.locator("#live .recent .line", { hasText: "Punto nuestro" });
  await mine.getByRole("button", { name: "Anular" }).click();
  for (const p of [page, other]) await expect(p.locator("#live .live-alert")).toHaveCount(0);
  await expectMatch(page, { score: [0, 1] });
  await other.context().close();
});

test("what was logged without connection survives closing the page", async ({
  page,
  browser,
  backend,
  baseURL,
  context,
}) => {
  const other = await join({ browser, backend, baseURL });
  await expect(scoreOf(other).first()).toHaveText("0");
  const cut = (route) => route.abort("internetdisconnected");
  await context.route("**/rest/v1/**", cut); // only this device
  await press(page, "Saque", "Ace");
  await press(page, "Saque", "Dentro");
  await expect(page.locator("#live .live-alert")).toContainText("2 cambios por enviar");
  await other.locator("#live .picker button").nth(1).click();
  await press(other, "Colocación", "Bien");
  await page.close();
  await context.unroute("**/rest/v1/**", cut);
  const again = await context.newPage();
  await again.goto("/#partidos");
  await expect(scoreOf(again).first()).toHaveText("1");
  await expectMatch(other, {
    score: [1, 0],
    jugadores: { "alex-moreno": { saque: [1, 1, 0] }, "bruno-vidal": { colocacion: [0, 1, 0] } },
  });
  expect(await again.evaluate(() => Object.keys(localStorage).filter((k) => k.includes("pendiente")))).toEqual([]);
  await other.context().close();
});

test("notes written by two people at once are both kept", async ({ page, browser, backend, baseURL }) => {
  const other = await join({ browser, backend, baseURL });
  await page.locator("#live textarea").fill("Nota de Ana");
  await other.locator("#live textarea").fill("Nota de Berta");
  await page.locator("#live textarea").blur();
  await expectMatch(page, { notas: "Nota de Ana" });
  await other.locator("#live textarea").blur();
  await expectMatch(page, { notas: "Nota de Ana\nNota de Berta" });
  await expect(page.locator("#live textarea")).toHaveValue("Nota de Ana\nNota de Berta", { timeout: 15000 });
  await other.context().close();
});

test("finishing closes the match for everybody", async ({ page, browser, backend, baseURL }) => {
  const other = await join({ browser, backend, baseURL });
  await expect(scoreOf(other).first()).toHaveText("0");
  await plusOne(other);
  // The point of the other person counts even if this screen has not shown it yet.
  await expectMatch(other, { score: [1, 0] });
  await page.getByRole("button", { name: "Finalizar", exact: true }).click();
  await expect(page.locator("#live")).toBeHidden();
  await expect(other.locator("#live")).toBeHidden({ timeout: 15000 });
  await expectMatch(page, { live: false, favor: 1, contra: 0, parciales: "1-0" });
  await other.context().close();
});

test("a tap is not lost when changes from others arrive in the middle", async ({ page }) => {
  const button = page.locator("#live").getByRole("button", { name: "+1" }).first();
  const { id } = await current(page);
  await button.hover();
  await page.mouse.down();
  await page.evaluate(
    (match) =>
      window.Cloud.addEvents(match, [
        { id: crypto.randomUUID(), kind: "action", player_id: "bruno-vidal", skill: "saque", action_index: 1 },
      ]),
    id,
  );
  await page.waitForTimeout(2500); // more than one check
  await page.mouse.up();
  await expect(scoreOf(page).first()).toHaveText("1");
  await expect(page.locator("#live")).toContainText("Bruno Vidal · Saque: Dentro");
});

test("the result does not depend on the order in which events arrive", async ({ page }) => {
  const result = await page.evaluate(() => {
    const point = (set_number, rally, won) => ({ kind: "point", set_number, rally, won });
    const events = [
      point(1, 1, false),
      point(1, 2, true),
      { kind: "rotation", set_number: 1, rally: 3, rotation: 4, serving: false },
      point(1, 3, true),
      { kind: "set_end", set_number: 1 },
      point(2, 1, true),
    ];
    const build = (timeline) => {
      const base = { id: "x", fecha: "2026-12-20", rival: "R", lugar: "Local", status: "live", actions: [] };
      const { sets, score, rotation, serving, favor, rallies } = window.Events.fromRecord({ ...base, timeline }, {});
      return JSON.stringify({ sets, score, rotation, serving, favor, rallies });
    };
    const results = new Set();
    for (let i = 0; i < 200; i++) results.add(build([...events].sort(() => Math.random() - 0.5)));
    return [...results];
  });
  expect(result).toHaveLength(1);
  expect(JSON.parse(result[0])).toMatchObject({ sets: [[2, 1]], score: [1, 0], rotation: 3, serving: true, favor: 1 });
});

test("what was logged without connection still counts if someone finishes first", async ({
  page,
  browser,
  backend,
  baseURL,
  context,
}) => {
  const other = await join({ browser, backend, baseURL });
  await plusOne(other);
  await expect(scoreOf(page).first()).toHaveText("1");
  const cut = (route) => route.abort("internetdisconnected");
  await context.route("**/rest/v1/**", cut);
  await press(page, "Defensa", "Con continuación");
  await expect(page.locator("#live .live-alert")).toContainText("1 cambio por enviar");
  // Finishing with changes not sent is not allowed here, but another person can do it.
  await page.getByRole("button", { name: "Finalizar", exact: true }).click();
  await expect(page.locator("#live")).toBeVisible();
  await other.getByRole("button", { name: "Finalizar", exact: true }).click();
  await expect(other.locator("#live")).toBeHidden();
  await context.unroute("**/rest/v1/**", cut);
  await expect(page.locator("#live")).toBeHidden({ timeout: 15000 });
  await expectMatch(page, {
    live: false,
    parciales: "1-0",
    jugadores: { "alex-moreno": { defensa: [1, 0, 0] } },
  });
  await other.context().close();
});

// ---- The six on court
const SIX = ["Álex Moreno", "Bruno Vidal", "Carlos Ferrer", "Eric Navarro", "Fabio Serrano", "Gael Romero"];
const zone = (page, n) => page.locator("#live .court").getByRole("button", { name: new RegExp(`^Z${n}\\b`) });
const expectCourt = async (page, names) => {
  for (const [i, name] of names.entries()) await expect(zone(page, i + 1)).toHaveAttribute("title", name);
};
const choose = async (page, names) => {
  for (const name of names) await page.locator("#live .picker").getByRole("button", { name }).click();
};
async function startWithSix(page) {
  await page.getByRole("button", { name: "Elegir los 6 en pista" }).click();
  await expect(page.getByRole("button", { name: "Faltan 6" })).toBeDisabled();
  await choose(page, SIX);
  await page.getByRole("button", { name: "Guardar los 6" }).click();
  await expectCourt(page, SIX);
}

test("the court rotates by itself and only shows who is playing", async ({ page }) => {
  await startWithSix(page);
  await expect(page.locator("#live .turn")).toHaveText("R1 · Saca Álex Moreno");
  await zone(page, 1).click();
  await press(page, "Saque", "Fuera");
  await expect(page.locator("#live .turn")).toHaveText("R1 · Saca el rival");
  await expectCourt(page, SIX);
  await zone(page, 4).click();
  await press(page, "Ataque", "Punto");
  // Everybody moves one zone: who was in 2 serves now.
  await expect(page.locator("#live .turn")).toHaveText("↻ Hemos rotado · R6 · Saca Bruno Vidal");
  await expectCourt(page, [...SIX.slice(1), SIX[0]]);
  // The next point with our serve does not rotate.
  await plusOne(page);
  await expect(page.locator("#live .turn")).toHaveText("R6 · Saca Bruno Vidal");
  await expectMatch(page, {
    jugadores: { "alex-moreno": { saque: [0, 0, 1] }, "eric-navarro": { ataque: [1, 0, 0, 0] } },
  });
  // Cancelling the point takes the rotation back, and a correction moves the court.
  await page.getByRole("button", { name: "Deshacer" }).click();
  await page.getByRole("button", { name: "Deshacer" }).click();
  await expectCourt(page, SIX);
  await page.getByRole("button", { name: "‹" }).click();
  await expectCourt(page, [...SIX.slice(1), SIX[0]]);
  await page.reload();
  await expectCourt(page, [...SIX.slice(1), SIX[0]]);
});

test("a substitution keeps the zone, and can be cancelled", async ({ page }) => {
  await startWithSix(page);
  await zone(page, 3).click();
  await page.locator("#live h4").last().scrollIntoViewIfNeeded();
  await page.getByRole("button", { name: "Cambio", exact: true }).click();
  await expect(page.locator("#live").getByText("¿Quién sale?")).toBeInViewport();
  await zone(page, 3).click();
  await expect(page.locator("#live")).toContainText("Sale Carlos Ferrer. ¿Quién entra?");
  await choose(page, ["Kevin Rubio"]);
  await expect(zone(page, 3)).toHaveAttribute("title", "Kevin Rubio");
  // The one who comes in takes over as the selected player.
  await press(page, "Bloqueo", "Toque");
  await expect(page.locator("#live .recent")).toContainText("Cambio: entra Kevin Rubio por Carlos Ferrer");
  await expectMatch(page, { jugadores: { "kevin-rubio": { bloqueo: [0, 1, 0] } } });
  await page
    .locator("#live .recent .line", { hasText: "Cambio: entra" })
    .getByRole("button", { name: "Anular" })
    .click();
  await expectCourt(page, SIX);
  // The libero does not need a substitution.
  await page.locator("#live .picker").getByRole("button", { name: "Daniel Ortega" }).click();
  await press(page, "Defensa", "Con continuación");
  await expectMatch(page, { jugadores: { "daniel-ortega": { defensa: [1, 0, 0] } } });
});

test("the court is shared: two people substitute at once", async ({ page, browser, backend, baseURL }) => {
  const other = await join({ browser, backend, baseURL });
  await startWithSix(page);
  await expectCourt(other, SIX);
  const swap = async (p, n, name) => {
    await p.getByRole("button", { name: "Cambio", exact: true }).click();
    await zone(p, n).click();
    await choose(p, [name]);
  };
  await Promise.all([swap(page, 3, "Kevin Rubio"), swap(other, 2, "Hugo Martín")]);
  const now = [SIX[0], "Hugo Martín", "Kevin Rubio", ...SIX.slice(3)];
  for (const p of [page, other]) await expectCourt(p, now);
  // The same one logged by both counts once.
  await Promise.all([swap(page, 6, "Javier Gil"), swap(other, 6, "Javier Gil")]);
  for (const p of [page, other]) await expectCourt(p, [...now.slice(0, 5), "Javier Gil"]);
  await other.context().close();
});

test("each set asks for its lineup, starting from the last one", async ({ page }) => {
  await startWithSix(page);
  await plusOne(page, false);
  await plusOne(page); // rotates
  await plusOne(page);
  await page.getByRole("button", { name: /Sumar set/ }).click();
  await expect(page.locator("#live")).toContainText("¿Quién empieza el set 2?");
  await expectCourt(page, SIX);
  // One is changed before starting.
  await zone(page, 2).click();
  await choose(page, ["Nico Delgado"]);
  await page.getByRole("button", { name: "Guardar los 6" }).click();
  await expectCourt(page, [SIX[0], "Nico Delgado", ...SIX.slice(2)]);
  await expectMatch(page, { rotation: 1, score: [0, 0] });
});

test("the setter marks the rotation wherever they start", async ({ page }) => {
  await page.getByRole("button", { name: "Elegir los 6 en pista" }).click();
  const order = [...SIX.slice(3), ...SIX.slice(0, 3)];
  await choose(page, order);
  await expect(page.locator("#live").getByLabel(/Colocador/)).toHaveValue("alex-moreno");
  await page.getByRole("button", { name: "Guardar los 6" }).click();
  await expectCourt(page, order);
  await expectMatch(page, { rotation: 4 });
});
