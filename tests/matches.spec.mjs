import { readFile } from "node:fs/promises";
import { test, expect } from "@playwright/test";

const KEY = "radar-equipo:partidos:v1";
const saved = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || "[]"), KEY);
const fillMatch = async (page, rival = "Rival A") => {
  const form = page.locator("#match");
  await form.getByLabel("Fecha").fill("2026-12-20");
  await form.getByLabel("Rival", { exact: true }).fill(rival);
  await page.getByLabel("Sets nuestros").fill("3");
  await page.getByLabel("Sets rival").fill("1");
};
const login = async (page) => {
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.getByLabel("Usuario").fill("admin");
  await page.getByLabel("Contraseña").fill("admin");
  await page.locator("#login-form").getByRole("button", { name: "Entrar" }).click();
};
const jsonFile = (data) => ({
  name: "partidos.json",
  mimeType: "application/json",
  buffer: Buffer.from(JSON.stringify(data)),
});
const match = (jugadores, extra = {}) => ({
  id: "1",
  fecha: "2026-12-01",
  rival: "Rival B",
  lugar: "Local",
  favor: 3,
  contra: 0,
  jugadores,
  ...extra,
});

test.beforeEach(async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.pageErrors = errors;
  page.on("dialog", (d) => d.accept());
  await page.goto("/#partidos");
  await login(page);
  await page.locator("#manual summary").click();
  await expect(page.locator("#sheet")).toContainText("Álex Moreno");
});
test.afterEach(({ page }) => expect(page.pageErrors).toEqual([]));

test("creates, edits and deletes a match", async ({ page }) => {
  await fillMatch(page);
  await page.getByLabel("Álex Moreno, Saque, Ace").fill("3");
  await page.getByLabel("Álex Moreno, Saque, Fuera").fill("1");
  await page.getByRole("button", { name: "Recepción", exact: true }).click();
  await page.getByLabel("Álex Moreno, Recepción, Doble positiva").fill("2");
  await page.getByRole("button", { name: "Guardar partido" }).click();
  await expect(page.locator("#matches")).toContainText("Rival A");
  expect((await saved(page))[0].jugadores).toEqual({ "Álex Moreno": { saque: [3, 0, 1], recepcion: [2, 0, 0, 0] } });

  await page.reload();
  await page.getByRole("link", { name: "Equipo", exact: true }).click();
  await expect(page.locator("#v-equipo tr", { hasText: "Álex Moreno" }).last()).toContainText("+6");
  await expect(page.locator("#v-equipo .mvp")).toContainText("Álex Moreno");

  await page.getByRole("link", { name: "Partidos", exact: true }).click();
  await page.getByRole("button", { name: "Editar" }).click();
  await page.locator("#match").getByLabel("Rival", { exact: true }).fill("Rival C");
  await page.getByRole("button", { name: "Guardar partido" }).click();
  await expect(page.locator("#matches")).toContainText("Rival C");
  expect(await saved(page)).toHaveLength(1);

  await page.getByRole("button", { name: "Borrar" }).click();
  await expect(page.locator("#matches")).toContainText("Todavía no hay partidos grabados.");
  expect(await saved(page)).toEqual([]);
});

test("does not save invalid counts from a hidden tab", async ({ page }) => {
  await fillMatch(page);
  await page.getByLabel("Álex Moreno, Saque, Ace").fill("-3");
  await page.getByRole("button", { name: "Ataque", exact: true }).click();
  await expect(page.getByLabel("Álex Moreno, Saque, Ace")).toBeVisible();
  await page.getByRole("button", { name: "Guardar partido" }).click();
  expect(await saved(page)).toEqual([]);
});

test("detects and fixes every problem in the faulty Excel", async ({ page }) => {
  await page.locator("#excel").setInputFiles("tests/fixtures/partido-prueba-con-errores.xlsx");
  const box = page.locator("#import");
  const row = (n) => box.locator("fieldset", { hasText: `Fila ${n}:` });
  await expect(box).toContainText('Columna no reconocida: "Aces extra".');
  await expect(box.locator("fieldset")).toHaveCount(6);
  await expect(row(6)).toContainText('jugador desconocido "Jugador Fantasma"');
  await expect(row(7)).toContainText("el dorsal 7 no es de Fabio Serrano");
  await expect(row(8)).toContainText("Álex Moreno está repetido");

  await box.getByLabel('Columna "Aces extra"').selectOption({ label: "Ignorar" });
  await row(3).getByRole("textbox").fill("2");
  await row(4).getByRole("textbox").fill("1");
  await row(5).getByRole("textbox").fill("2");
  await row(6).getByRole("combobox").selectOption({ label: "Descartar fila" });
  await row(7).getByRole("combobox").selectOption("Fabio Serrano");
  await box.getByLabel("Sumar las filas repetidas").check();
  await box.getByRole("button", { name: "Aplicar correcciones" }).click();
  await expect(box).toBeEmpty();

  await fillMatch(page);
  await page.getByRole("button", { name: "Guardar partido" }).click();
  await expect(page.locator("#matches")).toContainText("Rival A");
  expect((await saved(page))[0].jugadores).toEqual({
    "Álex Moreno": { saque: [3, 5, 1], colocacion: [4, 0, 0] },
    "Bruno Vidal": { saque: [2, 0, 0], ataque: [6, 0, 0, 0] },
    "Carlos Ferrer": { bloqueo: [3, 1, 0] },
    "Daniel Ortega": { recepcion: [0, 2, 0, 0], defensa: [7, 0, 0] },
    "Fabio Serrano": { ataque: [5, 0, 2, 0] },
  });
});

