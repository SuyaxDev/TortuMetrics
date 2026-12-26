import { test, expect, emailLink, recoveryLink, signIn, stored } from "./support/supabase.mjs";

test("nothing is visible or requested without an account", async ({ page, backend }) => {
  await page.goto("/#jugadores");
  await expect(page.getByLabel("Correo", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Equipo" })).toBeHidden();
  await expect(page.locator("body")).not.toContainText("Álex Moreno");
  await signIn(page, "staff", "wrong");
  await expect(page.getByRole("alert")).toHaveText("Correo o contraseña incorrectos.");
  expect(backend.requests.filter((r) => r.includes("/rest/"))).toEqual([]);
});

test("an account without role is told to ask for one", async ({ page }) => {
  await page.goto("/");
  await signIn(page, "norole");
  await expect(page.getByRole("heading", { name: "Tu cuenta todavía no tiene acceso" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Equipo" })).toBeHidden();
  await page.getByRole("button", { name: "Salir" }).click();
  await expect(page.getByLabel("Correo", { exact: true })).toBeVisible();
});

test("players see the team and the database rejects their changes", async ({ page }) => {
  await page.goto("/#jugadores");
  await signIn(page, "player");
  await expect(page.locator("#roster li")).toHaveCount(18);
  await expect(page.getByText("Importar CSV / Excel")).toBeHidden();
  await page.getByRole("link", { name: "Partidos", exact: true }).click();
  await expect(page.getByRole("button", { name: "Empezar partido" })).toBeHidden();
  // Even calling the code directly.
  const tries = await page.evaluate(async () => {
    const result = (task) =>
      task.then(
        () => "saved",
        (err) => err.message,
      );
    const match = { id: "x", fecha: "2026-12-20", rival: "R", lugar: "Local", favor: 3, contra: 0, jugadores: {} };
    return [
      await result(window.Cloud.saveMatch(match)),
      await result(window.Cloud.savePlayer("alex-moreno", { saque: 100 })),
      await result(window.Cloud.saveSquad([])),
      await result(window.Cloud.saveMatchNote("x", "n")),
      await result(window.Cloud.addNote("alex-moreno", "n")),
    ];
  });
  expect(
    tries.every((t) => /permiso/.test(t)),
    tries.join(),
  ).toBe(true);
});

test("the session survives a reload and ends with Salir", async ({ page }) => {
  await page.goto("/#jugadores");
  await signIn(page);
  await expect(page.locator("#roster li")).toHaveCount(18);
  await page.reload();
  await expect(page.locator("#roster li")).toHaveCount(18);
  await page.getByRole("button", { name: "Salir" }).click();
  await expect(page.getByLabel("Correo", { exact: true })).toBeVisible();
  await expect(page.locator("body")).not.toContainText("Álex Moreno");
});

test("importing the squad keeps what the file leaves blank", async ({ page }) => {
  await page.goto("/#jugadores");
  await signIn(page);
  await expect(page.locator("#roster li")).toHaveCount(18);
  const before = (await stored(page)).players.find((p) => p.id === "alex-moreno");
  const csv = "nombre;dorsal;nota\nÁlex Moreno;99;Comentario privado\nPersona Nueva;50;";
  await page.locator("#file").setInputFiles({ name: "p.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await expect(page.locator("#roster li")).toHaveCount(2);
  const data = await stored(page);
  expect(data.players[0]).toMatchObject({ dorsal: "99", saque: before.saque, posicion: before.posicion });
  expect(data.everyone).toHaveLength(19);
  await expect(page.locator("#detail .notes")).toContainText("Comentario privado"); // for the staff
});

test("photos are uploaded and replaced", async ({ page, backend }) => {
  await page.goto("/#jugadores");
  await signIn(page);
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
    "base64",
  );
  const upload = () =>
    page.locator("#detail .camera input").setInputFiles({ name: "f.png", mimeType: "image/png", buffer: png });
  await upload();
  await expect(page.getByRole("status")).toContainText("Foto guardada.");
  const first = await page.locator("#detail .shirt img").getAttribute("src");
  expect(first).toContain("/object/sign/photos/alex-moreno-");
  await upload();
  await expect(page.locator("#detail .shirt img")).not.toHaveAttribute("src", first);
  expect(backend.requests).toContain("DELETE /storage/v1/object/photos");
});

test("a new team starts empty", async ({ page, db }) => {
  await db.exec("truncate public.players cascade");
  await page.goto("/");
  await signIn(page);
  await expect(page.locator("#v-equipo")).toContainText("Todavía no hay partidos grabados.");
  await page.getByRole("link", { name: "Jugadores", exact: true }).click();
  await expect(page.locator("#detail")).toContainText("Importa la plantilla");
});

test("data from the previous version can be moved to the shared database", async ({ page }) => {
  await page.goto("/#partidos");
  await page.evaluate(() => {
    const save = (key, value) => localStorage.setItem(`radar-equipo:${key}`, JSON.stringify(value));
    const jugadores = { "Persona Uno": { saque: [4, 0, 0] }, "Persona Dos": { ataque: [1, 0, 0, 0] } };
    const match = { v: 2, id: "1", fecha: "2026-12-01", rival: "Rival A", lugar: "Local", favor: 3, contra: 1 };
    save("v1", { players: [{ nombre: "Persona Uno", dorsal: "7", foto: "data:image/png;base64,iVBORw0KGgo=" }] });
    save("partidos:v1", [{ ...match, jugadores }]);
    save("ajustes:v1", [{ id: "a", player: "persona-uno", key: "saque", value: 2, fecha: "2026-12-02", motivo: "M" }]);
  });
  await signIn(page);
  await page.getByRole("button", { name: "Subir los datos guardados en este navegador" }).click();
  await expect(page.locator("#matches")).toContainText("Rival A");
  await expect(page.locator("#legacy")).toBeHidden();
  const data = await stored(page);
  expect(data.players).toMatchObject([
    { id: "persona-uno", dorsal: "7", foto: expect.stringMatching(/^persona-uno-/) },
  ]);
  expect(data.matches[0].jugadores).toEqual({
    "persona-uno": { saque: [4, 0, 0] },
    "persona-dos": { ataque: [1, 0, 0, 0] },
  });
  expect(data.matches[0].nombres["persona-dos"]).toBe("Persona Dos");
  expect(data.adjustments).toHaveLength(1);
  expect(await page.evaluate(() => localStorage.getItem("radar-equipo:v1"))).toBeNull();
});

test("a finished live match survives a backup with its sets and rotations", async ({ page }) => {
  await page.goto("/#partidos");
  await signIn(page);
  await expect(page.locator("#matches")).toContainText("Todavía no hay partidos");
  const rallies = [
    { set: 1, r: 1, serving: true, won: true },
    { set: 2, r: 3, serving: false, won: true },
  ];
  const match = { v: 3, id: "m1", fecha: "2026-12-01", rival: "Rival A", lugar: "Local", favor: 2, contra: 0 };
  const sets = [
    [1, 0],
    [1, 0],
  ];
  const full = { ...match, jugadores: {}, nombres: {}, sets, parciales: "1-0 1-0", rallies, notas: "Táctica" };
  await page
    .locator("#restore")
    .setInputFiles({ name: "c.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify([full])) });
  await expect(page.locator("#matches")).toContainText("Rival A");
  expect((await stored(page)).matches).toMatchObject([full]);
});

test("a save that fails is reported and the form is kept", async ({ page, backend }) => {
  await page.goto("/#partidos");
  await signIn(page);
  await page.locator("#manual summary").click();
  await page.locator("#match").getByLabel("Fecha").fill("2026-12-20");
  await page.locator("#match").getByLabel("Rival", { exact: true }).fill("Rival A");
  await page.getByLabel("Sets nuestros").fill("3");
  await page.getByLabel("Sets rival").fill("1");
  backend.offline = true;
  await page.getByRole("button", { name: "Guardar partido" }).click();
  await expect(page.getByRole("status")).toContainText("No se ha guardado");
  await expect(page.locator("#match").getByLabel("Rival", { exact: true })).toHaveValue("Rival A");
  backend.offline = false;
  await page.getByRole("button", { name: "Guardar partido" }).click();
  await expect(page.locator("#matches")).toContainText("Rival A");
  expect((await stored(page)).matches).toHaveLength(1);
});

const fillPassword = async (page, next, repeated = next, current) => {
  const form = page.locator("#password-form");
  if (current) await form.getByLabel("Contraseña actual").fill(current);
  await form.getByLabel("Contraseña nueva").fill(next);
  await form.getByLabel("Repite la nueva").fill(repeated);
  await form.getByRole("button", { name: "Guardar contraseña" }).click();
};

test("the password can be changed, knowing the current one", async ({ page }) => {
  await page.goto("/");
  await signIn(page, "player");
  await page.getByRole("button", { name: "Contraseña", exact: true }).click();
  const error = page.locator("#password-error");
  await fillPassword(page, "una-clave-nueva", "otra-distinta", "test-password");
  await expect(error).toHaveText("Las dos contraseñas nuevas no coinciden.");
  await fillPassword(page, "una-clave-nueva", "una-clave-nueva", "mal");
  await expect(error).toHaveText("La contraseña actual no es correcta.");
  await fillPassword(page, "una-clave-nueva", "una-clave-nueva", "test-password");
  await expect(page.locator("#message")).toContainText("Contraseña cambiada.");
  await page.getByRole("button", { name: "Salir" }).click();
  await signIn(page, "player");
  await expect(page.getByRole("alert")).toHaveText("Correo o contraseña incorrectos.");
  await signIn(page, "player", "una-clave-nueva");
  await expect(page.getByRole("link", { name: "Equipo" })).toBeVisible();
});

test("a forgotten password is recovered with the link of an email", async ({ page, backend, baseURL }) => {
  await page.goto("/");
  await page.getByLabel("Correo", { exact: true }).fill("staff@example.test");
  await page.getByRole("button", { name: "He olvidado mi contraseña" }).click();
  await expect(page.getByLabel("Correo de tu cuenta")).toHaveValue("staff@example.test");
  await page.getByRole("button", { name: "Enviar enlace" }).click();
  await expect(page.locator("#forgot-sent")).toContainText("Si hay una cuenta con ese correo");
  expect(backend.recovery).toMatchObject({ email: "staff@example.test", to: `${baseURL}/` });

  await page.goto("about:blank");
  await page.goto(recoveryLink());
  await expect(page.getByRole("heading", { name: "Elige tu contraseña" })).toBeVisible();
  // Nothing of the team until there is a new password.
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "Elige tu contraseña" })).toBeVisible();
  await expect(page.locator("body")).not.toContainText("Álex Moreno");
  expect(page.url()).not.toContain("access_token");
  await fillPassword(page, "una-clave-nueva");
  await expect(page.getByRole("link", { name: "Equipo" })).toBeVisible();
  await page.getByRole("button", { name: "Salir" }).click();
  await signIn(page, "staff", "una-clave-nueva");
  await expect(page.getByRole("link", { name: "Equipo" })).toBeVisible();
});

test("an expired link explains what to do", async ({ page }) => {
  await page.goto("/#error=access_denied&error_code=otp_expired&error_description=x");
  await expect(page.getByRole("alert")).toContainText("ha caducado");
  await expect(page.getByLabel("Correo", { exact: true })).toBeVisible();
});

const newAccount = async (page, code) => {
  const form = page.locator("#signup-form");
  await form.getByLabel("Nombre y apellido").fill("Persona Nueva");
  await form.getByLabel("Tu correo").fill("new@example.test");
  await form.getByLabel("Elige una contraseña").fill("una-clave-nueva");
  if (code) await form.getByLabel("Código del equipo").fill(code);
  await form.getByRole("button", { name: "Crear mi cuenta" }).click();
  await expect(page.locator("#signup-sent")).toContainText("confirmar tu cuenta");
};
const openAccounts = async (page) => {
  await page.goto("/#jugadores");
  await signIn(page);
  await page.getByRole("button", { name: "Cuentas" }).click();
  await expect(page.getByLabel("Enlace de invitación")).toBeVisible();
};

test("an invited person joins as a player and the staff can change the role", async ({
  page,
  browser,
  backend,
  baseURL,
}) => {
  await openAccounts(page);
  await expect(page.getByLabel("Rol de Ana")).toBeDisabled(); // their own
  const invitation = await page.getByLabel("Enlace de invitación").inputValue();
  expect(invitation).toMatch(new RegExp(`^${baseURL}/#registro-[0-9A-F]{10}$`));

  const context = await browser.newContext({ baseURL });
  await backend.connect(context);
  const guest = await context.newPage();
  await guest.goto(invitation);
  await newAccount(guest);
  await guest.goto("about:blank");
  await guest.goto(emailLink(backend.accounts["new@example.test"], "signup"));
  await expect(guest.getByRole("link", { name: "Equipo" })).toBeVisible();
  await guest.goto("/#jugadores");
  await expect(guest.locator("#roster li")).toHaveCount(18);
  await expect(guest.getByRole("button", { name: "Cuentas" })).toBeHidden();

  // Staff, and then without access.
  await page.getByRole("button", { name: "Cerrar", exact: true }).click();
  await page.getByRole("button", { name: "Cuentas" }).click();
  const role = page.getByLabel("Rol de Persona Nueva");
  await expect(role).toHaveValue("player");
  await role.selectOption("Cuerpo técnico");
  await expect(page.locator("#accounts [role=status]")).toHaveText("Persona Nueva: Cuerpo técnico.");
  await guest.reload();
  await expect(guest.getByRole("button", { name: "Cuentas" })).toBeVisible();
  await role.selectOption("Sin acceso");
  await expect(page.locator("#accounts [role=status]")).toHaveText("Persona Nueva: Sin acceso.");
  await guest.reload();
  await expect(guest.getByRole("heading", { name: "Tu cuenta no tiene acceso" })).toBeVisible();
  await expect(guest.locator("body")).not.toContainText("Álex Moreno");
  await context.close();
});

test("without the right code an account sees nothing until it is written", async ({
  page,
  backend,
  browser,
  baseURL,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await newAccount(page, "MALCODIGO1");
  await page.goto("about:blank");
  await page.goto(emailLink(backend.accounts["new@example.test"], "signup"));
  await expect(page.getByRole("alert")).toContainText("El código del equipo no es correcto");
  await expect(page.getByRole("heading", { name: "Tu cuenta todavía no tiene acceso" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Equipo" })).toBeHidden();

  const context = await browser.newContext({ baseURL });
  await backend.connect(context);
  const staff = await context.newPage();
  staff.on("dialog", (d) => d.accept());
  await openAccounts(staff);
  await expect(staff.locator("#accounts")).toContainText("new@example.test");
  const old = await staff.locator("#accounts strong").textContent();
  await staff.getByRole("button", { name: "Cambiar código" }).click();
  await expect(staff.locator("#accounts [role=status]")).toHaveText("Código cambiado.");
  const code = await staff.locator("#accounts strong").textContent();
  await context.close();

  const form = page.locator("#join-form");
  await expect(form.getByLabel("Nombre y apellido")).toHaveValue("Persona Nueva");
  await form.getByLabel("Código del equipo").fill(old);
  await form.getByRole("button", { name: "Unirme al equipo" }).click();
  await expect(page.getByRole("alert")).toContainText("no es correcto");
  await form.getByLabel("Código del equipo").fill(code);
  await form.getByRole("button", { name: "Unirme al equipo" }).click();
  await expect(page.getByRole("link", { name: "Equipo" })).toBeVisible();
  await expect(page.getByRole("alert")).toBeHidden();
});
