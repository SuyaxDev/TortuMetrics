import { test, expect } from "@playwright/test";
import { createDatabase, runAs, USER } from "../support/database.mjs";

const SHARED = ["players", "matches", "match_events", "adjustments", "match_records"];
const PRIVATE = ["adjustment_reasons", "player_notes", "match_notes"];
const DENIED = /permission denied|row-level security/;
let db;

const as = (who, sql, params) => runAs(db, USER[who], sql, params);
const count = async (who, table) => (await as(who, `select * from ${table}`)).rows.length;

test.beforeAll(async () => {
  db = await createDatabase();
  // Everything below is written through the staff permissions.
  await as("staff", "insert into public.players (id, nombre) values ('persona-uno', 'Persona Uno')");
  await as(
    "staff",
    "insert into public.matches (id, fecha, rival, lugar) values ('m1', '2026-12-20', 'Rival', 'Local')",
  );
  await as(
    "staff",
    "insert into public.match_events (match_id, kind, player_id, skill, action_index) values ('m1', 'action', 'persona-uno', 'ataque', 3)",
  );
  await as(
    "staff",
    "insert into public.adjustments (id, player_id, skill, value) values ('00000000-0000-0000-0000-0000000000aa', 'persona-uno', 'saque', 1.5)",
  );
  await as("staff", "insert into public.adjustment_reasons values ('00000000-0000-0000-0000-0000000000aa', 'Motivo')");
  await as("staff", "insert into public.player_notes (player_id, texto) values ('persona-uno', 'Apunte')");
  await as("staff", "insert into public.match_notes (match_id, texto) values ('m1', 'Táctica')");
  await as("staff", "insert into storage.objects (bucket_id, name) values ('photos', 'persona-uno.jpg')");
});
test.afterAll(() => db.close());

test("staff reads everything", async () => {
  for (const t of [...SHARED, ...PRIVATE]) expect(await count("staff", `public.${t}`), t).toBe(1);
  expect(await count("staff", "public.profiles")).toBe(3);
  expect(await count("staff", "storage.objects")).toBe(1);
});

test("players read shared data but no private notes", async () => {
  for (const t of SHARED) expect(await count("player", `public.${t}`), t).toBe(1);
  for (const t of PRIVATE) expect(await count("player", `public.${t}`), t).toBe(0);
  expect(await count("player", "public.profiles")).toBe(1);
  expect(await count("player", "storage.objects")).toBe(1);
});

test("players cannot write or promote themselves", async () => {
  await expect(as("player", "insert into public.players (id, nombre) values ('x', 'X')")).rejects.toThrow(DENIED);
  await expect(
    as("player", "insert into public.match_events (match_id, kind, won) values ('m1', 'point', true)"),
  ).rejects.toThrow(DENIED);
  await expect(
    as("player", "insert into storage.objects (bucket_id, name) values ('photos', 'x.jpg')"),
  ).rejects.toThrow(DENIED);
  for (const sql of [
    "update public.profiles set role = 'staff'",
    "update public.players set saque = 100",
    "delete from public.matches",
    "delete from storage.objects",
  ])
    expect((await as("player", sql)).affectedRows, sql).toBe(0);
});

test("accounts without a role see nothing and cannot give themselves one", async () => {
  for (const t of [...SHARED, ...PRIVATE, "profiles"]) expect(await count("noRole", `public.${t}`), t).toBe(0);
  expect(await count("noRole", "storage.objects")).toBe(0);
  await expect(
    as("noRole", `insert into public.profiles (user_id, role) values ('${USER.noRole}', 'staff')`),
  ).rejects.toThrow(DENIED);
});

test("visitors without account are rejected", async () => {
  for (const t of [...SHARED, ...PRIVATE, "profiles"])
    await expect(count("anon", `public.${t}`), t).rejects.toThrow(DENIED);
  expect(await count("anon", "storage.objects")).toBe(0);
});

test("every public table has row level security", async () => {
  const { rows } = await db.query(
    "select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity",
  );
  expect(rows).toEqual([]);
});

