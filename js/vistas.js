/* Portada del equipo y ficha del jugador. */
(function (root) {
  const TEAM = "CV Tortugas";
  const MONTHS = ["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"];
  const h = (tag, cls, ...kids) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    n.append(...kids.flat().filter((k) => k !== null && k !== undefined));
    return n;
  };
  // La temporada empieza en septiembre.
  const season = (date) => {
    const [y, m] = date.split("-").map(Number),
      a = m >= 9 ? y : y - 1;
    return `${a}/${String(a + 1).slice(2)}`;
  };
  const counts = (matches, id, key) =>
    root.Importer.ACTIONS[key].map((_, i) =>
      matches.reduce(
        (sum, m) =>
          sum + (id ? [m.jugadores[id] || {}] : Object.values(m.jugadores)).reduce((a, j) => a + (j[key]?.[i] || 0), 0),
        0,
      ),
    );
  const all = (list) => list.reduce((a, b) => a + b, 0);
  const pct = (part, whole) => (whole ? `${Math.round((100 * part) / whole)}%` : "—");
  // Puntos anotados: aces, ataques y bloqueos directos.
  const scored = (matches, id) => ["saque", "ataque", "bloqueo"].reduce((a, k) => a + counts(matches, id, k)[0], 0);
  const card = (label, value, sub) =>
    h("div", "kpi", h("span", "", label), h("strong", "", String(value)), h("small", "", sub || ""));
  const initials = (name) =>
    name
      .split(/\s+/)
      .map((w) => w[0])
      .slice(0, 2)
      .join("")
      .toUpperCase();
  const photo = (p, cls) => {
    const box = h("div", cls, String(p.dorsal || initials(p.nombre)));
    if (p.fotoUrl) {
      const img = h("img");
      img.alt = `Foto de ${p.nombre}`;
      img.onerror = () => img.remove();
      img.src = p.fotoUrl;
      box.append(img);
    }
    return box;
  };

  const decimal = (n) => String(Math.round(n * 10) / 10).replace(".", ",");
  const change = (n) => (n > 0 ? `+${decimal(n)}` : decimal(n));

  // Best average match rating in the 7 days ending on the last match. Overall grades do not count.
  function weeklyMvp(matches, players) {
    const last = matches
      .map((m) => m.fecha)
      .sort()
      .pop();
    const week = matches.filter((m) => Date.parse(last) - Date.parse(m.fecha) < 7 * 864e5);
    let rated = players
      .map((p) => {
        const r = root.Ratings.player(p.id, week);
        const ratings = week.map((m) => root.Ratings.match(p.id, m)).filter((x) => x !== null);
        return {
          p,
          r,
          week,
          note: all(ratings) / ratings.length,
          n: all(Object.values(r.actions)),
          pts: scored(week, p.id),
        };
      })
      .filter((x) => x.n > 0);
    if (rated.some((x) => x.n >= 5)) rated = rated.filter((x) => x.n >= 5);
    return rated.sort((a, b) => b.note - a.note || b.pts - a.pts); // the first one is the MVP
  }

  // Seasons with matches or adjustments, most recent first.
  const seasons = (matches) =>
    [...new Set([...matches, ...root.Adjustments.all()].map((x) => season(x.fecha)))].sort().reverse();
  const seasonGrades = (p, matches, year) => {
    const inYear = (x) => season(x.fecha) === year;
    return root.Ratings.grades(p, matches.filter(inYear), root.Adjustments.all().filter(inYear));
  };
  const currentGrades = (p, matches) => seasonGrades(p, matches, seasons(matches)[0]);

  function home(matches, players, stats) {
    const year = matches
      .map((m) => season(m.fecha))
      .sort()
      .pop();
    const list = matches.filter((m) => season(m.fecha) === year).sort((a, b) => b.fecha.localeCompare(a.fecha));
    const wins = list.filter((m) => m.favor > m.contra).length;
    const att = counts(list, null, "ataque"),
      rec = counts(list, null, "recepcion");
    const head = h(
      "header",
      "hero",
      h("div", "", h("h2", "", TEAM), h("p", "hint", year ? `Temporada ${year}` : "Sin partidos todavía")),
      Object.assign(h("a", "solid admin-only", "+ Nuevo partido"), { href: "#partidos" }),
    );
    const cards = h(
      "section",
      "kpis",
      card("Partidos", list.length, `${wins} victorias · ${list.length - wins} derrotas`),
      card("% Victorias", pct(wins, list.length)),
      card("Eficacia ataque", pct(att[0], all(att)), `${att[0]} puntos de ${all(att)} ataques`),
      card("Recepción +", pct(rec[0] + rec[1], all(rec)), `${all(rec)} recepciones`),
    );

    const mvp = h("aside", "panel mvp", h("h2", "", "MVP de la semana"));
    const ranked = list.length ? weeklyMvp(list, players) : [];
    if (ranked.length) {
      const { p, r, note, pts, week } = ranked[0];
      mvp.append(
        photo(p, "mvp-photo"),
        h("h3", "", p.nombre),
        h("p", "hint", [p.posicion, `${r.played} de ${week.length} partidos`].filter(Boolean).join(" · ")),
        h("div", "pair-kpi", card("Valoración", decimal(note), "sobre 10"), card("Puntos", pts, "en la semana")),
        ...stats.map((s) =>
          h("div", "line", h("span", "", s.label), h("b", "", r.actions[s.key] ? change(r.effects[s.key]) : "—")),
        ),
        Object.assign(h("button", "solid", "Tarjeta para Instagram"), {
          type: "button",
          onclick: () => root.MvpCard.openWeek(week, ranked),
        }),
      );
    } else mvp.append(h("p", "hint", "Aparecerá al grabar el primer partido."));

    const recent = h(
      "section",
      "panel",
      h("h2", "", "Últimos partidos"),
      list
        .slice(0, 5)
        .map((m) =>
          Object.assign(
            h(
              "a",
              `game ${m.favor > m.contra ? "won" : "lost"}`,
              h(
                "time",
                "",
                h("small", "", MONTHS[m.fecha.split("-")[1] - 1]),
                h("b", "", String(Number(m.fecha.split("-")[2]))),
              ),
              h("div", "", h("strong", "", `vs ${m.rival}`), h("small", "", m.parciales || m.lugar)),
              h("b", "result", `${m.favor}-${m.contra}`),
            ),
            { href: `#ver-${m.id}` },
          ),
        ),
      list.length
        ? Object.assign(h("a", "", "Ver temporada"), { href: "#partidos" })
        : h("p", "hint", "Todavía no hay partidos grabados."),
    );
    return { head, cards, mvp, recent, list };
  }

  const drafts = {}; // notes being written, by player: they survive looking at another player
  function notesPanel(p, actions) {
    const button = (text, onclick) => Object.assign(h("button", "plain", text), { type: "button", onclick });
    const area = (value, label) => {
      const box = Object.assign(h("textarea"), { rows: 3, required: true, maxLength: 2000, value });
      box.setAttribute("aria-label", label);
      return box;
    };
    const text = area(drafts[p.id] ?? "", "Nuevo apunte");
    text.placeholder = "Solo lo ve el cuerpo técnico";
    text.oninput = () => (drafts[p.id] = text.value);
    const form = h("form", "", text, h("button", "solid", "Añadir apunte"));
    form.onsubmit = async (e) => {
      e.preventDefault();
      const value = text.value.trim();
      if (!value) return;
      delete drafts[p.id];
      if (!(await actions.addNote(value))) drafts[p.id] = value;
    };
    const list = actions.notes.map((n) => {
      const day = new Date(n.date).toLocaleDateString("es", { day: "2-digit", month: "2-digit", year: "numeric" });
      const item = h("article", "private-note");
      const read = () =>
        item.replaceChildren(
          h("p", "", n.text),
          h(
            "div",
            "row",
            h("small", "", [day, n.author].filter(Boolean).join(" · ")),
            button("Editar", write),
            button("Borrar", () => actions.removeNote(n.id)),
          ),
        );
      const write = () => {
        const box = area(n.text, "Editar apunte");
        const edit = h("form", "", box, h("div", "row", h("button", "solid", "Guardar"), button("Cancelar", read)));
        edit.onsubmit = (e) => {
          e.preventDefault();
          if (box.value.trim()) actions.editNote(n.id, box.value.trim());
        };
        item.replaceChildren(edit);
        box.focus();
      };
      read();
      return item;
    });
    return h("section", "panel admin-only no-print notes", h("h2", "", "Apuntes privados"), form, list);
  }

  let chosen = null;
  function player(box, p, stats, matches, actions) {
    const years = seasons(matches);
    const year = years.includes(chosen) ? chosen : years[0];
    const list = matches
      .filter((m) => season(m.fecha) === year && m.jugadores[p.id])
      .sort((a, b) => a.fecha.localeCompare(b.fecha));
    const r = root.Ratings.player(p.id, list),
      grade = seasonGrades(p, matches, year),
      ratings = list.map((m) => root.Ratings.match(p.id, m)).filter((x) => x !== null),
      w = root.Ratings.weights(p.posicion);
    const c = Object.fromEntries(stats.map((s) => [s.key, counts(list, p.id, s.key)]));
    const pts = scored(list, p.id);

    const pick = h(
      "select",
      "",
      years.map((y) => new Option(`Temporada ${y}`, y)),
    );
    pick.value = year;
    pick.setAttribute("aria-label", "Temporada");
    pick.onchange = () => {
      chosen = pick.value;
      player(box, p, stats, matches, actions);
    };
    const pdf = h("button", "solid", "PDF");
    pdf.type = "button";
    pdf.onclick = () => print();
    const file = h("input");
    file.type = "file";
    file.accept = "image/*";
    file.onchange = () => file.files[0] && actions.photo(file.files[0]);
    const camera = h("label", "camera admin-only", "📷", file);
    camera.title = "Cambiar foto";
    const head = h(
      "header",
      "profile-head",
      h("div", "shirt-wrap", photo(p, "shirt"), camera),
      h("div", "who", h("p", "kicker", [p.posicion, TEAM].filter(Boolean).join(" · ")), h("h2", "", p.nombre)),
      years.length ? pick : null,
      pdf,
    );

    const cards = h(
      "section",
      "kpis",
      card("Partidos", r.played),
      card("Puntos", pts, r.played ? `${(pts / r.played).toFixed(1).replace(".", ",")} por partido` : ""),
      card("Eficacia ataque", pct(c.ataque[0], all(c.ataque)), `${c.ataque[0]} puntos de ${all(c.ataque)} ataques`),
      card(
        "Nota",
        decimal(grade.overall),
        ratings.length ? `sobre 100 · ${decimal(all(ratings) / ratings.length)} de 10 por partido` : "sobre 100",
      ),
    );
    const button = (text, cls, onclick) => Object.assign(h("button", cls, text), { type: "button", onclick });
    const cells = (tag, values) =>
      h(
        "tr",
        "",
        values.map((v) => h(tag, "", String(v))),
      );
    const breakdown = h(
      "section",
      "panel",
      h("h2", "", "Cómo sale la nota"),
      h(
        "p",
        "hint",
        "Nota base, más lo sumado o restado en los partidos de la temporada y los ajustes del cuerpo técnico. " +
          (w ? "El peso depende de la posición." : "Todos los fundamentos pesan lo mismo."),
      ),
      Object.assign(
        h(
          "div",
          "scroll",
          h(
            "table",
            "",
            cells("th", ["Fundamento", "Base", "Partidos", "Ajustes", "Nota", "Peso"]),
            stats.map((s) => {
              const d = grade.detail[s.key];
              const base = p[s.key] ?? `${d.base} (sin definir)`;
              const total = w ? all(Object.values(w)) : stats.length;
              const weight = pct(w ? w[s.key] : 1, total);
              return cells("td", [
                s.label,
                base,
                change(d.matches),
                change(d.manual),
                decimal(grade.scores[s.key]),
                weight,
              ]);
            }),
          ),
        ),
        { tabIndex: 0 },
      ),
    );

    // Staff tools: base grades and manual adjustments.
    const baseForm = h(
      "form",
      "base-form",
      h("h3", "", "Notas base"),
      h(
        "div",
        "fields",
        stats.map((s) => {
          const input = Object.assign(h("input"), { type: "number", name: s.key, min: 0, max: 100, step: 1 });
          input.value = p[s.key] ?? "";
          return h("label", "", s.label, input);
        }),
      ),
      Object.assign(h("button", "solid", "Guardar notas base"), { type: "submit" }),
    );
    baseForm.onsubmit = (e) => {
      e.preventDefault();
      actions.base(
        Object.fromEntries([...new FormData(baseForm)].map(([k, v]) => [k, v === "" ? undefined : Number(v)])),
      );
    };
    const field = (label, props) => h("label", "", label, Object.assign(h("input"), props));
    const skill = h(
      "select",
      "",
      stats.map((s) => new Option(s.label, s.key)),
    );
    skill.name = "key";
    const now = new Date();
    const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
      .map((n) => String(n).padStart(2, "0"))
      .join("-");
    const adjustForm = h(
      "form",
      "adjust-form",
      h("h3", "", "Ajuste por entrenamiento"),
      h(
        "div",
        "fields",
        h("label", "", "Fundamento", skill),
        field("Cambio", { name: "value", type: "number", min: -20, max: 20, step: 0.1, required: true }),
        field("Día", { name: "fecha", type: "date", value: today, required: true }),
        field("Motivo", { name: "motivo", required: true, maxLength: 200 }),
      ),
      Object.assign(h("button", "solid", "Añadir ajuste"), { type: "submit" }),
    );
    adjustForm.onsubmit = (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(adjustForm));
      if (Number(f.value) && f.motivo.trim())
        actions.adjust({ player: p.id, key: f.key, value: Number(f.value), fecha: f.fecha, motivo: f.motivo.trim() });
    };
    const own = root.Adjustments.all()
      .filter((a) => a.player === p.id && season(a.fecha) === year)
      .sort((a, b) => b.fecha.localeCompare(a.fecha));
    const history = own.map((a) =>
      h(
        "div",
        "line",
        h(
          "span",
          "",
          `${a.fecha.split("-").reverse().join("/")} · ${stats.find((s) => s.key === a.key).label} ${change(a.value)}${a.motivo ? ` · ${a.motivo}` : ""}`,
        ),
        button("Quitar", "plain", () => actions.unadjust(a.id)),
      ),
    );
    const staff = root.Auth.isAdmin()
      ? h("section", "panel admin-only no-print staff", h("h2", "", "Cuerpo técnico"), baseForm, adjustForm, history)
      : null;

    const notes = root.Auth.isAdmin() ? notesPanel(p, actions) : null;

    const max = Math.max(1, ...list.map((m) => scored([m], p.id)));
    const bars = h(
      "div",
      "bars",
      list.map((m) => {
        const value = scored([m], p.id),
          bar = h("i");
        bar.style.height = `${Math.round((140 * value) / max)}px`;
        return h("div", "", h("b", "", String(value)), bar, h("small", "", m.rival));
      }),
    );
    const radar = h("div", "radar");
    const order = ["saque", "recepcion", "ataque", "bloqueo", "defensa", "colocacion"].map((k) =>
      stats.find((s) => s.key === k),
    );
    const charts = h(
      "section",
      "charts",
      h("div", "panel", h("h2", "", "Puntos por partido"), list.length ? bars : h("p", "hint", "Sin partidos.")),
      h("div", "panel profile", h("h2", "", "Perfil del jugador"), radar),
    );

    const block = (title, key, labels, rate, text) => {
      const meter = h("i");
      if (rate) meter.style.width = `${Math.round((100 * rate[0]) / (rate[1] || 1))}%`;
      return h(
        "div",
        `panel stat ${key}`,
        h("h3", "", title, rate ? h("small", "", `${pct(...rate)} ${text}`) : null),
        rate ? h("div", "meter", meter) : null,
        labels.map((label, i) => h("div", "line", h("span", "", label), h("b", "", String(c[key][i])))),
      );
    };
    const s = c.saque,
      rc = c.recepcion;
    const blocks = h(
      "section",
      "blocks",
      block("Saque", "saque", ["Aces", "En juego", "Errores"], [s[0] + s[1], all(s)], "sin error"),
      block(
        "Recepción",
        "recepcion",
        ["Perfectas (#)", "Buenas (+)", "Malas (−)", "Errores"],
        [rc[0] + rc[1], all(rc)],
        "positiva",
      ),
      block(
        "Ataque",
        "ataque",
        ["Puntos", "Continuidad", "Errores", "Bloqueados"],
        [c.ataque[0], all(c.ataque)],
        "de acierto",
      ),
      block("Bloqueo", "bloqueo", ["Puntos", "Toques", "Blockout"]),
      block("Defensa", "defensa", ["Con continuación", "Sin continuación", "Errores"]),
      block("Colocación", "colocacion", ["Punto o atacante solo", "Buenas", "Errores"]),
    );

    box.replaceChildren(...[head, cards, charts, breakdown, notes, staff, blocks].filter(Boolean));
    const rounded = Object.fromEntries(Object.entries(grade.scores).map(([key, v]) => [key, Math.round(v)]));
    root.Radar.render(radar, order, { ...p, ...rounded });
  }

  root.Views = { home, player, currentGrades };
})(window);
