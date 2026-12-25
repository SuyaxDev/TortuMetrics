/* Partidos grabados, estadísticas globales y navegación entre apartados. */
(function (root) {
  const KEY = "radar-equipo:partidos:v1";
  const $ = (id) => document.getElementById(id);
  const make = (tag, content, cls) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (content !== undefined) n.textContent = content;
    return n;
  };
  let getPlayers,
    stats,
    notify,
    changed,
    matches = [],
    editing = null,
    locked = false;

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

  function save(next) {
    if (!root.Auth.isAdmin()) return false;
    // Si lo guardado no se pudo leer, no se sobrescribe.
    if (locked) {
      notify("error", "Los partidos guardados no se pueden leer; no se ha cambiado nada.");
      return false;
    }
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      notify("error", "El navegador no permite guardar el partido.");
      return false;
    }
    matches = next;
    return true;
  }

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
  function upgrade(old) {
    const m = fromTotals(old);
    if (m.v === 3) return m;
    const jugadores = {},
      nombres = {};
    Object.entries(m.jugadores).forEach(([name, record]) => {
      const { norm, slug } = root.Data;
      const id = getPlayers().find((p) => norm(p.nombre) === norm(name))?.id ?? slug(name);
      jugadores[id] = record;
      nombres[id] = name;
    });
    return { ...m, v: 3, jugadores, nombres };
  }
  // Players that left the squad keep the name stored in their matches.
  const nameOf = (id) =>
    getPlayers().find((p) => p.id === id)?.nombre ?? matches.find((m) => m.nombres?.[id])?.nombres[id] ?? id;

  const done = () => matches.filter((m) => !m.live);

  function renderLive() {
    const match = matches.find((m) => m.live),
      box = $("live");
    $("start").hidden = !!match;
    box.hidden = !match;
    const banner = $("banner");
    if (banner) banner.hidden = !match;
    if (!match) return box.replaceChildren();
    if (banner) banner.textContent = `Partido en juego: vs ${match.rival} · Ver en directo`;
    root.Live.render(box, match, {
      players: getPlayers(),
      stats,
      notify,
      store: (next) => save(matches.map((m) => (m.id === next.id ? next : m))),
      finish: (next) => {
        if (save(matches.map((m) => (m.id === next.id ? next : m)))) {
          renderLive();
          update();
        }
      },
      remove: () => {
        if (confirm("¿Borrar el partido en juego?") && save(matches.filter((m) => m.id !== match.id))) {
          renderLive();
          update();
        }
      },
    });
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
    page.replaceChildren(view.head, banner, view.cards, grid, view.recent);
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
    form.reset();
    if (match)
      ["fecha", "rival", "lugar", "favor", "contra", "parciales"].forEach((f) => {
        form.elements[f].value = match[f] ?? "";
      });
    draft = structuredClone(match?.jugadores ?? {});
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
          if (m.live) return $("live").scrollIntoView();
          edit(m);
          $("manual").open = true;
          $("form-title").scrollIntoView();
        };
        remove.onclick = () => {
          if (!confirm(`¿Borrar el partido contra ${m.rival}?`)) return;
          if (!save(matches.filter((x) => x.id !== m.id))) return;
          if (editing === m.id) edit();
          renderLive();
          update();
        };
        change.classList.add("admin-only");
        remove.classList.add("admin-only");
        actions.append(see, change, remove);
        return [
          m.fecha.split("-").reverse().join("/"),
          m.rival,
          m.lugar,
          `${m.favor}–${m.contra}${m.live ? " (en juego)" : ""}`,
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
  function renderViewer() {
    if (!location.hash.startsWith("#ver-")) return;
    const match = matches.find((m) => `#ver-${m.id}` === location.hash);
    if (!match)
      return $("viewer").replaceChildren(
        make("p", "Este partido no está disponible."),
        Object.assign(make("a", "Volver a partidos"), { href: "#partidos" }),
      );
    root.Live.render($("viewer"), match, { players: getPlayers(), stats, notify, readOnly: true });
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
    ["equipo", "jugadores", "partidos"].forEach((p) => {
      $(`v-${p}`).hidden = p !== page;
    });
    document.querySelector(".actions").hidden = page !== "jugadores";
    document.querySelectorAll(".topbar nav a").forEach((a) => a.toggleAttribute("aria-current", a.hash === `#${page}`));
  }

  function update() {
    renderMatches();
    renderTeam();
    changed();
  }

  function init(players, statList, message, onChange, setPlayers) {
    changed = onChange;
    getPlayers = players;
    stats = statList;
    notify = message;
    try {
      const local = localStorage.getItem(KEY);
      const saved = JSON.parse(local || "[]");
      if (!valid(saved)) throw new Error();
      matches = saved.map(upgrade);
    } catch {
      locked = true;
      notify("error", "No se han podido leer los partidos guardados.");
    }

    $("match").onsubmit = (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target));
      const match = {
        ...matches.find((m) => m.id === editing),
        ...f,
        v: 3,
        id: editing ?? String(Date.now()),
        rival: f.rival.trim(),
        favor: Number(f.favor),
        contra: Number(f.contra),
        jugadores: readSheet(),
      };
      match.nombres = Object.fromEntries(Object.keys(match.jugadores).map((id) => [id, nameOf(id)]));
      // Set scores typed by hand replace the ones recorded live.
      if (match.sets && match.parciales !== match.sets.map((s) => s.join("-")).join(" ")) delete match.sets;
      if (!match.rival || match.favor === match.contra)
        return notify("error", "Indica el rival y un resultado en sets sin empate.");
      if (!save([...matches.filter((m) => m.id !== match.id), match])) return;
      edit();
      update();
      notify("ok", `Partido contra ${match.rival} guardado.`);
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
    $("start").onsubmit = (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target));
      if (!f.rival.trim()) return;
      if (save([...matches, root.Live.fresh({ ...f, rival: f.rival.trim() })])) {
        e.target.reset();
        renderLive();
        update();
      }
    };
    $("backup").onclick = () => {
      const copy = { v: 3, players: getPlayers(), matches, adjustments: root.Adjustments.all() };
      const link = make("a");
      link.href = URL.createObjectURL(new Blob([JSON.stringify(copy, null, 2)], { type: "application/json" }));
      link.download = "copia-equipo.json";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    };
    $("restore").onchange = async (e) => {
      const file = e.target.files[0];
      e.target.value = "";
      if (!file) return;
      try {
        const data = JSON.parse(await file.text());
        // Old copies are a plain list of matches.
        const full = !Array.isArray(data);
        const list = full ? data.matches : data;
        const squad = full ? root.Data.restore(data.players, stats) : null;
        if (!valid(list) || (full && (!squad || !root.Adjustments.valid(data.adjustments)))) throw new Error();
        const question = full
          ? `¿Sustituir la plantilla, los ajustes y los ${matches.length} partidos actuales por los de la copia (${squad.length} jugadores y ${list.length} partidos)?`
          : `¿Sustituir los ${matches.length} partidos actuales por los ${list.length} de la copia?`;
        if (!confirm(question)) return;
        if (full && !(setPlayers(squad) && root.Adjustments.replace(data.adjustments)))
          return notify("error", "El navegador no permite guardar la copia completa.");
        if (save(list.map(upgrade))) {
          edit();
          renderLive();
          update();
        }
      } catch {
        notify("error", "El archivo no es una copia válida.");
      }
    };
    root.addEventListener("hashchange", show);
    // Si se anota en otra pestaña de este navegador, se actualiza sola.
    root.addEventListener("storage", (e) => {
      if (e.key !== KEY) return;
      try {
        const next = JSON.parse(e.newValue || "[]");
        if (!valid(next)) return;
        matches = next.map(upgrade);
        renderLive();
        update();
        renderViewer();
      } catch {}
    });
    edit();
    renderLive();
    update();
    show();
  }

  // Tras cambiar la plantilla, conserva lo que ya estuviera escrito.
  function refresh() {
    renderSheet();
    renderTeam();
    renderLive();
    $("import").replaceChildren();
  }

  // Players with recorded matches that are no longer in the squad.
  const missing = () =>
    [...new Set(matches.flatMap((m) => Object.keys(m.jugadores)))]
      .filter((id) => !getPlayers().some((p) => p.id === id))
      .map(nameOf);

  root.Team = { init, refresh, missing, matches: done };
})(window);