test("invalid events are rejected and the author is recorded", async () => {
  const insert = (columns, values) =>
    as("staff", `insert into public.match_events (match_id, ${columns}) values ('m1', ${values})`);
  await expect(insert("kind", "'action'")).rejects.toThrow(/action_is_complete/);
  await expect(insert("kind, player_id, skill, action_index", "'action', 'persona-uno', 'saque', 3")).rejects.toThrow(
    /action_is_complete/,
  );
  await expect(insert("kind", "'point'")).rejects.toThrow(/point_is_complete/);
  await expect(insert("kind, rotation", "'lineup', 1")).rejects.toThrow(/lineup_is_complete/);
  await expect(insert("kind, rotation, lineup", "'lineup', 1, '{a,b,c,d,e}'")).rejects.toThrow(/lineup_is_complete/);
  await expect(insert("kind, rotation, lineup", "'lineup', 1, '{a,b,c,d,e,null}'")).rejects.toThrow(
    /lineup_is_complete/,
  );
  await expect(insert("kind, player_id", "'sub', 'persona-uno'")).rejects.toThrow(/sub_is_complete/);
  await expect(insert("kind, player_id, player_out", "'sub', 'persona-uno', 'persona-uno'")).rejects.toThrow(
    /sub_is_complete/,
  );
  const { rows } = await as("staff", "select created_by from public.match_events");
  expect(rows).toEqual([{ created_by: USER.staff }]);
});

const total = async () =>
  (await as("staff", "select actions, status from public.match_records where id = 'm2'")).rows[0];
const saveMatch = (who, match, actions) =>
  as(who, "select public.save_match($1, $2)", [
    JSON.stringify({ id: "m2", fecha: "2026-12-21", rival: "Rival", lugar: "Local", favor: 3, contra: 0, ...match }),
    JSON.stringify(actions),
  ]);
const action = (skill, action_index, amount) => ({ player_id: "persona-uno", skill, action_index, amount });

test("only the staff can use the saving functions", async () => {
  for (const who of ["player", "noRole", "anon"]) {
    await expect(saveMatch(who, {}, []), who).rejects.toThrow(DENIED);
    await expect(as(who, "select public.save_squad('[]')"), who).rejects.toThrow(DENIED);
    await expect(as(who, `select public.restore_backup('{"names":{},"matches":[]}')`), who).rejects.toThrow(DENIED);
    await expect(
      as(who, "select public.add_adjustment('persona-uno', 'saque', 5, '2026-12-20', 'x')"),
      who,
    ).rejects.toThrow(DENIED);
  }
  expect(await count("staff", "public.players")).toBe(1);
  expect(await count("staff", "public.matches")).toBe(1);
});

test("correcting a match only replaces the counts that changed", async () => {
  await saveMatch("staff", {}, [action("saque", 0, 3), action("ataque", 1, 2)]);
  await saveMatch("staff", {}, [action("saque", 0, 5), action("ataque", 1, 2)]);
  expect((await total()).actions).toEqual([
    ["persona-uno", "ataque", 1, 2],
    ["persona-uno", "saque", 0, 5],
  ]);
  const { rows } = await as(
    "staff",
    "select skill, amount, voided_at is not null as voided from public.match_events where match_id = 'm2' order by seq",
  );
  expect(rows).toHaveLength(3); // the wrong count is voided, not deleted
  expect(rows.filter((r) => r.voided)).toEqual([{ skill: "saque", amount: 3, voided: true }]);
  await saveMatch("staff", {}, []);
  expect((await total()).actions).toEqual([]);
});

test("a match with an error is not saved halfway", async () => {
  await expect(saveMatch("staff", { rival: "Otro" }, [action("saque", 9, 1)])).rejects.toThrow(/action_is_complete/);
  const { rows } = await as("staff", "select rival from public.matches where id = 'm2'");
  expect(rows).toEqual([{ rival: "Rival" }]);
});

