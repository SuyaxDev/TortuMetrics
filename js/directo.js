/* Anotación en directo: marcador, sets, rotación y acciones. */
(function (root) {
  // Acciones que acaban la jugada: true = punto nuestro, false = punto rival.
  const ENDS = {
    saque: { 0: true, 2: false },
    recepcion: { 3: false },
    bloqueo: { 0: true, 2: false },
    defensa: { 2: false },
    ataque: { 0: true, 2: false, 3: false },
  };
  const h = (tag, cls, ...kids) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    n.append(...kids.flat().filter((k) => k !== null && k !== undefined));
    return n;
  };
  const btn = (text, cls, fn) => Object.assign(h("button", cls, text), { type: "button", onclick: fn });
  const pct = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : "—");
  const sum = (list) => (list || []).reduce((a, b) => a + b, 0);
  const table = (head, rows) =>
    Object.assign(
      h(
        "div",
        "scroll",
        h(
          "table",
          "",
          h(
            "tr",
            "",
            head.map((x) => h("th", "", x)),
          ),
          rows.map((r) =>
            h(
              "tr",
              "",
              r.map((x) => h("td", "", String(x))),
            ),
          ),
        ),
      ),
      { tabIndex: 0 },
    );
  const SKIPPED = "radar-equipo:sin-alineacion"; // match, and set, in which this person did not want to choose the six
  let selected = null,
    openId = null,
    draft = null, // lineup being chosen: { set, zones, setter, asked }. asked = opened with a button
    swap = null; // substitution being made: { out }

  // Filas del resumen: una por jugador con alguna acción.
  function summary(m) {
    return Object.entries(m.jugadores)
      .map(([name, j]) => {
        const n = (k) => j[k]?.[0] || 0,
          rec = j.recepcion || [];
        return [
          name,
          n("saque") + n("ataque") + n("bloqueo"),
          `${n("saque")}/${sum(j.saque)}`,
          `${n("ataque")}/${sum(j.ataque)}`,
          pct((rec[0] || 0) + (rec[1] || 0), sum(rec)),
          n("bloqueo"),
          j,
        ];
      })
      .sort((a, b) => b[1] - a[1]);
  }

  function render(box, match, ctx) {
    const { players, stats, readOnly } = ctx,
      later = !match.live, // completing a finished match: only actions, the result does not change
      A = root.Importer.ACTIONS;
    if (!readOnly && openId !== match.id) {
      openId = match.id;
      selected = draft = swap = null;
    }
    const change = (...events) => {
      document.activeElement?.blur(); // some phones keep the focus in the notes
      ctx.log(...events);
    };
    const current = players.find((p) => p.id === selected);
    const name = (id) => players.find((p) => p.id === id)?.nombre ?? match.nombres?.[id] ?? id;
    const [a, b] = match.score || [0, 0],
      sets = match.sets || [],
      over = Math.max(match.favor, match.contra) >= 3; // best of five

    const side = (title, name, value, won) =>
      h(
        "div",
        `team ${won ? "us" : ""}`,
        h("small", "", title),
        h("strong", "", name),
        h("b", "", String(value)),
        Object.assign(
          btn("+1", "solid", () => change({ kind: "point", won })),
          { disabled: over },
        ),
      );
    const waiting = ctx.waiting
      ? h("p", "live-alert", `Sin conexión · ${ctx.waiting} ${ctx.waiting === 1 ? "cambio" : "cambios"} por enviar`)
      : null;
    const board = h(
      "section",
      "panel board-live",
      h("p", "", `SET ${sets.length + 1} · Sets ${match.favor} – ${match.contra}`),
      waiting,
      match.dispute
        ? h(
            "p",
            "live-alert",
            "Dos personas han dado el último punto a equipos distintos. Cuenta el primero: anula abajo el que esté mal.",
          )
        : null,
      h("div", "teams", side("Equipo", "CV Tortugas", a, true), side("Rival", match.rival, b, false)),
      h(
        "p",
        "",
        sets.map((s, i) => h("span", "chip", `Set ${i + 1}: ${s.join("-")}`)),
      ),
      over
        ? h("p", "hint", "Partido decidido. Completa lo que falte y pulsa Finalizar.")
        : btn(`Sumar set (empezar el set ${sets.length + 2})`, "plain", () => {
            const goal = sets.length === 4 ? 15 : 25;
            if (a === b) return ctx.notify("error", "No se puede cerrar un set empatado.");
            if (
              (Math.max(a, b) < goal || Math.abs(a - b) < 2) &&
              !confirm(`El marcador es ${a}-${b}. ¿Cerrar el set igualmente?`)
            )
              return;
            change({ kind: "set_end" });
          }),
    );

    const rotate = (step) =>
      change({
        kind: "rotation",
        rotation: ((match.rotation - 1 + step + 6) % 6) + 1,
        serving: match.serving,
      });
    const serve = (text, value) =>
      btn(text, match.serving === value ? "solid" : "plain", () =>
        change({ kind: "rotation", rotation: match.rotation, serving: value }),
      );
    const serveButtons = () => [serve("Sacamos nosotros", true), serve("Saca el rival", false)];
    const rotation = h(
      "section",
      "panel",
      h(
        "div",
        "bar",
        h("h3", "", "Rotación (zona del colocador)"),
        h(
          "div",
          "row",
          btn("‹", "plain", () => rotate(-1)),
          h("strong", "rot", `R${match.rotation}`),
          btn("›", "plain", () => rotate(1)),
        ),
      ),
      h("div", "row", serveButtons()),
    );

    const redraw = () => render(box, match, ctx);
    // The court is no longer fixed on the screen in these steps: go to it.
    const redrawThere = () => {
      redraw();
      box.querySelector(".on-court")?.scrollIntoView();
    };
    const player = (id) => players.find((p) => p.id === id);
    const is = (p, position) => root.Data.norm(p?.posicion ?? "").startsWith(position);
    // Two players with the same first name also need the surname.
    const short = (id) => {
      const [first, last] = name(id).split(" ");
      return last && players.some((p) => p.id !== id && p.nombre.split(" ")[0] === first)
        ? `${first} ${last[0]}.`
        : first;
    };
    const chip = (p, on, fn) => {
      const b = btn("", on ? "solid" : "plain", fn);
      b.setAttribute("aria-pressed", on);
      b.append(h("b", "", String(p.dorsal || "–")), ` ${p.nombre}`, h("small", "", p.posicion));
      return b;
    };
    // The court as seen from the bench: the net is at the top.
    const court = (inZones, on, fn, serving) =>
      h(
        "div",
        "court",
        [4, 3, 2, 5, 6, 1].map((zone) => {
          const id = inZones[zone - 1];
          const b = btn("", id && on(id) ? "solid" : "plain", () => fn(id, zone));
          b.append(
            h("small", "", `Z${zone}${zone === 1 && serving ? " · Saca" : ""}`),
            h("b", "", id ? String(player(id)?.dorsal || "–") : "+"),
            h("span", "", id ? short(id) : "Libre"),
          );
          b.title = id ? name(id) : "";
          b.setAttribute("aria-pressed", Boolean(id && on(id)));
          return b;
        }),
      );

    const setNumber = sets.length + 1,
      hasCourt = Boolean(match.lineup) && !later;
    const skipKey = `${match.id} ${match.lineup ? setNumber : ""}`;
    const chosen = match.starters?.set === setNumber; // the lineup of this set is already known
    if (draft && (later || over || draft.set !== setNumber || (chosen && !draft.asked))) draft = null;
    const begin = (inZones, asked) => {
      draft = { set: setNumber, asked, zones: inZones.map((id) => (player(id) ? id : null)), setter: null };
    };
    // At the start of each set, with the ones who started the last one.
    if (!draft && !later && !over && !chosen && match.rally === 1 && sessionStorage.getItem(SKIPPED) !== skipKey)
      begin(match.starters?.zones ?? Array(6).fill(null));
    const onCourt = hasCourt ? root.Events.zones(match.lineup, match.rotation) : [];
    // The libero comes in and out all the time, so they can be chosen without a substitution.
    const liberos = hasCourt ? players.filter((p) => is(p, "libero") && !onCourt.includes(p.id)) : [];
    if (!current || (hasCourt && !onCourt.includes(selected) && !liberos.includes(current))) selected = null;
    if (!hasCourt || (swap?.out && !onCourt.includes(swap.out))) swap = null;

    function lineupPanel() {
      const { zones } = draft,
        missing = zones.filter((id) => !id).length;
      const inside = zones.filter(Boolean);
      const setter = inside.includes(draft.setter)
        ? draft.setter
        : (inside.find((id) => is(player(id), "colocador")) ?? inside[0]);
      const choice = h(
        "select",
        "",
        inside.map((id) => new Option(name(id), id, false, id === setter)),
      );
      choice.onchange = () => (draft.setter = choice.value);
      const put = (zone, id) => {
        zones[zone - 1] = id;
        redraw();
      };
      return h(
        "section",
        "panel on-court swapping",
        h("h3", "", draft.asked ? "¿Quién está en pista?" : `¿Quién empieza el set ${setNumber}?`),
        h("p", "hint", "Toca a los 6 por orden de zona, empezando por la 1. Toca una zona para vaciarla."),
        court(
          zones,
          () => true,
          (id, zone) => id && put(zone, null),
        ),
        h(
          "div",
          "picker wrap",
          players
            .filter((p) => !zones.includes(p.id))
            .map((p) => {
              const b = chip(p, false, () => put(zones.indexOf(null) + 1, p.id));
              b.disabled = !missing;
              return b;
            }),
        ),
        missing ? null : h("label", "", "Colocador (marca la rotación) ", choice),
        h("div", "row", serveButtons()),
        h(
          "div",
          "row",
          Object.assign(
            btn(missing ? `Faltan ${missing}` : "Guardar los 6", "solid", () => {
              const rotation = zones.indexOf(choice.value) + 1;
              const event = { kind: "lineup", rotation, lineup: root.Events.lineupOf(zones, rotation) };
              draft = null;
              change(event);
            }),
            { disabled: missing > 0 },
          ),
          btn("Ahora no", "plain", () => {
            draft = null;
            sessionStorage.setItem(SKIPPED, skipKey);
            redraw();
          }),
        ),
      );
    }

    function courtPanel() {
      const last = match.rallies.at(-1);
      const rotated = last?.set === setNumber && last.won && !last.serving;
      const pick = (id) => {
        if (swap) swap.out = id;
        else selected = id;
        redraw();
      };
      const enter = (p) => {
        const out = swap.out;
        swap = null;
        if (selected === out) selected = p.id;
        change({ kind: "sub", player_id: p.id, player_out: out });
      };
      return h(
        "section",
        `panel on-court ${swap ? "swapping" : ""}`,
        h(
          "div",
          "bar",
          h("h3", "", swap ? "Cambio" : "1 · Elige jugador"),
          h(
            "div",
            "row",
            btn(swap ? "Cancelar" : "Cambio", "plain", () => {
              swap = swap ? null : { out: null };
              redrawThere();
            }),
            swap
              ? null
              : btn("Corregir pista", "plain", () => {
                  begin(onCourt, true);
                  draft.setter = match.lineup[0];
                  redrawThere();
                }),
          ),
        ),
        swap
          ? h("p", "live-alert", swap.out ? `Sale ${name(swap.out)}. ¿Quién entra?` : "¿Quién sale?")
          : h(
              "p",
              "turn",
              rotated ? h("strong", "", "↻ Hemos rotado · ") : null,
              `R${match.rotation} · `,
              match.serving ? `Saca ${name(onCourt[0])}` : "Saca el rival",
            ),
        court(onCourt, (id) => id === (swap ? swap.out : selected), pick, match.serving),
        swap || !liberos.length
          ? null
          : h(
              "div",
              "picker",
              liberos.map((p) => chip(p, p.id === selected, () => pick(p.id))),
            ),
        swap?.out
          ? h(
              "div",
              "picker wrap",
              players.filter((p) => !onCourt.includes(p.id)).map((p) => chip(p, false, () => enter(p))),
            )
          : null,
      );
    }

    // Without a lineup, or in a finished match: the whole squad.
    const everyone = () =>
      h(
        "section",
        "panel",
        h(
          "div",
          "bar",
          h("h3", "", "1 · Elige jugador"),
          later || over
            ? null
            : btn("Elegir los 6 en pista", "plain", () => {
                begin(Array(6).fill(null), true);
                redraw();
              }),
        ),
        h(
          "div",
          "picker",
          players.map((p) =>
            chip(p, p.id === selected, () => {
              selected = p.id;
              redraw();
            }),
          ),
        ),
      );

    // Undo only affects what this account has logged; the list below can cancel anything.
    const own = ctx.entries?.findLast((e) => e.mine);
    const actions = h(
      "section",
      "panel",
      h(
        "div",
        "bar",
        h("h3", "", `2 · Registra la acción${current ? ` · ${current.nombre}` : ""}`),
        Object.assign(
          btn("Deshacer", "plain", () => {
            document.activeElement?.blur();
            ctx.cancel(own);
          }),
          { disabled: !own },
        ),
      ),
      stats.map((s) =>
        h(
          "div",
          "",
          h("h4", "", s.label),
          h(
            "div",
            "acts",
            A[s.key].map(([label, value], i) => {
              const b2 = btn(label, `act ${value > 0 ? "good" : value < 0 ? "bad" : ""}`, () =>
                change(
                  { kind: "action", player_id: selected, skill: s.key, action_index: i },
                  ...(!later && !over && ENDS[s.key]?.[i] !== undefined
                    ? [{ kind: "point", won: ENDS[s.key][i] }]
                    : []),
                ),
              );
              b2.disabled = !selected;
              b2.append(h("b", "", String(match.jugadores[selected]?.[s.key]?.[i] || 0)));
              return b2;
            }),
          ),
        ),
      ),
    );

    const rows = summary(match),
      total = (k) => rows.reduce((x, r) => [x[0] + (r[6][k]?.[0] || 0), x[1] + sum(r[6][k])], [0, 0]);
    const rec = rows.reduce((x, r) => x + (r[6].recepcion?.[0] || 0) + (r[6].recepcion?.[1] || 0), 0);
    const note = (id) => root.Ratings.match(id, match)?.toFixed(1).replace(".", ",") ?? "—";
    const HEAD = ["Jugador", "Pts", "Saq", "Atq", "Rec+", "Blq", "Val"];
    const lines = rows.map((r) => [name(r[0]), ...r.slice(1, 6), note(r[0])]);
    const card = (label, value) => h("div", "kpi", h("span", "", label), h("strong", "", String(value)));
    const resume = h(
      "section",
      "panel",
      h("h3", "", "Resumen del partido"),
      h(
        "div",
        "kpis",
        card(
          "Puntos",
          rows.reduce((x, r) => x + r[1], 0),
        ),
        card("Aces", total("saque")[0]),
        card("Atq ef", pct(...total("ataque"))),
        card("Rec+", pct(rec, total("recepcion")[1])),
      ),
      table(HEAD, lines),
    );

    const byRotation = [1, 2, 3, 4, 5, 6].map((r) => {
      const list = (match.rallies || []).filter((x) => x.r === r),
        won = list.filter((x) => x.won).length;
      const receive = list.filter((x) => !x.serving),
        serve = list.filter((x) => x.serving);
      return [
        `R${r}`,
        won,
        list.length - won,
        pct(receive.filter((x) => x.won).length, receive.length),
        pct(serve.filter((x) => x.won).length, serve.length),
        2 * won - list.length,
      ];
    });
    const rotations = h(
      "section",
      "panel",
      h("h3", "", "Por rotación"),
      table(["Rot", "Ganados", "Perdidos", "Side-out", "Break", "+/−"], byRotation),
    );
    const notes = h("textarea");
    Object.assign(notes, {
      rows: 4,
      value: match.notas || "",
      placeholder: "Observaciones tácticas, rotaciones, lesiones…",
    });
    notes.onchange = () => ctx.note(notes.value);

    const excel = () => {
      if (!root.XLSX) return ctx.notify("error", "Sin conexión no se puede crear el Excel.");
      const book = root.XLSX.utils.book_new();
      root.XLSX.utils.book_append_sheet(book, root.XLSX.utils.aoa_to_sheet([HEAD, ...lines]), "Resumen");
      root.XLSX.utils.book_append_sheet(
        book,
        root.XLSX.utils.aoa_to_sheet([["Rot", "Ganados", "Perdidos", "Side-out", "Break", "+/−"], ...byRotation]),
        "Rotaciones",
      );
      root.XLSX.writeFile(book, `partido-${match.fecha}.xlsx`);
    };
    if (readOnly) {
      const team = (name, value, us) =>
        h("div", `team ${us ? "us" : ""}`, h("strong", "", name), h("b", "", String(value)));
      const done = sets.length
        ? sets.map((s, i) => `Set ${i + 1}: ${s.join("-")}`)
        : (match.parciales || "").split(" ").filter(Boolean);
      const view = h(
        "section",
        "panel board-live",
        h(
          "p",
          "",
          match.live
            ? h(
                "span",
                "chip live-chip",
                `En juego · Set ${sets.length + 1} · Sets ${match.favor} – ${match.contra} · R${match.rotation} · Saca ${match.serving ? "CV Tortugas" : match.rival}`,
              )
            : match.incompleto
              ? "Finalizado · Faltan acciones por anotar"
              : "Finalizado",
        ),
        h(
          "div",
          "teams",
          team("CV Tortugas", match.live ? a : match.favor, true),
          team(match.rival, match.live ? b : match.contra),
        ),
        h(
          "p",
          "",
          done.map((t) => h("span", "chip", t)),
        ),
      );
      const fundamentals = h(
        "section",
        "blocks",
        stats.map((s) =>
          h(
            "div",
            "panel stat",
            h("h3", "", s.label),
            A[s.key].map(([label], i) =>
              h(
                "div",
                "line",
                h("span", "", label),
                h("b", "", String(rows.reduce((x, r) => x + (r[6][s.key]?.[i] || 0), 0))),
              ),
            ),
          ),
        ),
      );
      const top = h(
        "header",
        "hero",
        h(
          "div",
          "",
          h("p", "kicker", `${match.fecha.split("-").reverse().join("/")} · ${match.lugar}`),
          h("h2", "", `vs ${match.rival}`),
        ),
        h(
          "div",
          "row no-print",
          h("a", "plain", "Volver"),
          btn("PDF", "plain", () => print()),
          btn("Excel", "plain", excel),
          btn("MVP", "plain", mvp),
        ),
      );
      top.querySelector("a").href = "#partidos";
      // Tactical notes of a finished match. ctx.saveNote only exists for the staff.
      let tactics = null;
      if (ctx.saveNote) {
        notes.onchange = null;
        notes.setAttribute("aria-label", "Notas tácticas");
        tactics = h(
          "section",
          "panel admin-only no-print notes",
          h("h3", "", "Notas tácticas"),
          h("p", "hint", "Solo las ve el cuerpo técnico."),
          notes,
          btn("Guardar notas", "solid", () => ctx.saveNote(notes.value.trim())),
        );
      }
      return box.replaceChildren(
        ...[top, view, resume, fundamentals, match.rallies?.length ? rotations : null, tactics].filter(Boolean),
      );
    }
    const head = h(
      "header",
      "hero",
      h("div", "", h("p", "kicker", match.fecha.split("-").reverse().join("/")), h("h2", "", `vs ${match.rival}`)),
      h(
        "div",
        "row no-print",
        later ? btn("Cerrar", "plain", ctx.close) : btn("Borrar", "plain", ctx.remove),
        btn("PDF", "plain", () => print()),
        btn("Excel", "plain", excel),
        btn("MVP", "plain", mvp),
        later ? null : btn("Finalizar incompleto", "plain", () => ctx.finish(true)),
        later ? btn("Marcar como completo", "solid", ctx.complete) : btn("Finalizar", "solid", () => ctx.finish(false)),
      ),
    );
    function mvp() {
      root.MvpCard.open(match, players);
    }
    const describe = (e) => {
      if (e.kind === "action") return `${name(e.player_id)} · ${labels[e.skill]}: ${A[e.skill][e.action_index][0]}`;
      if (e.kind === "point") return e.won ? "Punto nuestro" : "Punto del rival";
      if (e.kind === "set_end") return `Fin del set ${e.set_number}`;
      if (e.kind === "sub") return `Cambio: entra ${name(e.player_id)} por ${name(e.player_out)}`;
      if (e.kind === "lineup") return `En pista: ${e.lineup.map(short).join(", ")}`;
      return `Corrección: R${e.rotation}, ${e.serving ? "sacamos nosotros" : "saca el rival"}`;
    };
    const labels = Object.fromEntries(stats.map((s) => [s.key, s.label]));
    const recent = h(
      "section",
      "panel no-print recent",
      h("h3", "", "Últimas anotaciones"),
      ctx.entries.length ? null : h("p", "hint", "Aquí aparecerá lo que anote cada persona."),
      ctx.entries
        .slice(-8)
        .reverse()
        .map((entry) =>
          h(
            "div",
            "line",
            h(
              "span",
              "",
              entry.events.map(describe).join(" · "),
              h("small", "", entry.mine ? "Tú" : ctx.authors[entry.by] || "Otra persona"),
            ),
            btn("Anular", "plain", () => ctx.cancel(entry)),
          ),
        ),
    );
    // Built only when used: it takes the connection notice out of the scoreboard.
    const missing = () =>
      h(
        "section",
        "panel board-live",
        h("p", "", `Partido finalizado ${match.favor}–${match.contra} · Completando acciones`),
        waiting,
        h("p", "hint", "Lo que anotes aquí no cambia el marcador. Para corregir el resultado, usa Editar."),
      );
    const scrolled = box.querySelector(".picker")?.scrollLeft ?? 0;
    box.replaceChildren(
      head,
      later ? missing() : board,
      h(
        "div",
        "live-grid",
        h(
          "div",
          "column no-print",
          later || draft ? null : rotation,
          draft ? lineupPanel() : hasCourt ? courtPanel() : everyone(),
          actions,
          recent,
        ),
        h(
          "div",
          "column",
          resume,
          match.rallies?.length || !later ? rotations : null,
          h("section", "panel", h("h3", "", "Notas del partido"), notes),
        ),
      ),
    );
    // The list stays where it was after each tap.
    const list = box.querySelector(".picker");
    if (list) list.scrollLeft = scrolled;
  }
  root.Live = { render };
})(window);
