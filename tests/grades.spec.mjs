import { readFile } from "node:fs/promises";
import { test, expect, signIn, stored, addMatch } from "./support/supabase.mjs";

const match = (jugadores, extra = {}) => ({
  parciales: "",
  id: "1",
  fecha: "2026-12-10",
  rival: "Rival A",
  lugar: "Local",
  favor: 3,
  contra: 0,
  jugadores,
  ...extra,
});
const csv = (page, text) =>
  page.locator("#file").setInputFiles({ name: "p.csv", mimeType: "text/csv", buffer: Buffer.from(text) });
const row = (page, skill) => page.locator("#detail tr", { hasText: skill });
const nameHeading = (page) => page.locator("#detail h2").first();
const HEAD = "nombre;dorsal;posicion;saque;recepcion;bloqueo;defensa;colocacion;ataque";

// Opens the app as staff with the given matches and, optionally, another squad.
async function open(page, matches = [], squad) {
  await page.goto("/#jugadores");
  await signIn(page);
  await expect(nameHeading(page)).toHaveText("Álex Moreno");
  if (squad) {
    await csv(page, squad);
    await expect(page.getByRole("status")).toContainText("Jugadores importados");
  }
  for (const m of matches) await addMatch(page, m);
  if (!matches.length) return;
  await page.reload();
  await expect(nameHeading(page)).toBeVisible();
}

test("match effects are added to the base grade", async ({ page }) => {
  await open(
    page,
    [match({ "persona-uno": { ataque: [8, 5, 2, 1], recepcion: [2, 3, 1, 1] } })],
    `${HEAD}\nPersona Uno;1;Opuesto;60;60;60;60;60;70`,
  );
  await expect(nameHeading(page)).toHaveText("Persona Uno");
  await expect(row(page, "Ataque")).toContainText("71,5"); // 70 + 8 x 0.3 - 3 x 0.3
  await expect(row(page, "Recepción")).toContainText("60,1"); // 60 + 5 x 0.1 - 0.1 - 0.3
});

test("renaming a player through the CSV keeps the history", async ({ page }) => {
  await open(page, [match({ "alex-moreno": { saque: [4, 0, 0] } })]);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Descargar plantilla CSV" }).click();
  const text = await readFile(await (await download).path(), "utf8");
  await csv(page, text.replace("Álex Moreno", "Alejandro Moreno"));
  await expect(nameHeading(page)).toHaveText("Alejandro Moreno");
  await expect(row(page, "Saque")).toContainText("+1,2");
  await page.getByRole("link", { name: "Equipo", exact: true }).click();
  await expect(page.locator("#v-equipo .mvp")).toContainText("Alejandro Moreno");
});

test("warns when players with matches leave the squad", async ({ page }) => {
  await open(page, [match({ "alex-moreno": { saque: [4, 0, 0] } })]);
  await csv(page, "nombre\nOtra Persona");
  await expect(page.getByRole("status")).toContainText("no están en la plantilla: Álex Moreno");
});

test("weekly MVP depends on the match, not on the overall grade", async ({ page }) => {
  const strong = { "persona-uno": { ataque: [2, 8, 3, 0] }, "persona-dos": { ataque: [9, 3, 1, 0] } };
  const squad = `${HEAD}\nPersona Uno;1;Opuesto;95;95;95;95;95;95\nPersona Dos;2;Opuesto;40;40;40;40;40;40`;
  await open(page, [match(strong)], squad);
  await expect(page.locator("#roster")).toContainText("Persona Dos");
  await page.getByRole("link", { name: "Equipo", exact: true }).click();
  await expect(page.locator("#v-equipo .mvp h3")).toHaveText("Persona Dos");
  await expect(page.locator("#v-equipo .mvp")).toContainText("7,7"); // 5.25 + 2.7 - 0.3 = 7.65
});

test("staff can set base grades and training adjustments", async ({ page }) => {
  await open(page);
  const base = page.locator(".base-form");
  await base.getByLabel("Defensa").fill("80");
  await base.getByRole("button").click();
  await expect(page.getByRole("status")).toContainText("Notas base guardadas.");
  const form = page.locator(".adjust-form");
  await form.getByLabel("Fundamento").selectOption("defensa");
  await form.getByLabel("Cambio").fill("-2.5");
  await form.getByLabel("Motivo").fill("Motivo privado");
  await form.getByRole("button").click();
  await expect(row(page, "Defensa")).toContainText("77,5");
  await page.reload();
  await expect(row(page, "Defensa")).toContainText("77,5");
  await page.getByRole("button", { name: "Salir" }).click();
  await expect(page.getByLabel("Correo", { exact: true })).toBeVisible();
  await signIn(page, "player");
  await expect(row(page, "Defensa")).toContainText("77,5");
  await expect(page.locator(".staff")).toHaveCount(0);
  expect((await stored(page)).adjustments).toMatchObject([{ value: -2.5, motivo: "" }]);
});

