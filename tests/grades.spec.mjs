import { readFile } from "node:fs/promises";
import { test, expect } from "@playwright/test";

const read = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), `radar-equipo:${key}`);
const match = (jugadores, extra = {}) => ({
  v: 2,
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

// Opens the app as staff with the given matches already stored.
async function open(page, matches = []) {
  page.pageErrors = [];
  page.on("pageerror", (e) => page.pageErrors.push(e.message));
  page.on("dialog", (d) => d.accept());
  await page.goto("/#jugadores");
  await page.evaluate((list) => {
    localStorage.setItem("radar-equipo:partidos:v1", JSON.stringify(list));
    sessionStorage.setItem("radar-equipo:usuario", "admin");
  }, matches);
  await page.reload();
  await expect(nameHeading(page)).toHaveText("Álex Moreno");
}
test.afterEach(({ page }) => expect(page.pageErrors).toEqual([]));

test("match effects are added to the base grade", async ({ page }) => {
  await open(page, [match({ "Persona Uno": { ataque: [8, 5, 2, 1], recepcion: [2, 3, 1, 1] } })]);
  await csv(page, `${HEAD}\nPersona Uno;1;Opuesto;60;60;60;60;60;70`);
  await expect(nameHeading(page)).toHaveText("Persona Uno");
  await expect(row(page, "Ataque")).toContainText("71,5"); // 70 + 8 x 0.3 - 3 x 0.3
  await expect(row(page, "Recepción")).toContainText("60,1"); // 60 + 5 x 0.1 - 0.1 - 0.3
  await page.reload();
  await expect(row(page, "Ataque")).toContainText("71,5");
});

test("renaming a player through the CSV keeps the history", async ({ page }) => {
  await open(page, [match({ "Álex Moreno": { saque: [4, 0, 0] } })]);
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
  await open(page, [match({ "Álex Moreno": { saque: [4, 0, 0] } })]);
  await csv(page, "nombre\nOtra Persona");
  await expect(page.getByRole("status")).toContainText("no están en la plantilla: Álex Moreno");
});

test("weekly MVP depends on the match, not on the overall grade", async ({ page }) => {
  const strong = { "Persona Uno": { ataque: [2, 8, 3, 0] }, "Persona Dos": { ataque: [9, 3, 1, 0] } };
  await open(page, [match(strong)]);
  await csv(page, `${HEAD}\nPersona Uno;1;Opuesto;95;95;95;95;95;95\nPersona Dos;2;Opuesto;40;40;40;40;40;40`);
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
  const form = page.locator(".adjust-form");
  await form.getByLabel("Fundamento").selectOption("defensa");
  await form.getByLabel("Cambio").fill("-2.5");
  await form.getByLabel("Motivo").fill("Motivo privado");
  await form.getByRole("button").click();
  await expect(row(page, "Defensa")).toContainText("77,5");
  await page.reload();
  await expect(row(page, "Defensa")).toContainText("77,5");
  await page.getByRole("button", { name: /Salir/ }).click();
  await expect(page.locator(".staff")).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText("Motivo privado");
  await expect(row(page, "Defensa")).toContainText("77,5");
});

test("a full backup restores squad, matches and adjustments", async ({ page }) => {
  await open(page, [match({ "Álex Moreno": { saque: [4, 0, 0] } })]);
  await csv(page, "nombre\nÁlex Moreno\nOtra Persona");
  await page.locator(".base-form").getByLabel("Saque").fill("70");
  await page.locator(".base-form").getByRole("button").click();
  await page.locator(".adjust-form").getByLabel("Cambio").fill("1");
  await page.locator(".adjust-form").getByLabel("Motivo").fill("Buen entrenamiento");
  await page.locator(".adjust-form").getByRole("button").click();
  await expect(row(page, "Saque")).toContainText("72,2");
  await page.getByRole("link", { name: "Partidos", exact: true }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Descargar copia" }).click();
  const buffer = await readFile(await (await download).path());

  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.locator("#matches")).toContainText("Todavía no hay partidos");
  await page.locator("#restore").setInputFiles({ name: "copia.json", mimeType: "application/json", buffer });
  await expect(page.locator("#matches")).toContainText("Rival A");
  expect((await read(page, "v1")).players).toHaveLength(2);
  expect(await read(page, "ajustes:v1")).toHaveLength(1);
  await page.reload();
  await page.getByRole("link", { name: "Jugadores", exact: true }).click();
  await expect(row(page, "Saque")).toContainText("72,2");
});
