import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

// The minimum Supabase provides around our migrations.
const STUB = `
  create role anon; create role authenticated;
  create schema auth; create schema storage;
  grant usage on schema public, auth, storage to anon, authenticated;
  -- Older projects grant everything on new objects: the migrations must take it back.
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant execute on functions to anon, authenticated;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('request.uid', true), '')::uuid $$;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id serial primary key, bucket_id text, name text);
  alter table storage.objects enable row level security;
  grant all on storage.objects to anon, authenticated;
  grant usage on sequence storage.objects_id_seq to anon, authenticated;`;

export const USER = {
  staff: "00000000-0000-0000-0000-000000000001",
  player: "00000000-0000-0000-0000-000000000002",
  noRole: "00000000-0000-0000-0000-000000000003",
  staff2: "00000000-0000-0000-0000-000000000004",
};

// A local Postgres with every migration and one account of each kind.
export async function createDatabase() {
  const db = new PGlite();
  await db.exec(STUB);
  for (const file of (await readdir("supabase/migrations")).sort())
    await db.exec(await readFile(`supabase/migrations/${file}`, "utf8"));
  await db.exec(`
    insert into auth.users values ('${USER.staff}', 'staff@example.test'), ('${USER.player}', 'player@example.test'),
      ('${USER.noRole}', 'norole@example.test'), ('${USER.staff2}', 'staff2@example.test');
    insert into public.profiles (user_id, role, display_name) values
      ('${USER.staff}', 'staff', 'Ana'), ('${USER.staff2}', 'staff', 'Berta'), ('${USER.player}', 'player', '');`);
  return db;
}

// Runs one query with the permissions of an account; without id, as a visitor.
export const runAs = (db, uid, sql, params) =>
  db.transaction(async (tx) => {
    await tx.exec(`set local role ${uid ? "authenticated" : "anon"}; set local request.uid = '${uid ?? ""}';`);
    return tx.query(sql, params);
  });