test("a full backup restores squad, matches and adjustments", async ({ page }) => {
  await open(page, [match({ "alex-moreno": { saque: [4, 0, 0] } })]);
  await csv(page, "nombre\nÁlex Moreno\nOtra Persona");
  await page.locator(".base-form").getByLabel("Saque").fill("70");
  await page.locator(".base-form").getByRole("button").click();
  await expect(page.getByRole("status")).toContainText("Notas base guardadas.");
  await page.locator(".adjust-form").getByLabel("Cambio").fill("1");
  await page.locator(".adjust-form").getByLabel("Motivo").fill("Buen entrenamiento");
  await page.locator(".adjust-form").getByRole("button").click();
  await expect(row(page, "Saque")).toContainText("72,2");
  await page.getByRole("link", { name: "Partidos", exact: true }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Descargar copia" }).click();
  const buffer = await readFile(await (await download).path());

  await page.getByRole("button", { name: "Borrar" }).click();
  await expect(page.locator("#matches")).toContainText("Todavía no hay partidos");
  await page.locator("#restore").setInputFiles({ name: "copia.json", mimeType: "application/json", buffer });
  await expect(page.getByRole("status")).toContainText("Copia recuperada");
  await expect(page.locator("#matches")).toContainText("Rival A");
  const data = await stored(page);
  expect(data.players).toHaveLength(2);
  expect(data.adjustments).toMatchObject([{ player: "alex-moreno", value: 1, motivo: "Buen entrenamiento" }]);
  await page.getByRole("link", { name: "Jugadores", exact: true }).click();
  await expect(row(page, "Saque")).toContainText("72,2");
});

test("the MVP of the week has a card for Instagram, also for the players", async ({
  page,
  browser,
  backend,
  baseURL,
}) => {
  await page.goto("/");
  await signIn(page);
  await expect(page.getByRole("link", { name: "Equipo", exact: true })).toBeVisible();
  const match = (id, fecha, jugadores) => ({
    id,
    fecha,
    rival: `Rival ${id}`,
    lugar: "Local",
    favor: 3,
    contra: 0,
    jugadores,
  });
  await addMatch(
    page,
    match("a", "2026-12-15", { "bruno-vidal": { defensa: [6, 0, 0] }, "alex-moreno": { ataque: [5, 0, 0, 0] } }),
  );
  await addMatch(page, match("b", "2026-12-20", { "bruno-vidal": { defensa: [30, 0, 0] } }));

  const context = await browser.newContext({ baseURL });
  await backend.connect(context);
  const player = await context.newPage();
  await player.goto("/");
  await signIn(player, "player");
  await player.getByRole("button", { name: "Tarjeta para Instagram" }).click();
  const dialog = player.getByRole("dialog");
  await expect(dialog.getByLabel("Jugador")).toContainText("(MVP)");
  await expect(dialog).toContainText("Poner «MVP de la semana»");
  // Both matches are added up, and what stands out is the rating, not the points.
  const mvp = await dialog.getByLabel("Jugador").locator("option").first().textContent();
  expect(mvp).toContain("Bruno Vidal");
  await expect(dialog.getByRole("button", { name: "36 Defensas" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: /Valoración/ })).toHaveAttribute("aria-pressed", "true");
  const download = player.waitForEvent("download");
  await dialog.getByRole("button", { name: "Descargar", exact: true }).click();
  expect((await download).suggestedFilename()).toBe("mvp-semana-2026-12-20.png");
  const size = await player.locator("canvas").evaluate((c) => [c.width, c.height]);
  expect(size).toEqual([1080, 1920]);

  // On a phone the image goes to the share menu.
  const shared = await player.evaluate(async () => {
    let files;
    navigator.canShare = () => true;
    navigator.share = async (data) => (files = data.files);
    [...document.querySelectorAll("dialog button")].find((b) => b.textContent === "Compartir").click();
    while (!files) await new Promise((r) => setTimeout(r, 20));
    return [files[0].name, files[0].type, files[0].size > 10000];
  });
  expect(shared).toEqual(["mvp-semana-2026-12-20.png", "image/png", true]);
  await context.close();
});
