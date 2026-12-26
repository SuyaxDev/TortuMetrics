/* Partidos grabados, estadísticas globales y navegación entre apartados. */
(function (root) {
  const $ = (id) => document.getElementById(id);
  const make = (tag, content, cls) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (content !== undefined) n.textContent = content;
    return n;
  };
  let getPlayers,
    app,
    stats,
    notify,
    matches = [],
    editing = null,
    before = {}, // counts of the match in the form when it was opened
    formId = null; // id of the match in the form, so sending it twice does not duplicate it

  const valid = (list) =>
    Array.isArray(list) &&
    list.every(
      (m) =>
        m &&
        m.id &&
        typeof m.fecha === "string" &&
        typeof m.rival === "string" &&
        Number.isInteger(m.favor) &&
        Number.isInteger(m.contra) &&
        m.jugadores &&
        Object.values(m.jugadores).every(
          (j) => j && Object.values(j).every((v) => Array.isArray(v) && v.every(Number.isFinite)),
        ),
    );

  function table(head, rows) {
    const t = make("table"),
      tr = make("tr");
    head.forEach((h) => tr.append(make("th", h)));
    t.append(tr);
    rows.forEach((r) => {
      const line = make("tr");
      r.forEach((c) => {
        const td = make("td");
        td.append(c);
        line.append(td);
      });
      t.append(line);
    });
    const box = make("div", undefined, "scroll");
    box.tabIndex = 0; // wide tables can be scrolled with the keyboard
    box.append(t);
    return box;
  }

  const A = root.Importer.ACTIONS;
  let draft = {},
    active = "saque";

  const total = (records, key) =>
    records.reduce(
      (sum, j) => sum.map((v, i) => v + (j[key]?.[i] || 0)),
      A[key].map(() => 0),
    );
  const points = (counts, key) => counts.reduce((sum, n, i) => sum + n * A[key][i][1], 0);
  const signed = (n) => (n > 0 ? `+${n}` : String(n));

  // Partidos grabados antes (buenas/errores): pasan a la mejor y a la peor acción.
  const fromTotals = (m) =>
    m.v >= 2
      ? m
      : {
          ...m,
          v: 2,
          jugadores: Object.fromEntries(
            Object.entries(m.jugadores).map(([name, record]) => [
              name,
              Object.fromEntries(
                Object.entries(record).map(([key, [ok = 0, ko = 0]]) => [
                  key,
                  A[key].map((_, i) => (i === 0 ? ok : i === (key === "ataque" ? 2 : A[key].length - 1) ? ko : 0)),
                ]),
              ),
            ]),
          ),
        };

  // Version 3 links records to player ids; earlier matches used the name.
  function upgrade(old, known) {
    const m = fromTotals(old);
    if (m.v === 3) return m;
    const jugadores = {},
      nombres = {};
    Object.entries(m.jugadores).forEach(([name, record]) => {
      const { norm, slug } = root.Data;
      const id = known.find((p) => norm(p.nombre) === norm(name))?.id ?? slug(name);
      jugadores[id] = record;
      nombres[id] = name;
    });
    return { ...m, v: 3, jugadores, nombres };
  }
  // Players that left the squad keep the name stored in their matches.
  const nameOf = (id) =>
    getPlayers().find((p) => p.id === id)?.nombre ?? matches.find((m) => m.nombres?.[id])?.nombres[id] ?? id;

  const done = () => matches.filter((m) => !m.live);

  let liveId = null, // the one being logged, when there are several
    authors = {},
    pressing = false, // a finger or the mouse is down on the live match
    late = false; // there are changes not drawn yet
  // The one chosen, which may be a finished match being completed, or else the one in play.
  const liveMatch = () =>
    matches.find((m) => m.id === liveId && (m.live || m.incompleto)) ?? matches.find((m) => m.live);

  function renderLive() {
    const match = liveMatch(),
      box = $("live");
    late = false;
    $("start").hidden = !!match;
    box.hidden = !match;
    const banner = $("banner");
    if (banner) banner.hidden = !matches.some((m) => m.live);
    if (!match) return box.replaceChildren();
    if (banner && match.live) banner.textContent = `Partido en juego: vs ${match.rival} · Ver en directo`;
    const id = match.id;
    root.Live.render(box, match, {
      players: getPlayers(),
      stats,
      notify,
      entries: root.LiveLog.entries(id),
      authors,
      waiting: root.LiveLog.waiting(),
      log: (...events) => root.LiveLog.log(match, events),
      cancel: (entry) => root.LiveLog.cancel(id, entry),
      note: (text) => root.LiveLog.note(match, text),
      finish: (incomplete) => finish(id, incomplete),
      close: closeMatch,
      complete: () => complete(id),
      remove: async () => {
        if (!confirm("¿Borrar el partido en juego para todo el equipo?")) return;
        await app.save(() => root.Cloud.removeMatch(id), "Partido borrado.");
      },
    });
  }

  // Finishes with what everybody has logged, not only with what this screen shows.
  async function finish(id, incompleto) {
    const offline = () => notify("error", "Hay cambios sin enviar. Espera a recuperar la conexión para finalizar.");
    try {
      if (!(await root.LiveLog.settle(id))) return offline();
      let match = root.LiveLog.build(id);
      const [a, b] = match.score;
      const result = [match.favor + (a > b), match.contra + (b > a)];
      if (result[0] === result[1]) return notify("error", "No se puede finalizar con empate a sets.");
      const later = incompleto ? " Quedará marcado como incompleto para terminar de anotarlo después." : "";
      if (!confirm(`¿Finalizar el partido ${result.join("-")} para todos los que están anotando?${later}`)) return;
      if (a !== b) {
        root.LiveLog.log(match, [{ kind: "set_end" }]);
        if (!(await root.LiveLog.settle(id))) return offline();
        match = root.LiveLog.build(id);
      }
      await app.save(() => root.Cloud.finishMatch({ ...match, incompleto }), "Partido finalizado.");
    } catch (err) {
      notify("error", "No se ha podido finalizar.", [err.message]);
    }
  }

  // ---- Finished matches with actions still to log
  async function openMatch(match) {
    try {
      await root.LiveLog.open(match);
    } catch (err) {
      return notify("error", "No se ha podido abrir el partido.", [err.message]);
    }
    liveId = match.id;
    location.hash = "#partidos";
    liveChanged(match.id);
    show();
    $("live").scrollIntoView();
  }
  function closeMatch() {
    liveId = null;
    root.LiveLog.close();
    renderLive();
    refresh();
  }
  async function complete(id) {
    try {
      if (!(await root.LiveLog.settle(id)))
        return notify("error", "Hay cambios sin enviar. Espera a recuperar la conexión.");
      if (!confirm("¿Marcar el partido como completo para todo el equipo?")) return;
      await app.save(() => root.Cloud.completeMatch(id), "Partido completo.");
    } catch (err) {
      notify("error", "No se ha podido completar.", [err.message]);
    }
  }
  // The grades and the home page follow what has been logged when leaving the match.
  let stale = false;
  function refresh() {
    if (!stale) return;
    stale = false;
    app.reload(true).catch((err) => notify("warn", "No se han podido actualizar las notas.", [err.message]));
  }

  // Someone, maybe here, has changed a live match.
  function liveChanged(id) {
    const next = root.LiveLog.build(id);
    if (!next) return;
    if (next.incompleto) stale = true;
    matches = matches.map((m) => (m.id === id ? next : m));
    renderMatches();
    renderViewer();
    paintLive();
  }
  // Drawing replaces the buttons: in the middle of a tap it would be lost, and so would unsaved notes.
  function paintLive() {
    const writing = $("live").contains(document.activeElement) && document.activeElement.tagName === "TEXTAREA";
    if (pressing || writing) late = true;
    else renderLive();
  }
  function release() {
    if (!pressing) return;
    // After the click that follows.
    setTimeout(() => {
      pressing = false;
      if (late) paintLive();
    });
  }
  function liveReady() {
    renderLive();
    $("live").addEventListener("pointerdown", () => (pressing = true));
    root.addEventListener("pointerup", release);
    root.addEventListener("pointercancel", release);
    $("live").addEventListener("focusout", () => setTimeout(() => late && paintLive()));
  }

  function renderTeam() {
    const banner =
      $("banner") || Object.assign(make("a", "", "solid"), { id: "banner", hidden: !matches.some((m) => m.live) });
    banner.textContent = `Partido en juego: vs ${matches.find((m) => m.live)?.rival} · Ver en directo`;
    const current = matches.find((m) => m.live);
    if (current) banner.href = `#ver-${current.id}`;
    const page = $("v-equipo"),
      players = getPlayers();
    const view = root.Views.home(done(), players, stats),
      all_ = view.list;
    const level = make("section", undefined, "panel"),
      radar = make("div", undefined, "radar");
    const mean = { nombre: "el equipo" },
      rated = players.map((p) => root.Views.currentGrades(p, done()));
    stats.forEach((s) => {
      const v = rated.filter((r) => r.detail[s.key].known).map((r) => r.scores[s.key]);
      mean[s.key] = v.length ? root.Grades.average(v) : null;
    });
    level.append(
      make("h2", "Nota media de la plantilla (0–100)"),
      make("p", "Media de las notas de los jugadores con datos en cada fundamento.", "hint"),
      radar,
    );
    root.Radar.render(radar, stats, mean);

    const play = make("section", undefined, "panel");
    play.append(make("h2", "Rendimiento en partidos"));
    if (!all_.length) {
      play.append(make("p", "Todavía no hay partidos grabados."));
    } else {
      const all = all_.flatMap((m) => Object.values(m.jugadores));
      const names = [...new Set(all_.flatMap((m) => Object.keys(m.jugadores)))];
      play.append(
        table(
          ["Fundamento", "Acciones", "Puntos", "Media por acción", "Detalle", "Mejor"],
          stats.map((s) => {
            const t = total(all, s.key),
              n = t.reduce((a, b) => a + b, 0);
            const best = names
              .map((name) => [
                name,
                points(
                  total(
                    all_.map((m) => m.jugadores[name] || {}),
                    s.key,
                  ),
                  s.key,
                ),
              ])
              .sort((a, b) => b[1] - a[1])[0];
            return [
              s.label,
              n,
              signed(points(t, s.key)),
              n ? (points(t, s.key) / n).toFixed(2).replace(".", ",") : "—",
              A[s.key].map(([label], i) => `${label}: ${t[i]}`).join(" · "),
              best && best[1] > 0 ? `${nameOf(best[0])} (+${best[1]})` : "—",
            ];
          }),
        ),
      );
      const ranking = names
        .map((name) => {
          const values = stats.map((s) =>
            points(
              total(
                all_.map((m) => m.jugadores[name] || {}),
                s.key,
              ),
              s.key,
            ),
          );
          return [name, values, values.reduce((a, b) => a + b, 0)];
        })
        .sort((a, b) => b[2] - a[2]);
      play.append(
        make("h2", "Puntos por jugador"),
        table(
          ["Jugador", ...stats.map((s) => s.label), "Total"],
          ranking.map(([id, values, sum]) => [nameOf(id), ...values.map(signed), signed(sum)]),
        ),
      );
    }
    const left = make("div", undefined, "column"),
      grid = make("div", undefined, "home-grid");
    left.append(level, play);
    grid.append(left, view.mvp);
    page.replaceChildren(...[view.head, banner, pendingNotice(), view.cards, grid, view.recent].filter(Boolean));
  }

  // On the home page while there are matches with actions still to log.
  function pendingNotice() {
    const list = done()
      .filter((m) => m.incompleto)
      .sort((a, b) => b.fecha.localeCompare(a.fecha));
    if (!list.length) return null;
    const box = make("section", undefined, "panel");
    box.id = "incomplete";
    box.append(
      make("h2", list.length === 1 ? "Falta completar 1 partido" : `Falta completar ${list.length} partidos`),
      make("p", "Las notas usan lo anotado hasta ahora y pueden cambiar.", "hint"),
      ...list.map((m) => {
        const line = make("div", undefined, "line"),
          button = make("button", "Completar", "plain admin-only");
        button.type = "button";
        button.onclick = () => openMatch(m);
        line.append(make("strong", `vs ${m.rival} · ${m.fecha.split("-").reverse().join("/")}`), button);
        return line;
      }),
    );
    return box;
  }

  function renderSheet() {
    const ids = [...new Set([...getPlayers().map((p) => p.id), ...Object.keys(draft)])];
    const tabs = stats.map((s) => {
      const b = make("button", s.label, s.key === active ? "solid" : "plain");
      b.type = "button";
      b.setAttribute("aria-pressed", s.key === active);
      b.onclick = () => {
        // Hidden tabs are not in the form, so invalid counts must be caught before leaving.
        const invalid = $("sheet").querySelector(":invalid");
        if (invalid) return invalid.reportValidity();
        active = s.key;
        renderSheet();
      };
      return b;
    });
    $("tabs").replaceChildren(...tabs);
    const label = stats.find((s) => s.key === active).label;
    const rows = ids.map((id) => {
      const name = nameOf(id);
      const out = make("strong", signed(points(total([draft[id] || {}], active), active)));
      const inputs = A[active].map(([action], i) => {
        const input = make("input", undefined, "count-input");
        Object.assign(input, {
          type: "number",
          min: 0,
          step: 1,
          inputMode: "numeric",
          value: draft[id]?.[active]?.[i] || "",
        });
        input.setAttribute("aria-label", `${name}, ${label}, ${action}`);
        input.oninput = () => {
          const record = (draft[id] ||= {});
          (record[active] ||= A[active].map(() => 0))[i] = Number(input.value) || 0;
          out.textContent = signed(points(record[active], active));
        };
        return input;
      });
      return [name, ...inputs, out];
    });
    const head = ["Jugador", ...A[active].map(([a, v]) => `${a} (${signed(v)})`), "Puntos"];
    $("sheet").replaceWith(Object.assign(table(head, rows).firstChild, { id: "sheet" }));
  }

  // Solo los jugadores y fundamentos con alguna acción anotada.
  function readSheet() {
    return Object.fromEntries(
      Object.entries(draft)
        .map(([name, record]) => [name, Object.fromEntries(Object.entries(record).filter(([, c]) => c.some(Boolean)))])
        .filter(([, record]) => Object.keys(record).length),
    );
  }

  function edit(match) {
    const form = $("match");
    editing = match?.id ?? null;
    formId = editing ?? crypto.randomUUID();
    form.reset();
    if (match)
      ["fecha", "rival", "lugar", "favor", "contra", "parciales"].forEach((f) => {
        form.elements[f].value = match[f] ?? "";
      });
    form.elements.incompleto.checked = Boolean(match?.incompleto);
    before = structuredClone(match?.jugadores ?? {});
    draft = structuredClone(before);
    $("import").replaceChildren();
    renderSheet();
    $("form-title").textContent = match ? "Editar partido" : "Nuevo partido";
    $("cancel").textContent = match ? "Cancelar edición" : "Limpiar";
  }

  function renderMatches() {
    const rows = [...matches]
      .sort((a, b) => b.fecha.localeCompare(a.fecha))
      .map((m) => {
        const actions = make("span", undefined, "row");
        const see = Object.assign(make("a", "Ver", "solid"), { href: `#ver-${m.id}` });
        const change = make("button", "Editar", "plain"),
          remove = make("button", "Borrar", "plain");
        if (m.live) change.textContent = "Continuar";
        change.onclick = () => {
          if (m.live) {
            liveId = m.id;
            renderLive();
            return $("live").scrollIntoView();
          }
          edit(m);
          $("manual").open = true;
          $("form-title").scrollIntoView();
        };
        remove.onclick = async () => {
          if (!confirm(`¿Borrar para todo el equipo el partido contra ${m.rival}?`)) return;
          if ((await app.save(() => root.Cloud.removeMatch(m.id), "Partido borrado.")) && editing === m.id) edit();
        };
        change.classList.add("admin-only");
        remove.classList.add("admin-only");
        const finish = make("button", "Completar", "plain admin-only");
        finish.onclick = () => openMatch(m);
        actions.append(...[see, m.incompleto && finish, change, remove].filter(Boolean));
        return [
          m.fecha.split("-").reverse().join("/"),
          m.rival,
          m.lugar,
          `${m.favor}–${m.contra}${m.live ? " (en juego)" : m.incompleto ? " (incompleto)" : ""}`,
          actions,
        ];
      });
    $("matches").replaceChildren(
      rows.length
        ? table(["Fecha", "Rival", "Lugar", "Sets", ""], rows)
        : make("p", "Todavía no hay partidos grabados."),
    );
  }

  // Vista de solo lectura de un partido (#ver-<id>).
  let shown = null;
  function renderViewer() {
    if (!location.hash.startsWith("#ver-")) return (shown = null);
    const match = matches.find((m) => `#ver-${m.id}` === location.hash);
    // Changes in other matches must not erase the notes being written in this one.
    const state = JSON.stringify([location.hash, match, getPlayers().map((p) => p.nombre)]);
    if (state === shown) return;
    shown = state;
    if (!match)
      return $("viewer").replaceChildren(
        make("p", "Este partido no está disponible."),
        Object.assign(make("a", "Volver a partidos"), { href: "#partidos" }),
      );
    const saveNote =
      root.Auth.isAdmin() && !match.live
        ? (text) => app.save(() => root.Cloud.saveMatchNote(match.id, text), "Notas tácticas guardadas.")
        : null;
    root.Live.render($("viewer"), match, { players: getPlayers(), stats, notify, readOnly: true, saveNote });
  }

  function show() {
    const viewing = location.hash.startsWith("#ver-");
    $("v-partidos").classList.toggle("viewing", viewing);
    const page = viewing
      ? "partidos"
      : ["jugadores", "partidos"].includes(location.hash.slice(1))
        ? location.hash.slice(1)
        : "equipo";
    renderViewer();
    if (page !== "partidos") refresh();
    ["equipo", "jugadores", "partidos"].forEach((p) => {
      $(`v-${p}`).hidden = p !== page;
    });
    document.querySelector(".actions").hidden = page !== "jugadores";
    document.querySelectorAll(".topbar nav a").forEach((a) => a.toggleAttribute("aria-current", a.hash === `#${page}`));
  }

  // New data from the database. The typed forms stay, unless the squad has changed.
  function set(next, squadChanged, names) {
    matches = next;
    authors = names;
    renderMatches();
    renderTeam();
    paintLive();
    renderViewer();
    if (!squadChanged) return;
    renderSheet();
    $("import").replaceChildren();
  }

  function init(context) {
    app = context;
    getPlayers = context.players;
    stats = context.stats;
    notify = context.message;

    $("match").onsubmit = async (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target));
      const match = {
        ...f,
        id: formId,
        rival: f.rival.trim(),
        favor: Number(f.favor),
        contra: Number(f.contra),
        incompleto: f.incompleto === "on",
        jugadores: readSheet(),
      };
      if (!match.rival || match.favor === match.contra)
        return notify("error", "Indica el rival y un resultado en sets sin empate.");
      const save = () => (editing ? root.Cloud.correctMatch(match, before) : root.Cloud.saveMatch(match));
      if (await app.save(save, `Partido contra ${match.rival} guardado.`)) edit();
    };
    $("template").onclick = () =>
      root.XLSX
        ? root.Importer.template(getPlayers(), stats)
        : notify("error", "Sin conexión no se puede crear el Excel.");
    $("excel").onchange = async (e) => {
      const file = e.target.files[0];
      e.target.value = "";
      if (!file) return;
      try {
        const rows = await root.Data.readFile(file);
        if (!rows.length) throw new Error("El archivo está vacío.");
        root.Importer.review(
          $("import"),
          root.Importer.parse(rows, getPlayers(), stats),
          getPlayers(),
          stats,
          (result) => {
            if (Object.keys(readSheet()).length && !confirm("¿Sustituir las acciones anotadas por las del Excel?"))
              return;
            draft = result;
            renderSheet();
            notify("ok", "Excel cargado. Revisa los datos, completa fecha, rival y sets, y pulsa Guardar partido.");
          },
        );
      } catch (err) {
        notify("error", `No se pudo leer el archivo. ${err.message}`);
      }
    };
    $("cancel").onclick = () => edit();
    $("start").onsubmit = async (e) => {
      e.preventDefault();
      const form = e.target,
        button = form.querySelector("button");
      const f = Object.fromEntries(new FormData(form));
      if (!f.rival.trim() || button.disabled) return;
      button.disabled = true;
      const match = { ...f, rival: f.rival.trim(), id: crypto.randomUUID(), live: true, favor: 0, contra: 0 };
      if (await app.save(() => root.Cloud.saveMatch({ ...match, jugadores: {} }))) form.reset();
      button.disabled = false;
    };
    $("backup").onclick = download;
    $("restore").onchange = async (e) => {
      const file = e.target.files[0];
      e.target.value = "";
      if (!file) return;
      let data;
      try {
        data = JSON.parse(await file.text());
      } catch {}
      await restore(data);
    };
    const old = root.Data.legacy.read();
    $("legacy").hidden = !old;
    $("legacy").onclick = async () => {
      if (!(await restore(old))) return;
      root.Data.legacy.clear();
      $("legacy").hidden = true;
    };
    root.addEventListener("hashchange", show);
    edit();
  }

  function download() {
    const players = structuredClone(getPlayers());
    players.forEach((p) => {
      delete p.fotoUrl; // links to photos expire
      delete p.active;
    });
    const copy = { v: 3, players, matches, adjustments: root.Adjustments.all() };
    const link = make("a");
    link.href = URL.createObjectURL(new Blob([JSON.stringify(copy, null, 2)], { type: "application/json" }));
    link.download = "copia-equipo.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  // Replaces the data of the whole team with a copy. Old copies are a plain list of matches.
  async function restore(data) {
    const { matches: list, players, adjustments } = Array.isArray(data) ? { matches: data } : (data ?? {});
    const squad = players ? root.Data.restore(players, stats) : null;
    if (!valid(list) || (players && !squad) || (adjustments && !root.Adjustments.valid(adjustments))) {
      notify("error", "El archivo no es una copia válida.");
      return false;
    }
    const what = [
      squad && `la plantilla (${squad.length} jugadores)`,
      adjustments && `los ajustes (${adjustments.length})`,
      `los partidos (${matches.length} actuales por ${list.length} de la copia)`,
    ].filter(Boolean);
    const question = `Se sustituirán, para todo el equipo: ${what.join(", ")}. Antes se descargará una copia de lo actual. ¿Continuar?`;
    if (!confirm(question)) return false;
    download();
    const known = [...(squad ?? []), ...app.everyone()];
    const backup = { squad, adjustments, matches: list.map((m) => upgrade(m, known)) };
    const saved = await app.save(() => root.Cloud.restore(backup), "Copia recuperada.");
    if (saved) edit();
    return saved;
  }

  // Players with recorded matches that are no longer in the squad.
  const missing = () =>
    [...new Set(matches.flatMap((m) => Object.keys(m.jugadores)))]
      .filter((id) => !getPlayers().some((p) => p.id === id))
      .map(nameOf);

  root.Team = { init, set, show, liveChanged, liveReady, missing, matches: done };
})(window);
