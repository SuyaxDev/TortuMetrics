import { readFile } from "node:fs/promises";
import { test, expect } from "@playwright/test";
import { PGlite } from "@electric-sql/pglite";

// Runs the real migration on a local Postgres, with the minimum Supabase provides around it.
const SUPABASE_STUB = `
  create role anon; create role authenticated;
  create schema auth; create schema storage;
  grant usage on schema public, auth, storage to anon, authenticated;
  -- Older projects grant everything on new tables: the migration must take it back.
  alter default privileges in schema public grant all on tables to anon, authenticated;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('request.uid', true), '')::uuid $$;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id serial primary key, bucket_id text, name text);
  alter table storage.objects enable row level security;
  grant all on storage.objects to anon, authenticated;
  grant usage on sequence storage.objects_id_seq to anon, authenticated;`;
const USER = {
  staff: "00000000-0000-0000-0000-000000000001",
  player: "00000000-0000-0000-0000-000000000002",
  noRole: "00000000-0000-0000-0000-000000000003",
};
const SHARED = ["players", "matches", "match_events", "adjustments"];
const PRIVATE = ["adjustment_reasons", "player_notes", "match_notes"];
const DENIED = /permission denied|row-level security/;
let db;

const as = async (who, sql) => {
  await db.exec(`set role ${who === "anon" ? "anon" : "authenticated"}; set request.uid = '${USER[who] ?? ""}';`);
  try {
    return await db.query(sql);
  } finally {
    await db.exec("reset role; reset request.uid;");
  }
};
const count = async (who, table) => (await as(who, `select * from ${table}`)).rows.length;

test.beforeAll(async () => {
  db = new PGlite();
  await db.exec(SUPABASE_STUB);
  await db.exec(await readFile("supabase/migrations/20261226000000_initial_schema.sql", "utf8"));
  await db.exec(`
    insert into auth.users values ('${USER.staff}'), ('${USER.player}'), ('${USER.noRole}');
    insert into public.profiles (user_id, role) values ('${USER.staff}', 'staff'), ('${USER.player}', 'player');`);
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
  expect(await count("staff", "public.profiles")).toBe(2);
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
  const { rows } = await as("staff", "select created_by from public.match_events");
  expect(rows).toEqual([{ created_by: USER.staff }]);
});