test("template has the expected columns", async ({ page }) => {
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Descargar plantilla de partido" }).click();
  const bytes = [...(await readFile(await (await download).path()))];
  const rows = await page.evaluate((data) => {
    const book = window.XLSX.read(new Uint8Array(data), { type: "array" });
    return window.XLSX.utils.sheet_to_json(book.Sheets.Partido, { header: 1 });
  }, bytes);
  expect(rows).toHaveLength(19);
  expect(rows[0]).toHaveLength(22);
  expect(rows[0].slice(0, 3)).toEqual(["Dorsal", "Jugador", "Saque: Ace"]);
});

test("backup can be downloaded and restored", async ({ page }) => {
  const data = [match({ "Álex Moreno": { ataque: [4, 1, 2] } }, { v: 2 })];
  await page.locator("#restore").setInputFiles(jsonFile(data));
  await expect(page.locator("#matches")).toContainText("Rival B");

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Descargar copia" }).click();
  expect(JSON.parse(await readFile(await (await download).path(), "utf8"))).toEqual(data);
});

test("old matches are migrated and invalid backups are rejected", async ({ page }) => {
  await page.locator("#restore").setInputFiles(jsonFile([match({ "Álex Moreno": { recepcion: [5, 2] } })]));
  await expect(page.locator("#matches")).toContainText("Rival B");
  const [old] = await saved(page);
  expect(old.v).toBe(2);
  expect(old.jugadores).toEqual({ "Álex Moreno": { recepcion: [5, 0, 0, 2] } });

  await page.locator("#restore").setInputFiles(jsonFile([{ foo: 1 }]));
  await expect(page.getByRole("status")).toContainText("no es una copia de partidos válida");
  expect(await saved(page)).toHaveLength(1);
});

test("imports a player CSV with the old English columns", async ({ page }) => {
  await page.getByRole("link", { name: "Jugadores", exact: true }).click();
  const csv = "nombre;dorsal;power;jump;stamina;strategy;technique;speed\nJugador Prueba;5;10;20;30;40;50;60";
  await page.locator("#file").setInputFiles({ name: "old.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await expect(page.locator("#detail h2").first()).toHaveText("Jugador Prueba");
  const players = await page.evaluate(() => JSON.parse(localStorage.getItem("radar-equipo:v1")).players);
  expect(players[0]).toMatchObject({
    saque: 10,
    recepcion: 20,
    bloqueo: 30,
    defensa: 40,
    colocacion: 50,
    ataque: 60,
  });
});

test("player CSV works without base grades and rejects incomplete ones", async ({ page }) => {
  await page.getByRole("link", { name: "Jugadores", exact: true }).click();
  const upload = (text) =>
    page.locator("#file").setInputFiles({ name: "p.csv", mimeType: "text/csv", buffer: Buffer.from(text) });
  await upload("nombre;dorsal\nSin Base;5");
  await expect(page.locator("#detail h2").first()).toHaveText("Sin Base");
  await page.reload();
  await expect(page.locator("#detail h2").first()).toHaveText("Sin Base");
  await upload("nombre;saque\nOtra Persona;50");
  await expect(page.getByRole("status")).toContainText("Faltan columnas obligatorias");
});

test("old attack counts and hand-edited set scores are kept", async ({ page }) => {
  const sets = [
    [25, 20],
    [25, 21],
    [25, 22],
  ];
  const data = match({ "Álex Moreno": { ataque: [4, 1, 2] } }, { v: 2, sets, parciales: "25-20 25-21 25-22" });
  await page.locator("#restore").setInputFiles(jsonFile([data]));
  await page.getByRole("button", { name: "Editar" }).click();
  await page.getByLabel("Parciales").fill("25-20 25-21 25-10");
  await page.getByRole("button", { name: "Guardar partido" }).click();
  await page.getByRole("link", { name: "Ver", exact: true }).click();
  await expect(page.locator("#viewer")).toContainText("25-10");
  expect((await saved(page))[0].jugadores["Álex Moreno"].ataque.slice(0, 3)).toEqual([4, 1, 2]);
});
