/* Acciones puntuables e importación de un partido desde Excel/CSV, con corrección en pantalla. */
(function (root) {
  // [nombre de la acción, puntos]. El orden es el orden en que se guardan los recuentos.
  const ACTIONS = {
    saque: [
      ["Ace", 1],
      ["Dentro", 0],
      ["Fuera", -1],
    ],
    recepcion: [
      ["Doble positiva", 2],
      ["Positiva", 1],
      ["Negativa", -1],
      ["Fuera o ace", -2],
    ],
    bloqueo: [
      ["Punto directo", 2],
      ["Toque", 1],
      ["Blockout", -1],
    ],
    defensa: [
      ["Con continuación", 1],
      ["Sin continuación", 0],
      ["Error", -1],
    ],
    colocacion: [
      ["Punto o atacante solo", 1],
      ["Bien", 0],
      ["Error o no puede atacar", -1],
    ],
    ataque: [
      ["Punto", 1],
      ["Continuidad", 0],
      ["Error", -1],
      ["Bloqueado", -1],
    ],
  };
  const slug = (s) => root.Data.norm(s).replace(/[^a-z0-9]/g, "");
  const make = (tag, content) => {
    const n = document.createElement(tag);
    if (content !== undefined) n.textContent = content;
    return n;
  };
  const select = (options, value) => {
    const s = make("select");
    options.forEach(([v, t]) => s.append(new Option(t, v)));
    s.value = value;
    return s;
  };
  const columns = (stats) =>
    stats.flatMap((s) => ACTIONS[s.key].map(([label], i) => ({ id: `${s.key}|${i}`, title: `${s.label}: ${label}` })));

  function template(players, stats) {
    const head = ["Dorsal", "Jugador", ...columns(stats).map((c) => c.title)];
    const book = root.XLSX.utils.book_new();
    root.XLSX.utils.book_append_sheet(
      book,
      root.XLSX.utils.aoa_to_sheet([head, ...players.map((p) => [p.dorsal, p.nombre])]),
      "Partido",
    );
    root.XLSX.writeFile(book, "plantilla-partido.xlsx");
  }

  // Devuelve un borrador editable: columnas reconocidas o no, y filas con su jugador.
  function parse(rows, players, stats) {
    const headers = [...new Set(rows.flatMap(Object.keys))];
    const known = new Map(columns(stats).map((c) => [slug(c.title), c.id]));
    ["nombre", "jugador"].forEach((h) => known.set(h, "name"));
    ["dorsal", "numero"].forEach((h) => known.set(h, "dorsal"));
    const map = Object.fromEntries(headers.map((h) => [h, known.get(slug(h)) ?? "?"]));
    return {
      headers,
      map,
      unknown: headers.filter((h) => map[h] === "?"),
      sum: false,
      rows: rows.map((data, i) => ({ data: { ...data }, line: i + 2, player: null })),
    };
  }

  // Lista lo que no cuadra y, si todo cuadra, los recuentos listos para el partido.
  function check(draft, players) {
    const problems = [],
      result = {};
    const cols = (id) => draft.headers.filter((h) => draft.map[h] === id);
    const general = [];
    draft.unknown.filter((h) => draft.map[h] === "?").forEach((h) => general.push(`Columna no reconocida: "${h}".`));
    if (!cols("name").length && !cols("dorsal").length) general.push("Falta la columna del jugador o del dorsal.");
    const targets = draft.headers.map((h) => draft.map[h]).filter((t) => t !== "?" && t !== "");
    if (new Set(targets).size !== targets.length) general.push("Hay dos columnas asignadas al mismo dato.");
    if (!targets.some((t) => t.includes("|"))) general.push("No hay ninguna columna de acciones asignada.");

    const value = (row, id) => String(row.data[cols(id)[0]] ?? "").trim();
    draft.rows.forEach((row) => {
      if (row.player === "-") return; // descartada
      const counts = draft.headers
        .filter((h) => draft.map[h].includes("|"))
        .map((h) => [h, String(row.data[h] ?? "").trim()]);
      if (counts.every(([, v]) => v === "" || v === "0")) return;
      const name = value(row, "name"),
        dorsal = value(row, "dorsal");
      const byName = players.find((p) => slug(p.nombre) === slug(name));
      const byDorsal = dorsal && players.find((p) => String(p.dorsal) === dorsal);
      let player = row.player,
        why = "";
      if (!player) {
        if (byName && byDorsal && byName !== byDorsal) why = `el dorsal ${dorsal} no es de ${byName.nombre}`;
        else if (name && !byName) why = `jugador desconocido "${name}"`;
        else if (!byName && !byDorsal) why = "no se sabe de qué jugador es";
        else player = (byName || byDorsal).id;
      }
      const bad = counts.filter(([, v]) => v !== "" && !/^\d{1,3}$/.test(v)).map(([h]) => h);
      if (player && result[player] && !draft.sum) why = `${players.find((p) => p.id === player)?.nombre} está repetido`;
      if (why || bad.length) return problems.push({ row, why, bad, name, dorsal });
      const record = (result[player] ||= {});
      counts.forEach(([h, v]) => {
        const [key, i] = draft.map[h].split("|");
        (record[key] ||= ACTIONS[key].map(() => 0))[i] += Number(v);
      });
    });
    return { general, problems, result };
  }

  function review(box, draft, players, stats, done) {
    const { general, problems, result } = check(draft, players);
    const close = () => box.replaceChildren();
    if (!general.length && !problems.length) {
      close();
      return done(result);
    }
    const title = make("h3", "Revisa estas diferencias antes de cargar el Excel");
    const list = make("ul");
    general.forEach((t) => list.append(make("li", t)));

    const field = (text, control) => {
      const l = make("label", text);
      l.append(control);
      return l;
    };
    const options = [
      ["?", "Elige…"],
      ["", "Ignorar"],
      ["name", "Jugador"],
      ["dorsal", "Dorsal"],
      ...columns(stats).map((c) => [c.id, c.title]),
    ];
    const fixes = draft.unknown.map((h) => {
      const s = select(options, draft.map[h]);
      s.onchange = () => {
        draft.map[h] = s.value;
        review(box, draft, players, stats, done);
      };
      return field(`Columna "${h}"`, s);
    });
    const lines = problems.map(({ row, why, bad, name, dorsal }) => {
      const line = make("fieldset");
      line.append(make("legend", `Fila ${row.line}: ${name || dorsal || "sin nombre"}${why ? `, ${why}` : ""}`));
      if (why) {
        const s = select(
          [["", "Elige jugador…"], ["-", "Descartar fila"], ...players.map((p) => [p.id, p.nombre])],
          row.player || "",
        );
        s.onchange = () => {
          row.player = s.value || null;
        };
        line.append(field("Jugador", s));
      }
      bad.forEach((h) => {
        const input = make("input");
        input.value = row.data[h];
        input.oninput = () => {
          row.data[h] = input.value;
        };
        line.append(field(`${h} (número entero)`, input));
      });
      return line;
    });

    const sum = make("input");
    sum.type = "checkbox";
    sum.checked = draft.sum;
    sum.onchange = () => {
      draft.sum = sum.checked;
    };
    const apply = make("button", "Aplicar correcciones"),
      cancel = make("button", "Cancelar importación");
    apply.type = cancel.type = "button";
    apply.className = "solid";
    cancel.className = "plain";
    apply.onclick = () => review(box, draft, players, stats, done);
    cancel.onclick = close;
    const buttons = make("div");
    buttons.className = "row";
    buttons.append(apply, cancel);
    box.replaceChildren(
      title,
      list,
      ...fixes,
      ...lines,
      field("Sumar las filas repetidas de un mismo jugador ", sum),
      buttons,
    );
    box.scrollIntoView({ block: "nearest" });
  }

  root.Importer = { ACTIONS, template, parse, check, review };
})(window);
