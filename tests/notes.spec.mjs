import { test, expect, signIn, stored, addMatch } from "./support/supabase.mjs";

const panel = (page) => page.locator("#detail .notes");
const items = (page) => panel(page).locator("article");
const open = async (page, who = "staff") => {
  await page.goto("/#jugadores");
  await signIn(page, who);
  await expect(page.locator("#roster li")).toHaveCount(18);
};
const match = (id, rival) => ({
  id,
  fecha: "2026-12-10",
  rival,
  lugar: "Local",
  favor: 3,
  contra: 0,
  jugadores: { "alex-moreno": { saque: [1, 0, 0] } },
});

test("staff writes, edits and deletes notes about a player", async ({ page, db }) => {
  await db.exec("update public.profiles set display_name = 'Entrenador' where role = 'staff'");
  await open(page);
  await panel(page).getByLabel("Nuevo apunte").fill("Primera línea\n<b>segunda</b>");
  await panel(page).getByRole("button", { name: "Añadir apunte" }).click();
  await expect(items(page)).toHaveCount(1);
  await expect(items(page)).toContainText("<b>segunda</b>"); // shown as text, never as HTML
  await expect(items(page)).toContainText("Entrenador");
  await expect(panel(page).getByLabel("Nuevo apunte")).toHaveValue("");

  await items(page).getByRole("button", { name: "Editar" }).click();
  await items(page).getByLabel("Editar apunte").fill("Corregido");
  await items(page).getByRole("button", { name: "Guardar" }).click();
  await expect(items(page).locator("p")).toHaveText("Corregido");
  await page.reload();
  await expect(items(page).locator("p")).toHaveText("Corregido");

  // They belong to one player only.
  await page.locator("#roster button").nth(1).click();
  await expect(items(page)).toHaveCount(0);
  await page.locator("#roster button").first().click();
  await items(page).getByRole("button", { name: "Borrar" }).click();
  await expect(items(page)).toHaveCount(0);
  expect((await stored(page)).notes).toEqual([]);
});

test("an unfinished note survives looking at another player and a failed save", async ({ page, backend }) => {
  await open(page);
  const text = panel(page).getByLabel("Nuevo apunte");
  await text.fill("A medias");
  await page.locator("#roster button").nth(1).click();
  await expect(text).toHaveValue("");
  await page.locator("#roster button").first().click();
  await expect(text).toHaveValue("A medias");
  backend.offline = true;
  await panel(page).getByRole("button", { name: "Añadir apunte" }).click();
  await expect(page.getByRole("status")).toContainText("No se ha guardado");
  await expect(text).toHaveValue("A medias");
});

test("the nota column of the CSV becomes a note, only once", async ({ page }) => {
  await open(page);
  const file = {
    name: "p.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("nombre;nota\nÁlex Moreno;Viene del CSV"),
  };
  for (let i = 0; i < 2; i++) {
    await page.locator("#file").setInputFiles(file);
    await expect(page.getByRole("status")).toContainText("Jugadores importados: 1");
    await page.getByRole("button", { name: "Cerrar aviso" }).click();
  }
  await expect(items(page)).toHaveCount(1);
  await expect(items(page)).toContainText("Viene del CSV");
});

test("players never receive private or tactical notes", async ({ page, db }) => {
  await db.exec(`
    insert into public.player_notes (player_id, texto) values ('alex-moreno', 'Apunte secreto');
    insert into public.matches (id, fecha, rival, lugar, status, favor) values ('m1', '2026-12-10', 'Rival A', 'Local', 'complete', 3);
    insert into public.match_notes (match_id, texto) values ('m1', 'Táctica secreta');`);
  await open(page, "player");
  await expect(panel(page)).toHaveCount(0);
  const data = await stored(page);
  expect(data.notes).toEqual([]);
  expect(JSON.stringify(data)).not.toMatch(/secret/);
  await page.goto("/#ver-m1");
  await expect(page.locator("#viewer")).toContainText("vs Rival A");
  await expect(page.locator("#viewer .notes")).toHaveCount(0);
});

test("tactical notes of a finished match can be read and changed", async ({ page }) => {
  await open(page);
  await addMatch(page, match("m1", "Rival A"));
  await page.goto("/#ver-m1");
  await page.reload();
  const notes = page.locator("#viewer").getByLabel("Notas tácticas");
  await notes.fill("Cambiar el sistema de recepción");
  // A live match starting elsewhere must not erase what is being written.
  await page.evaluate(
    async (live) => {
      await window.Cloud.saveMatch({ ...live, live: true });
      document.activeElement.blur();
      window.dispatchEvent(new Event("focus"));
    },
    match("m2", "Rival B"),
  );
  await expect(page.locator("#matches")).toContainText("Rival B", { timeout: 15000 });
  await expect(notes).toHaveValue("Cambiar el sistema de recepción");
  await page.getByRole("button", { name: "Guardar notas" }).click();
  await expect(page.getByRole("status")).toContainText("Notas tácticas guardadas.");
  await page.reload();
  await expect(notes).toHaveValue("Cambiar el sistema de recepción");
});
