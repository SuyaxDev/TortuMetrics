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
  const upgrade = (m) =>
    m.v === 2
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
                  A[key].map((_, i) => (i === 0 ? ok : i === A[key].length - 1 ? ko : 0)),
                ]),
              ),
            ]),
          ),
        };

  function renderTeam() {
    const page = $("v-equipo"),
      players = getPlayers();
    const wins = matches.filter((m) => m.favor > m.contra).length;
    const sum = (k) => matches.reduce((a, m) => a + m[k], 0);
    const figures = make("section", undefined, "panel figures");
    [
      ["Partidos", matches.length],
      ["Ganados", wins],
      ["Perdidos", matches.length - wins],
      ["Sets", `${sum("favor")}–${sum("contra")}`],
    ].forEach(([label, value]) => {
      const d = make("div");
      d.append(make("strong", value), make("span", label));
      figures.append(d);
    });

    const level = make("section", undefined, "panel"),
      radar = make("div", undefined, "radar");
    const mean = { nombre: "el equipo" };
    stats.forEach((s) => {
      mean[s.key] = root.Grades.average(players.map((p) => p[s.key]));
    });
    level.append(make("h2", "Nivel medio de la plantilla"), radar);
    root.Radar.render(radar, stats, mean);

    const play = make("section", undefined, "panel");
    play.append(make("h2", "Rendimiento en partidos"));
    if (!matches.length) {
      const link = make("a", "Graba el primer partido");
      link.href = "#partidos";
      play.append(link);
    } else {
      const all = matches.flatMap((m) => Object.values(m.jugadores));
      const names = [...new Set(matches.flatMap((m) => Object.keys(m.jugadores)))];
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
                    matches.map((m) => m.jugadores[name] || {}),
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
              best && best[1] > 0 ? `${best[0]} (+${best[1]})` : "—",
            ];
          }),
        ),
      );
      const ranking = names
        .map((name) => {
          const values = stats.map((s) =>
            points(
              total(
                matches.map((m) => m.jugadores[name] || {}),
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
          ranking.map(([name, values, sum]) => [name, ...values.map(signed), signed(sum)]),
        ),
      );
    }
    page.replaceChildren(figures, level, play);
  }

  function renderSheet() {
    const names = [...new Set([...getPlayers().map((p) => p.nombre), ...Object.keys(draft)])];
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
    const rows = names.map((name) => {
      const out = make("strong", signed(points(total([draft[name] || {}], active), active)));
      const inputs = A[active].map(([action], i) => {
        const input = make("input", undefined, "count-input");
        Object.assign(input, {
          type: "number",
          min: 0,
          step: 1,
          inputMode: "numeric",
          value: draft[name]?.[active]?.[i] || "",
        });
        input.setAttribute("aria-label", `${name}, ${label}, ${action}`);
        input.oninput = () => {
          const record = (draft[name] ||= {});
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
      ["fecha", "rival", "lugar", "favor", "contra"].forEach((f) => {
        form.elements[f].value = match[f];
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
        const change = make("button", "Editar", "plain"),
          remove = make("button", "Borrar", "plain");
        change.onclick = () => {
          edit(m);
          $("form-title").scrollIntoView();
        };
        remove.onclick = () => {
          if (!confirm(`¿Borrar el partido contra ${m.rival}?`)) return;
          if (!save(matches.filter((x) => x.id !== m.id))) return;
          if (editing === m.id) edit();
          renderMatches();
          renderTeam();
        };
        actions.append(change, remove);
        return [m.fecha.split("-").reverse().join("/"), m.rival, m.lugar, `${m.favor}–${m.contra}`, actions];
      });
    $("matches").replaceChildren(
      rows.length
        ? table(["Fecha", "Rival", "Lugar", "Sets", ""], rows)
        : make("p", "Todavía no hay partidos grabados."),
    );
  }

  function show() {
    const page = ["jugadores", "partidos"].includes(location.hash.slice(1)) ? location.hash.slice(1) : "equipo";
    ["equipo", "jugadores", "partidos"].forEach((p) => {
      $(`v-${p}`).hidden = p !== page;
    });
    document.querySelector(".actions").hidden = page !== "jugadores";
    document.querySelectorAll(".topbar nav a").forEach((a) => a.toggleAttribute("aria-current", a.hash === `#${page}`));
  }

  function init(players, statList, message) {
    getPlayers = players;
    stats = statList;
    notify = message;
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || "[]");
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
        ...f,
        v: 2,
        id: editing ?? String(Date.now()),
        rival: f.rival.trim(),
        favor: Number(f.favor),
        contra: Number(f.contra),
        jugadores: readSheet(),
      };
      if (!match.rival || match.favor === match.contra)
        return notify("error", "Indica el rival y un resultado en sets sin empate.");
      if (!save([...matches.filter((m) => m.id !== match.id), match])) return;
      edit();
      renderMatches();
      renderTeam();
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
    $("backup").onclick = () => {
      const link = make("a");
      link.href = URL.createObjectURL(new Blob([JSON.stringify(matches, null, 2)], { type: "application/json" }));
      link.download = "partidos.json";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    };
    $("restore").onchange = async (e) => {
      const file = e.target.files[0];
      e.target.value = "";
      if (!file) return;
      try {
        const data = JSON.parse(await file.text());
        if (!valid(data)) throw new Error();
        if (!confirm(`¿Sustituir los ${matches.length} partidos actuales por los ${data.length} de la copia?`)) return;
        if (save(data.map(upgrade))) {
          edit();
          renderMatches();
          renderTeam();
        }
      } catch {
        notify("error", "El archivo no es una copia de partidos válida.");
      }
    };
    root.addEventListener("hashchange", show);
    edit();
    renderMatches();
    renderTeam();
    show();
  }

  // Tras cambiar la plantilla, conserva lo que ya estuviera escrito.
  function refresh() {
    renderSheet();
    renderTeam();
    $("import").replaceChildren();
  }

  root.Team = { init, refresh };
})(window);
