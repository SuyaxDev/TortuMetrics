import { readFileSync } from "node:fs";
import { test as base, expect } from "@playwright/test";
import { createDatabase, runAs, USER } from "./database.mjs";

/* Answers the requests of the web with a local Postgres that has the real migrations, so the tests go
   through the real permissions and never touch the project. Covers only what js/cloud.js uses. */
const SUPABASE = "https://cdcwzsagytjhmwjpigil.supabase.co";
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-expose-headers": "x-supabase-api-version",
  "x-supabase-api-version": "2024-01-01",
  "access-control-allow-headers": "*",
  "access-control-allow-methods": "*",
};
const ACCOUNTS = {
  "staff@example.test": USER.staff,
  "staff2@example.test": USER.staff2,
  "player@example.test": USER.player,
  "norole@example.test": USER.noRole,
};
const PASSWORD = "test-password";
// The headers Vercel adds, so the tests fail if the security policy blocks something the web needs.
const HEADERS = Object.fromEntries(
  JSON.parse(readFileSync("vercel.json", "utf8")).headers[0].headers.map((h) => [h.key.toLowerCase(), h.value]),
);
const DEMO = JSON.parse(readFileSync("data/players.json", "utf8")).players;

const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const tokenFor = (sub) => `${encode({ alg: "none" })}.${encode({ sub, exp: 4102444800 })}.x`;
const userOf = (request) => {
  const token = (request.headers().authorization ?? "").replace("Bearer ", "").split(".")[1];
  return token ? JSON.parse(Buffer.from(token, "base64url")).sub : undefined;
};

function where(params, values) {
  const conditions = [];
  for (const [column, text] of params) {
    if (["select", "order", "limit", "offset", "columns", "on_conflict"].includes(column)) continue;
    const [, operator, value] = text.match(/^(eq|in|gt)\.(.*)$/);
    if (operator === "gt") {
      conditions.push(`"${column}" > $${values.push(value)}`);
      continue;
    }
    values.push(
      operator === "in"
        ? value
            .slice(1, -1)
            .split(",")
            .map((v) => v.replace(/^"|"$/g, ""))
        : value,
    );
    conditions.push(
      `"${column}"::text = ${operator === "in" ? `any($${values.length}::text[])` : `$${values.length}`}`,
    );
  }
  return conditions.length ? ` where ${conditions.join(" and ")}` : "";
}

async function rest(db, request, uid) {
  const url = new URL(request.url()),
    params = url.searchParams,
    method = request.method();
  const name = url.pathname.replace("/rest/v1/", "");
  const body = request.postData() ? request.postDataJSON() : null;
  if (name.startsWith("rpc/")) {
    const keys = Object.keys(body);
    const values = keys.map((k) => (typeof body[k] === "object" ? JSON.stringify(body[k]) : body[k]));
    const { rows } = await runAs(
      db,
      uid,
      `select public.${name.slice(4)}(${keys.map((k, i) => `${k} => $${i + 1}`)}) as out`,
      values,
    );
    return rows[0].out || null;
  }
  const values = [];
  if (method === "GET") {
    const filter = where(params, values);
    const order = params.get("order") ? ` order by "${params.get("order").split(".")[0]}"` : "";
    const page = ` limit ${Math.min(params.get("limit") ?? 1000, 1000)} offset ${params.get("offset") ?? 0}`;
    const { rows } = await runAs(
      db,
      uid,
      `select to_jsonb(t) as row from public.${name} t${filter}${order}${page}`,
      values,
    );
    return rows.map((r) => r.row);
  }
  if (method === "POST") {
    const list = [body].flat();
    const columns = [...new Set(list.flatMap(Object.keys))];
    const prefer = request.headers().prefer ?? "";
    const target = params.get("on_conflict") ?? "match_id";
    const conflict = prefer.includes("ignore-duplicates")
      ? ` on conflict (${target}) do nothing`
      : prefer.includes("merge-duplicates")
        ? ` on conflict (${target}) do update set ${columns.map((c) => `"${c}" = excluded."${c}"`)}`
        : "";
    await runAs(
      db,
      uid,
      `insert into public.${name} (${columns}) select ${columns} from jsonb_populate_recordset(null::public.${name}, $1)${conflict}`,
      [JSON.stringify(list)],
    );
    return null;
  }
  const set = method === "PATCH" ? Object.keys(body).map((k) => `"${k}" = $${values.push(body[k])}`) : null;
  const filter = where(params, values);
  if (!filter) throw new Error("UPDATE and DELETE need a filter");
  const verb = set ? `update public.${name} set ${set}` : `delete from public.${name}`;
  return (await runAs(db, uid, `${verb}${filter} returning id`, values)).rows;
}

async function storage(db, request, uid, files) {
  const path = decodeURIComponent(new URL(request.url()).pathname);
  const upload = path.match(/^\/storage\/v1\/object\/photos\/(.+)$/);
  if (upload && request.method() === "POST") {
    await runAs(db, uid, "insert into storage.objects (bucket_id, name) values ('photos', $1)", [upload[1]]);
    files.add(upload[1]);
    return { Key: upload[1] };
  }
  if (path.endsWith("/object/sign/photos")) {
    const { rows } = await runAs(db, uid, "select name from storage.objects");
    return request
      .postDataJSON()
      .paths.map((p) =>
        rows.some((r) => r.name === p)
          ? { path: p, signedURL: `/object/sign/photos/${p}?token=t`, error: null }
          : { path: p, signedURL: null, error: "not found" },
      );
  }
  if (request.method() === "DELETE") {
    await runAs(db, uid, "delete from storage.objects where name = any($1)", [request.postDataJSON().prefixes]);
    return [];
  }
  throw new Error(`Not covered: ${request.method()} ${path}`);
}