test("a wrong backup leaves everything as it was", async () => {
  const backup = { names: {}, matches: [{ match: { id: "m9" }, actions: [], timeline: [] }] };
  await expect(as("staff", "select public.restore_backup($1)", [JSON.stringify(backup)])).rejects.toThrow();
  expect(await count("staff", "public.matches")).toBe(2);
});

test("every change of an event gets a higher number", async () => {
  const top = async () =>
    Number((await as("staff", "select max(rev) as rev from public.match_events where match_id = 'm1'")).rows[0].rev);
  const first = await top();
  // The number cannot be chosen by the account.
  await as(
    "staff",
    "insert into public.match_events (match_id, kind, won, set_number, rally, rev) values ('m1', 'point', true, 1, 1, 1)",
  );
  const second = await top();
  expect(second).toBeGreaterThan(first);
  await as("staff", "update public.match_events set voided_at = now() where match_id = 'm1' and kind = 'action'");
  expect(await top()).toBeGreaterThan(second);
  await as("staff", "update public.match_events set voided_at = null where match_id = 'm1' and kind = 'action'");
  await expect(as("staff", "select nextval('public.match_events_rev')")).rejects.toThrow(DENIED);
  await expect(
    as("staff", "insert into public.match_events (match_id, kind, won, rally) values ('m1', 'point', true, 0)"),
  ).rejects.toThrow(/check/);
});

test("joining needs the code and only gives the role of player", async () => {
  const join = async (who, code) =>
    (await as(who, "select public.join_team($1, '  Persona Nueva ') as role", [code])).rows[0].role;
  const { code } = (await as("staff", "select public.team_accounts() as r")).rows[0].r;
  expect(code).toMatch(/^[0-9A-F]{10}$/);
  for (const wrong of ["", "0000000000", null]) expect(await join("noRole", wrong)).toBeNull();
  expect(await count("noRole", "public.players")).toBe(0);
  expect(await join("noRole", ` ${code.slice(0, 5).toLowerCase()}-${code.slice(5)}`)).toBe("player");
  expect((await as("noRole", "select role, display_name from public.profiles")).rows).toEqual([
    { role: "player", display_name: "Persona Nueva" },
  ]);
  expect(await count("noRole", "public.players")).toBe(1);
  expect(await count("noRole", "public.player_notes")).toBe(0);
  // It does not change the role of anybody.
  expect(await join("staff", code)).toBe("staff");
  await expect(as("visitor", "select public.join_team('x', 'x')")).rejects.toThrow(DENIED);
});

test("only the staff manages accounts, and never their own role", async () => {
  const set = (who, target, role) => as(who, "select public.set_role($1, $2)", [USER[target], role]);
  for (const who of ["player", "visitor"])
    for (const sql of [
      "select public.team_accounts()",
      "select public.renew_team_code()",
      `select public.set_role('${USER.player}', 'staff')`,
      "select * from private.team",
      "select private.random_code()",
    ])
      await expect(as(who, sql), `${who}: ${sql}`).rejects.toThrow();
  await expect(as("staff", "select * from private.team")).rejects.toThrow(DENIED);
  await expect(set("staff", "staff", "player")).rejects.toThrow("propio rol");
  await expect(set("staff", "player", "admin")).rejects.toThrow(/check/);

  // Without access nothing is visible, and the code does not open the door again.
  await set("staff", "player", "blocked");
  for (const t of [...SHARED, ...PRIVATE]) expect(await count("player", `public.${t}`), t).toBe(0);
  expect(await count("player", "storage.objects")).toBe(0);
  const { code } = (await as("staff", "select public.team_accounts() as r")).rows[0].r;
  expect((await as("player", "select public.join_team($1, 'x') as role", [code])).rows[0].role).toBe("blocked");
  await set("staff", "player", "staff");
  expect(await count("player", "public.player_notes")).toBe(1);
  await set("staff", "player", "player");

  const renewed = (await as("staff", "select public.renew_team_code() as code")).rows[0].code;
  expect(renewed).not.toBe(code);
});
