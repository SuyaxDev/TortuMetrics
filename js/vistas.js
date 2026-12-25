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
  const counts = (matches, name, key) =>
    root.Importer.ACTIONS[key].map((_, i) =>
      matches.reduce(
        (sum, m) =>
          sum +
          (name ? [m.jugadores[name] || {}] : Object.values(m.jugadores)).reduce((a, j) => a + (j[key]?.[i] || 0), 0),
        0,
      ),
    );
  const all = (list) => list.reduce((a, b) => a + b, 0);
  const pct = (part, whole) => (whole ? `${Math.round((100 * part) / whole)}%` : "—");
  // Puntos anotados: aces, ataques y bloqueos directos.
  const scored = (matches, name) => ["saque", "ataque", "bloqueo"].reduce((a, k) => a + counts(matches, name, k)[0], 0);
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
    if (p.foto) {
      const img = h("img");
      img.alt = `Foto de ${p.nombre}`;
      img.onerror = () => img.remove();
      img.src = p.foto;
      box.append(img);
    }
    return box;
  };

  // Mejor nota ponderada en los 7 días que terminan en el último partido.
  function weeklyMvp(matches, players) {
    const last = matches
      .map((m) => m.fecha)
      .sort()
      .pop();
    const week = matches.filter((m) => Date.parse(last) - Date.parse(m.fecha) < 7 * 864e5);
    let rated = players
      .map((p) => {
        const r = root.Ratings.player(p.nombre, week);
        return {
          p,
          r,
          week,
          note: root.Ratings.overall(p.posicion, r.scores),
          n: all(Object.values(r.actions)),
          pts: scored(week, p.nombre),
        };
      })
      .filter((x) => x.note !== null);
    if (rated.some((x) => x.n >= 5)) rated = rated.filter((x) => x.n >= 5);
    return rated.sort((a, b) => b.note - a.note || b.pts - a.pts)[0];
  }

  // Matches of the most recent season.
  function latestSeason(matches) {
    const year = matches
      .map((m) => season(m.fecha))
      .sort()
      .pop();
    return matches.filter((m) => season(m.fecha) === year);
  }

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
    const best = list.length && weeklyMvp(list, players);
    if (best) {
      const { p, r, note, pts, week } = best;
      mvp.append(
        photo(p, "mvp-photo"),
        h("h3", "", p.nombre),
        h("p", "hint", [p.posicion, `${r.played} de ${week.length} partidos`].filter(Boolean).join(" · ")),
        h("div", "pair-kpi", card("Nota", note, "sobre 100"), card("Puntos", pts, "en la semana")),
        ...stats.map((s) =>
          h(
            "div",
            "line",
            h("span", "", s.label),
            h("b", "", r.scores[s.key] === null ? "—" : String(r.scores[s.key])),
          ),
        ),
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

  let chosen = null;
  function player(box, p, stats, matches, onPhoto) {
    const years = [...new Set(matches.map((m) => season(m.fecha)))].sort().reverse();
    const year = years.includes(chosen) ? chosen : years[0];
    const list = matches
      .filter((m) => season(m.fecha) === year && m.jugadores[p.nombre])
      .sort((a, b) => a.fecha.localeCompare(b.fecha));
    const r = root.Ratings.player(p.nombre, list),
      note = root.Ratings.overall(p.posicion, r.scores),
      w = root.Ratings.weights(p.posicion);
    const c = Object.fromEntries(stats.map((s) => [s.key, counts(list, p.nombre, s.key)]));
    const pts = scored(list, p.nombre);

    const pick = h(
      "select",
      "",
      years.map((y) => new Option(`Temporada ${y}`, y)),
    );
    pick.value = year;
    pick.onchange = () => {
      chosen = pick.value;
      player(box, p, stats, matches, onPhoto);
    };
    const pdf = h("button", "solid", "PDF");
    pdf.type = "button";
    pdf.onclick = () => print();
    const file = h("input");
    file.type = "file";
    file.accept = "image/*";
    file.onchange = () => file.files[0] && onPhoto(file.files[0]);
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
      card("Valoración", note ?? "—", "sobre 100"),
    );
    const explain = h(
      "p",
      "explain",
      "La valoración y el perfil no son estadísticas directas: son notas medias de 1 a 100 de los partidos disputados, " +
        (w
          ? "con más peso en lo propio de su posición: " + stats.map((s) => `${s.label} ${w[s.key]} %`).join(", ") + "."
          : "con todos los fundamentos al mismo peso."),
    );

    const max = Math.max(1, ...list.map((m) => scored([m], p.nombre)));
    const bars = h(
      "div",
      "bars",
      list.map((m) => {
        const value = scored([m], p.nombre),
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

    box.replaceChildren(head, cards, explain, charts, blocks);
    root.Radar.render(radar, order, { ...p, ...r.scores });
  }

  root.Views = { home, player, latestSeason };
})(window);