const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

export const test = base.extend({
  // One database per worker; every test starts with the demo squad and no matches.
  workerDb: [
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      const db = await createDatabase();
      await use(db);
      await db.close();
    },
    { scope: "worker" },
  ],
  db: async ({ workerDb: db }, use) => {
    await db.exec("truncate public.players, public.matches cascade; truncate storage.objects;");
    await db.exec(`delete from auth.users where email not like '%@example.test' or email like 'new%';
      delete from public.profiles where user_id = '${USER.noRole}';
      update public.profiles set role = case user_id when '${USER.player}' then 'player' else 'staff' end;`);
    const slug = (name) =>
      name
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-");
    await runAs(db, USER.staff, "select public.save_squad($1)", [
      JSON.stringify(DEMO.map((p) => ({ ...p, id: slug(p.nombre), foto: "", nota: "" }))),
    ]);
    await use(db);
  },
  // Connects a browser context to the local database. Set backend.offline to cut the connection.
  backend: async ({ db }, use) => {
    const state = {
      offline: false,
      requests: [],
      files: new Set(),
      passwords: {},
      accounts: { ...ACCOUNTS },
      metadata: {},
    };
    state.connect = async (context) => {
      await context.route(/^http:\/\/localhost:\d+\/(\?.*)?$/, async (route) => {
        const response = await route.fetch();
        await route.fulfill({ response, headers: { ...response.headers(), ...HEADERS } });
      });
      await context.route(`${SUPABASE}/**`, async (route) => {
        const request = route.request(),
          path = new URL(request.url()).pathname;
        if (state.offline) return route.abort("internetdisconnected");
        const json = (status, body) =>
          route.fulfill({
            status,
            headers: CORS,
            contentType: "application/json",
            body: body === null ? "" : JSON.stringify(body),
          });
        if (request.method() === "OPTIONS") return route.fulfill({ status: 200, headers: CORS });
        state.requests.push(`${request.method()} ${path}`);
        if (path === "/auth/v1/token") {
          const { email, password } = request.postDataJSON();
          const id = state.accounts[email];
          if (!id || password !== (state.passwords[id] ?? PASSWORD))
            return json(400, { code: "invalid_credentials", message: "Invalid login credentials" });
          return json(200, {
            access_token: tokenFor(id),
            refresh_token: "r",
            token_type: "bearer",
            expires_in: 3600,
            user: { id, email, user_metadata: state.metadata[id] ?? {} },
          });
        }
        if (path === "/auth/v1/signup") {
          const { email, password, data } = request.postDataJSON();
          const id = crypto.randomUUID();
          await db.query("insert into auth.users values ($1, $2)", [id, email]);
          Object.assign(state.accounts, { [email]: id });
          state.passwords[id] = password;
          state.metadata[id] = data;
          return json(200, { id, email, user_metadata: data, identities: [{}] }); // waits for the confirmation
        }
        if (path === "/auth/v1/recover") {
          state.recovery = { ...request.postDataJSON(), to: new URL(request.url()).searchParams.get("redirect_to") };
          return json(200, {});
        }
        if (path === "/auth/v1/user") {
          const id = userOf(request);
          if (request.method() === "PUT") state.passwords[id] = request.postDataJSON().password;
          const email = Object.keys(state.accounts).find((k) => state.accounts[k] === id);
          return json(200, { id, email, user_metadata: state.metadata[id] ?? {} });
        }
        if (path === "/auth/v1/logout") return json(204, null);
        if (path.startsWith("/storage/v1/object/sign/photos/"))
          return route.fulfill({ status: 200, headers: CORS, contentType: "image/png", body: PIXEL });
        try {
          const uid = userOf(request);
          const body = path.startsWith("/storage/")
            ? await storage(db, request, uid, state.files)
            : await rest(db, request, uid);
          return json(body === null ? 204 : 200, body);
        } catch (err) {
          return json(err.code === "42501" ? 403 : 400, { code: err.code ?? "XX000", message: err.message });
        }
      });
    };
    await use(state);
  },
  context: async ({ context, backend }, use) => {
    await backend.connect(context);
    await use(context);
  },
  page: async ({ page }, use) => {
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => /Content Security Policy|integrity/i.test(m.text()) && errors.push(m.text()));
    page.on("dialog", (d) => d.accept());
    await use(page);
    expect(errors).toEqual([]);
  },
});
export { expect };

// What the link of an email opens.
export const emailLink = (id, type) =>
  `/#access_token=${tokenFor(id)}&expires_in=3600&refresh_token=r&token_type=bearer&type=${type}`;
export const recoveryLink = (who = "staff") => emailLink(ACCOUNTS[`${who}@example.test`], "recovery");

export async function signIn(page, who = "staff", password = PASSWORD) {
  await page.getByLabel("Correo", { exact: true }).fill(`${who}@example.test`);
  await page.getByLabel("Contraseña", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
}

// The data as a page of the staff sees it after loading everything again.
export const stored = (page) => page.evaluate(() => window.Cloud.load());
export const addMatch = (page, match) => page.evaluate((m) => window.Cloud.saveMatch(m), match);
