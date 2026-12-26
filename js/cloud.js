/* Shared data in Supabase. No interface here. The database decides what each account can read or save. */
(function (root) {
  const PHOTO_HOURS = 24; // how long a photo link works
  const PAGE = 1000; // most rows Supabase returns at once
  // Links sent by email open the web with the session, or with an error, after the #.
  const link = new URLSearchParams(location.hash.slice(1));
  const linkFailed = link.has("error_code");
  let choosing = ["recovery", "invite"].includes(link.get("type")) && link.has("access_token");
  if (linkFailed) history.replaceState(null, "", location.pathname);
  const client = root.supabase?.createClient(root.CONFIG.url, root.CONFIG.key);
  const FIELDS = ["id", "nombre", "dorsal", "posicion", "foto", "nota"];
  const SKILLS = Object.keys(root.Importer.ACTIONS);
  let names = {};

  // Every answer goes through here, so no error is ignored.
  async function ask(request) {
    const { data, error, status } = await request;
    if (!error) return data;
    // Without connection for long, the session cannot be renewed and the request goes out without account.
    const refused = ["42501", "PGRST301", "PGRST303"].includes(error.code);
    const offline =
      !status || status >= 500 || status === 429 || (refused && !(await client.auth.getSession()).data.session);
    const text = offline
      ? "No hay conexión con la base de datos."
      : error.code === "42501"
        ? "Tu cuenta no tiene permiso para hacer esto."
        : /^PGRST20|^42703$/.test(error.code)
          ? "La base de datos no está al día: falta ejecutar una migración (docs/supabase.md)."
          : error.message;
    throw Object.assign(new Error(text), { offline });
  }
  async function all(table, order) {
    const rows = [];
    for (;;) {
      const page = await ask(
        client
          .from(table)
          .select("*")
          .order(order)
          .range(rows.length, rows.length + PAGE - 1),
      );
      rows.push(...page);
      if (page.length < PAGE) return rows;
    }
  }

  // ---- Accounts
  async function signIn(email, password) {
    if (!client) throw new Error("No se ha podido cargar la conexión. Revisa internet y recarga la página.");
    const { error } = await client.auth.signInWithPassword({ email, password });
    if (!error) return;
    if (error.code === "invalid_credentials") throw new Error("Correo o contraseña incorrectos.");
    throw authError(error);
  }
  // null without session; role is null while the account has not joined the team.
  async function account() {
    const { data } = (await client?.auth.getSession()) ?? {};
    if (!data?.session) return null;
    const { id, user_metadata: typed } = data.session.user;
    const role = (await ask(client.from("profiles").select("role").eq("user_id", id)))[0]?.role ?? null;
    return { id, role: role === "blocked" ? null : role, blocked: role === "blocked", ...signUpData(typed) };
  }
  // What the person wrote when creating the account.
  const signUpData = (typed) => ({ name: String(typed?.nombre ?? ""), code: String(typed?.codigo ?? "") });
  // Returns true if the account can enter right away, without confirming the email.
  async function signUp({ name, email, password, code }) {
    if (!client) throw new Error("No se ha podido cargar la conexión. Revisa internet y recarga la página.");
    const { data, error } = await client.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: location.origin + location.pathname, data: { nombre: name, codigo: code } },
    });
    if (error) throw authError(error);
    return Boolean(data.session);
  }
  // Gives the role of player. The database checks the code.
  async function join(code, name) {
    if (!(await ask(client.rpc("join_team", { p_code: code, p_name: name }))))
      throw new Error("El código del equipo no es correcto. Pide el actual al cuerpo técnico.");
  }
  // For the staff
  const accounts = () => ask(client.rpc("team_accounts"));
  const setRole = (id, role) => ask(client.rpc("set_role", { p_user: id, p_role: role }));
  const renewCode = () => ask(client.rpc("renew_team_code"));
  function authError(error) {
    const texts = {
      weak_password: "Esa contraseña es demasiado fácil. Prueba con una más larga.",
      same_password: "La contraseña nueva tiene que ser distinta de la actual.",
      over_email_send_rate_limit: "Se han pedido demasiados correos. Espera un rato y vuelve a intentarlo.",
      over_request_rate_limit: "Demasiados intentos. Espera unos minutos.",
      signup_disabled: "El registro está cerrado. Avisa al cuerpo técnico.",
      user_already_exists: "Ya hay una cuenta con ese correo. Entra o recupera tu contraseña.",
      email_address_invalid: "Ese correo no es válido.",
      email_address_not_authorized: "El envío de correos no está configurado. Avisa al cuerpo técnico.",
    };
    return new Error(texts[error.code] ?? (error.status ? error.message : "No hay conexión con la base de datos."));
  }
  // Sends an email with a link that opens this page to choose another password.
  async function requestPassword(email) {
    if (!client) throw new Error("No se ha podido cargar la conexión. Revisa internet y recarga la página.");
    const redirectTo = location.origin + location.pathname;
    const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo });
    if (error) throw authError(error);
  }
  // current is only missing when the account comes from the link of an email.
  async function changePassword(next, current) {
    if (current !== undefined) {
      const { data } = await client.auth.getSession();
      const email = data.session?.user.email;
      const { error } = await client.auth.signInWithPassword({ email, password: current });
      if (error?.code === "invalid_credentials") throw new Error("La contraseña actual no es correcta.");
      if (error) throw authError(error);
    }
    const { error } = await client.auth.updateUser({
      password: next,
      ...(current === undefined ? {} : { current_password: current }),
    });
    if (error) throw authError(error);
    choosing = false;
  }
  async function signOut() {
    const { error } = await client.auth.signOut({ scope: "local" });
    if (error) throw new Error("No se ha podido salir. Comprueba la conexión.");
  }
  const onSignOut = (fn) => client?.auth.onAuthStateChange((event) => event === "SIGNED_OUT" && fn());

  // ---- Reading
  async function matches() {
    const [records, notes] = await Promise.all([all("match_records", "id"), all("match_notes", "match_id")]);
    const note = Object.fromEntries(notes.map((n) => [n.match_id, n.texto]));
    return records.map((r) => root.Events.fromRecord(r, names, note[r.id]));
  }

  // Photos are private: they are shown with links that expire.
  async function withPhotos(players) {
    const stored = players.filter((p) => p.foto && !/^https?:/i.test(p.foto)).map((p) => p.foto);
    const links = {};
    if (stored.length) {
      const { data } = await client.storage.from("photos").createSignedUrls(stored, PHOTO_HOURS * 3600);
      data?.forEach((d) => (links[d.path] = d.signedUrl));
    }
    return players.map((p) => ({ ...p, fotoUrl: links[p.foto] ?? (/^https?:/i.test(p.foto) ? p.foto : "") }));
  }

  async function load() {
    // Reasons and notes come back empty for the players: the database hides them.
    const [rows, adjustments, reasons, notes, profiles] = await Promise.all([
      all("players", "id"),
      all("adjustments", "id"),
      all("adjustment_reasons", "adjustment_id"),
      all("player_notes", "id"),
      all("profiles", "user_id"),
    ]);
    names = Object.fromEntries(rows.map((p) => [p.id, p.nombre]));
    const everyone = rows
      .map((row) => {
        const p = { active: row.active, nota: "" };
        [...FIELDS, ...SKILLS].forEach((f) => row[f] !== null && row[f] !== undefined && (p[f] = row[f]));
        return p;
      })
      .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
    const author = Object.fromEntries(profiles.map((p) => [p.user_id, p.display_name]));
    const reason = Object.fromEntries(reasons.map((r) => [r.adjustment_id, r.motivo]));
    const [players, list] = await Promise.all([withPhotos(everyone.filter((p) => p.active)), matches()]);
    return {
      everyone,
      players,
      authors: author,
      matches: list,
      notes: notes
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .map((n) => ({
          id: n.id,
          player: n.player_id,
          text: n.texto,
          date: n.created_at,
          author: author[n.created_by] ?? "",
        })),
      adjustments: adjustments.map((a) => ({
        id: a.id,
        player: a.player_id,
        key: a.skill,
        value: Number(a.value),
        fecha: a.fecha,
        motivo: reason[a.id] ?? "",
      })),
    };
  }

  // ---- Saving
  const clean = (p) => Object.fromEntries([...FIELDS, ...SKILLS].map((f) => [f, p[f] ?? null]));
  const matchRow = (m) => ({
    id: m.id,
    fecha: m.fecha,
    rival: m.rival,
    lugar: m.lugar || "Local",
    status: m.live ? "live" : m.incompleto ? "incomplete" : "complete",
    favor: m.favor,
    contra: m.contra,
    parciales: m.parciales ?? "",
  });

  async function uploadPhoto(id, blob) {
    const path = `${id}-${Date.now()}.jpg`;
    const { error } = await client.storage.from("photos").upload(path, blob, { contentType: blob.type });
    if (error) throw new Error(`No se ha podido subir la foto. ${error.message}`);
    return path;
  }
  async function savePhoto(player, blob) {
    const foto = await uploadPhoto(player.id, blob);
    await savePlayer(player.id, { foto });
    if (player.foto && !/^https?:/i.test(player.foto)) await client.storage.from("photos").remove([player.foto]);
  }
  // Old copies carry the photos inside the list: they are moved to the private storage.
  const storePhotos = (players) =>
    Promise.all(
      players.map(async (p) =>
        /^data:image\//i.test(p.foto) ? { ...p, foto: await uploadPhoto(p.id, await (await fetch(p.foto)).blob()) } : p,
      ),
    );

  async function changed(request) {
    const rows = await ask(request.select("id"));
    if (!rows.length) throw new Error("Ya no existe o tu cuenta no tiene permiso para cambiarlo.");
  }
  const savePlayer = (id, values) => {
    const row = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v ?? null]));
    return changed(client.from("players").update(row).eq("id", id));
  };
  const saveSquad = async (players) =>
    ask(client.rpc("save_squad", { p_players: (await storePhotos(players)).map(clean) }));
  const saveMatch = (m) => ask(client.rpc("save_match", { p_match: matchRow(m), p_actions: root.Events.actionsOf(m) }));
  // Only the result, and only once if two people finish at the same time.
  const finishMatch = ({ id, favor, contra, parciales, incompleto }) =>
    changed(
      client
        .from("matches")
        .update({ status: incompleto ? "incomplete" : "complete", favor, contra, parciales })
        .eq("id", id)
        .eq("status", "live"),
    );
  const completeMatch = (id) =>
    changed(client.from("matches").update({ status: "complete" }).eq("id", id).eq("status", "incomplete"));
  // Saves a match corrected in the form. What others have logged since it was opened stays.
  async function correctMatch(m, before) {
    const [record] = await ask(client.from("match_records").select("*").eq("id", m.id));
    if (!record) throw new Error("Este partido ya no existe.");
    const now = root.Events.fromRecord(record, names).jugadores,
      jugadores = {};
    const ids = new Set([now, before, m.jugadores].flatMap(Object.keys));
    ids.forEach((id) =>
      SKILLS.forEach((skill) => {
        const at = (list, i) => list[id]?.[skill]?.[i] || 0;
        const counts = root.Importer.ACTIONS[skill].map((_, i) =>
          at(m.jugadores, i) === at(before, i) ? at(now, i) : at(m.jugadores, i),
        );
        if (counts.some(Boolean)) (jugadores[id] ||= {})[skill] = counts;
      }),
    );
    await saveMatch({ ...m, jugadores });
  }
  const removeMatch = (id) => changed(client.from("matches").delete().eq("id", id));
  const addAdjustment = (a) =>
    ask(
      client.rpc("add_adjustment", {
        p_player: a.player,
        p_skill: a.key,
        p_value: a.value,
        p_fecha: a.fecha,
        p_motivo: a.motivo,
      }),
    );
  const removeAdjustment = (id) => changed(client.from("adjustments").delete().eq("id", id));

  // ---- Private notes about players, only for the staff
  const addNote = (player, texto) => ask(client.from("player_notes").insert({ player_id: player, texto }));
  const editNote = (id, texto) => changed(client.from("player_notes").update({ texto }).eq("id", id));
  const removeNote = (id) => changed(client.from("player_notes").delete().eq("id", id));

  // squad and adjustments are optional: without them, the current ones stay.
  async function restore({ squad, matches: list, adjustments }) {
    const known = {};
    adjustments?.forEach((a) => (known[a.player] = names[a.player] ?? a.player));
    list.forEach((m) => Object.keys(m.jugadores).forEach((id) => (known[id] = m.nombres?.[id] ?? names[id] ?? id)));
    const backup = {
      names: known,
      squad: squad ? (await storePhotos(squad)).map(clean) : null,
      adjustments: adjustments ?? null,
      matches: list.map((m) => ({
        match: matchRow(m),
        actions: root.Events.actionsOf(m),
        timeline: root.Events.timelineOf(m),
        note: m.notas ?? "",
      })),
    };
    await ask(client.rpc("restore_backup", { p_backup: backup }));
  }

  // Events of a match saved or changed after the given number.
  async function eventsSince(matchId, rev) {
    const rows = [];
    for (;;) {
      const after = rows.at(-1)?.rev ?? rev;
      const page = await ask(
        client.from("match_events").select("*").eq("match_id", matchId).gt("rev", after).order("rev").limit(PAGE),
      );
      rows.push(...page);
      if (page.length < PAGE) return rows;
    }
  }
  const liveIds = async () => (await ask(client.from("matches").select("id").eq("status", "live"))).map((m) => m.id);
  const isIncomplete = async (id) =>
    (await ask(client.from("matches").select("status").eq("id", id)))[0]?.status === "incomplete";
  const matchNote = async (matchId) =>
    (await ask(client.from("match_notes").select("texto").eq("match_id", matchId)))[0]?.texto ?? "";

  // ---- Live match. The ids are made here, so sending the same event twice is harmless.
  const addEvents = (matchId, events) =>
    ask(
      client.from("match_events").upsert(
        // The database records the author by itself.
        events.map(({ created_by: _author, ...e }) => ({ ...e, match_id: matchId })),
        { onConflict: "id", ignoreDuplicates: true },
      ),
    );
  const voidEvents = (ids) =>
    changed(client.from("match_events").update({ voided_at: new Date().toISOString() }).in("id", ids));
  const saveMatchNote = (matchId, texto) =>
    ask(client.from("match_notes").upsert({ match_id: matchId, texto, updated_at: new Date().toISOString() }));

  root.Cloud = {
    signIn,
    signOut,
    requestPassword,
    changePassword,
    choosingPassword: () => choosing,
    linkFailed,
    onSignOut,
    account,
    signUp,
    join,
    accounts,
    setRole,
    renewCode,
    load,
    names: () => names,
    eventsSince,
    liveIds,
    matchNote,
    savePlayer,
    savePhoto,
    saveSquad,
    saveMatch,
    finishMatch,
    completeMatch,
    correctMatch,
    isIncomplete,
    removeMatch,
    addAdjustment,
    removeAdjustment,
    addNote,
    editNote,
    removeNote,
    restore,
    addEvents,
    voidEvents,
    saveMatchNote,
  };
})(window);
