/* Interfaz: plantilla, ficha del jugador y botones de datos. */
(async function () {
  const $ = (id) => document.getElementById(id);
  const { scoreToGrade } = window.Grades;

  let stats,
    everyone = [], // also the ones who left the squad
    players = [],
    notes = [], // private notes; empty for the players
    selected = null; // player id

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
    if (player.fotoUrl) {
      const img = make("img");
      img.alt = `Foto de ${player.nombre}`;
      img.onerror = () => img.remove();
      img.src = player.fotoUrl;
      box.append(img);
    }
    return box;
  }

  function renderRoster() {
    const query = window.Data.norm($("search").value);
    const items = players.filter((p) => window.Data.norm(p.nombre).includes(query));
    $("roster").replaceChildren(
      ...items.map((p) => {
        const button = make("button", "player");
        button.type = "button";
        if (p.id === selected) button.setAttribute("aria-current", "true");
        const info = make("span", "player-info");
        info.append(
          make("strong", "", p.nombre),
          make("small", "", [p.dorsal && `#${p.dorsal}`, p.posicion].filter(Boolean).join(" · ")),
        );
        button.append(avatar(p, "small"), info, make("b", "player-grade", scoreToGrade(score(p))));
        button.onclick = () => {
          select(p.id);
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
    const player = players.find((p) => p.id === selected);
    if (!player)
      return $("detail").replaceChildren(
        make(
          "p",
          "hint",
          window.Auth.isAdmin()
            ? "Todavía no hay jugadores. Importa la plantilla desde un CSV o Excel."
            : "Todavía no hay jugadores.",
        ),
      );
    window.Views.player($("detail"), player, stats, window.Team.matches(), {
      photo: (file) => savePhoto(player, file),
      base: (values) => save(() => window.Cloud.savePlayer(player.id, values), "Notas base guardadas."),
      adjust: (item) => save(() => window.Cloud.addAdjustment(item), "Ajuste guardado."),
      notes: notes.filter((n) => n.player === player.id),
      addNote: (text) => save(() => window.Cloud.addNote(player.id, text), "Apunte guardado."),
      editNote: (id, text) => save(() => window.Cloud.editNote(id, text), "Apunte cambiado."),
      removeNote: (id) => confirm("¿Borrar este apunte?") && save(() => window.Cloud.removeNote(id), "Apunte borrado."),
      unadjust: (id) => save(() => window.Cloud.removeAdjustment(id), "Ajuste quitado."),
    });
  }

  // Saves in the database and shows what is really there. Returns false if it could not be saved.
  // Meanwhile the page is blocked, because showing the new data rebuilds the forms.
  async function save(task, done) {
    document.body.inert = true;
    try {
      return await saveAndReload(task, done);
    } finally {
      document.body.inert = false;
    }
  }
  async function saveAndReload(task, done) {
    try {
      await task();
    } catch (err) {
      message("error", "No se ha guardado.", [err.message]);
      return false;
    }
    try {
      await reload();
    } catch (err) {
      message("warn", "Se ha guardado, pero no se han podido cargar los datos. Recarga la página.", [err.message]);
      return true;
    }
    if (done) message("ok", done);
    return true;
  }

  let loading = 0;
  // background: started by someone else's change, so it must not erase what is being typed.
  async function reload(background = false) {
    const mine = ++loading;
    const data = await window.Cloud.load();
    data.matches = await window.LiveLog.follow(data.matches);
    if (mine !== loading) return; // a newer load is on its way
    const list = JSON.stringify(data.players.map((p) => [p.id, p.nombre]));
    const squadChanged = list !== JSON.stringify(players.map((p) => [p.id, p.nombre]));
    everyone = data.everyone;
    players = data.players;
    notes = data.notes;
    window.Adjustments.set(data.adjustments);
    if (!players.some((p) => p.id === selected)) selected = players[0]?.id ?? null;
    const typing = background && $("detail").contains(document.activeElement);
    window.Team.set(data.matches, squadChanged, data.authors);
    if (typing) renderRoster();
    else select(selected);
  }

  // Reduce la foto antes de subirla.
  async function savePhoto(player, file) {
    await save(async () => {
      const image = await createImageBitmap(file),
        canvas = make("canvas");
      const scale = Math.min(1, 400 / Math.max(image.width, image.height));
      canvas.width = Math.round(image.width * scale);
      canvas.height = Math.round(image.height * scale);
      canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
      await window.Cloud.savePhoto(player, await new Promise((done) => canvas.toBlob(done, "image/jpeg", 0.8)));
    }, "Foto guardada.");
  }

  // Cambia la selección sin reconstruir la lista, para conservar foco y scroll.
  function select(id) {
    selected = id;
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
  $("file").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    try {
      const rows = await window.Data.readFile(file);
      const result = window.Data.validate(rows, stats);
      if (result.errors.length)
        return message("error", "No se ha importado nada. Corrige estos errores:", result.errors);
      // The squad is shared: a blank cell keeps what is already saved.
      const next = window.Data.assignIds(result.players, everyone).map((p) => {
        const old = everyone.find((x) => x.id === p.id);
        return { ...old, ...Object.fromEntries(Object.entries(p).filter(([, v]) => v !== "" && v !== undefined)) };
      });
      const leaving = players.filter((p) => !next.some((n) => n.id === p.id)).map((p) => p.nombre);
      if (
        leaving.length &&
        !confirm(`Dejarán la plantilla, sin perder su historial: ${leaving.join(", ")}. ¿Continuar?`)
      )
        return;
      if (!(await save(() => window.Cloud.saveSquad(next)))) return;
      $("search").value = "";
      select(next[0].id);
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

  try {
    ({ stats } = await window.Data.loadDefaults());
  } catch (err) {
    return message("error", "No se ha podido cargar la configuración.", [err.message]);
  }
  await window.Auth.start(
    async (account) => {
      window.Team.init({ players: () => players, everyone: () => everyone, stats, message, save, reload });
      await reload();
      window.Team.show();
      window.LiveLog.start(account.id, {
        changed: window.Team.liveChanged,
        reload: () => reload(true),
        notify: message,
      });
      window.Team.liveReady();
      $("open-accounts").onclick = () => window.Accounts.open(account.id);
    },
    () => message("ok", "Contraseña cambiada."),
  );
})();
