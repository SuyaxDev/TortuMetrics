/* Interfaz: plantilla, ficha del jugador y botones de datos. */
(async function () {
  const $ = (id) => document.getElementById(id);
  const { scoreToGrade } = window.Grades;

  let defaults,
    stats,
    players,
    selected = 0;

  const make = (tag, cls, content) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (content !== undefined) n.textContent = content;
    return n;
  };
  const initials = (name) =>
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0].toUpperCase())
      .join("");
  const score = (p) => window.Views.currentGrades(p, window.Team.matches()).overall;

  // Iniciales de fondo; si la foto carga, las cubre.
  function avatar(player, cls) {
    const box = make("div", `avatar ${cls}`);
    box.append(make("span", "", initials(player.nombre)));
    if (player.foto) {
      const img = make("img");
      img.alt = `Foto de ${player.nombre}`;
      img.onerror = () => img.remove();
      img.src = player.foto;
      box.append(img);
    }
    return box;
  }

  function renderRoster() {
    const query = window.Data.norm($("search").value);
    const items = players.map((p, i) => [p, i]).filter(([p]) => window.Data.norm(p.nombre).includes(query));
    $("roster").replaceChildren(
      ...items.map(([p, i]) => {
        const button = make("button", "player");
        button.type = "button";
        if (i === selected) button.setAttribute("aria-current", "true");
        const info = make("span", "player-info");
        info.append(
          make("strong", "", p.nombre),
          make("small", "", [p.dorsal && `#${p.dorsal}`, p.posicion].filter(Boolean).join(" · ")),
        );
        button.append(avatar(p, "small"), info, make("b", "player-grade", scoreToGrade(score(p))));
        button.onclick = () => {
          select(i);
          if (matchMedia("(max-width: 760px)").matches)
            document.querySelector(".detail").scrollIntoView({ behavior: "smooth" });
        };
        const li = make("li");
        li.append(button);
        return li;
      }),
    );
    $("empty").hidden = items.length > 0;
    $("count").textContent = players.length === 1 ? "1 jugador" : `${players.length} jugadores`;
  }

  function renderDetail() {
    window.Views.player($("detail"), players[selected], stats, window.Team.matches(), {
      photo: savePhoto,
      base: (values) => updateSelected(values) && message("ok", "Notas base guardadas."),
      adjust: (item) => afterAdjust(window.Adjustments.add(item)),
      unadjust: (id) => afterAdjust(window.Adjustments.remove(id)),
    });
  }

  function setPlayers(next) {
    if (!window.Auth.isAdmin() || !window.Data.storage.save(next)) return false;
    players = next;
    select(Math.min(selected, players.length - 1));
    window.Team.refresh();
    return true;
  }
  function updateSelected(values) {
    if (setPlayers(players.map((p, i) => (i === selected ? { ...p, ...values } : p)))) return true;
    message("error", "El navegador no permite guardar.");
    return false;
  }
  function afterAdjust(saved) {
    if (!saved) return message("error", "No se ha podido guardar el ajuste.");
    select(selected);
    window.Team.refresh();
  }

  // Reduce la foto antes de guardarla en el navegador.
  async function savePhoto(file) {
    if (!window.Auth.isAdmin()) return;
    try {
      const image = await createImageBitmap(file),
        canvas = make("canvas");
      const scale = Math.min(1, 400 / Math.max(image.width, image.height));
      canvas.width = Math.round(image.width * scale);
      canvas.height = Math.round(image.height * scale);
      canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
      updateSelected({ foto: canvas.toDataURL("image/jpeg", 0.8) });
    } catch (err) {
      message("error", "No se pudo guardar la foto.", [err.message]);
    }
  }

  // Cambia la selección sin reconstruir la lista, para conservar foco y scroll.
  function select(i) {
    selected = i;
    const top = $("roster").scrollTop;
    const focused = $("roster").contains(document.activeElement);
    renderRoster();
    renderDetail();
    $("roster").scrollTop = top;
    if (focused) $("roster").querySelector("[aria-current]")?.focus({ preventScroll: true });
  }

  function message(kind, title, lines = []) {
    const box = $("message");
    box.className = `message ${kind}`;
    const close = make("button", "close", "×");
    close.setAttribute("aria-label", "Cerrar aviso");
    close.onclick = () => {
      box.hidden = true;
    };
    const list = make("ul");
    lines.slice(0, 12).forEach((l) => list.append(make("li", "", l)));
    if (lines.length > 12) list.append(make("li", "", `…y ${lines.length - 12} más.`));
    box.replaceChildren(close, make("strong", "", title), list);
    box.hidden = false;
  }

  $("search").addEventListener("input", renderRoster);
  // Staff tools are only in the page while the staff is signed in.
  document.addEventListener("authchange", () => players && renderDetail());

  $("file").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    try {
      const rows = await window.Data.readFile(file);
      const result = window.Data.validate(rows, stats);
      if (result.errors.length)
        return message("error", "No se ha importado nada. Corrige estos errores:", result.errors);
      players = window.Data.assignIds(result.players, players);
      $("search").value = "";
      const saved = window.Data.storage.save(players);
      if (!saved) result.warnings.push("El navegador no permite guardar: los datos se perderán al recargar.");
      select(0);
      window.Team.refresh();
      const missing = window.Team.missing();
      if (missing.length) result.warnings.push(`Tienen partidos y no están en la plantilla: ${missing.join(", ")}.`);
      message(
        result.warnings.length ? "warn" : "ok",
        `Jugadores importados: ${players.length}, desde ${file.name}.`,
        result.warnings,
      );
    } catch (err) {
      message("error", "No se pudo leer el archivo.", [err.message]);
    }
  });

  $("export").onclick = () => {
    const link = make("a");
    link.href = URL.createObjectURL(new Blob([window.Data.toCSV(players, stats)], { type: "text/csv;charset=utf-8" }));
    link.download = "plantilla-jugadores.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };

  $("reset").onclick = () => {
    if (!confirm("¿Borrar los datos importados y volver a los de ejemplo?")) return;
    window.Data.storage.clear();
    players = defaults;
    $("search").value = "";
    select(0);
    window.Team.refresh();
    message("ok", "Datos por defecto restaurados.");
  };

  try {
    const data = await window.Data.loadDefaults();
    stats = data.stats;
    const result = window.Data.validate(data.players, stats, 1);
    if (result.errors.length) return message("error", "Error en los datos base (data/players.json):", result.errors);
    defaults = window.Data.assignIds(result.players);
    players = window.Data.storage.load(stats) || defaults;
    window.Team.init(
      () => players,
      stats,
      message,
      () => select(selected),
      setPlayers,
    );
    select(0);
  } catch (err) {
    message("error", "No se pudieron cargar los datos base.", [err.message]);
  }
})();
