/* Tarjeta del MVP (1080×1920) para stories. La foto elegida no sale del dispositivo. */
(function (root) {
  const TEAM = "CV Tortugas",
    FONT = '"Barlow Condensed", "Arial Narrow", sans-serif';
  const h = (tag, cls, ...kids) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    n.append(...kids.flat());
    return n;
  };
  const btn = (text, cls, fn) => Object.assign(h("button", cls, text), { type: "button", onclick: fn });
  const load = (src) =>
    new Promise((done) => {
      const img = new Image();
      if (/^https?:/i.test(src)) img.crossOrigin = "anonymous";
      img.onload = () => done(img);
      img.onerror = () => done(null);
      img.src = src;
    });
  const decimal = (n) => n.toFixed(1).replace(".", ",");
  const scored = (j) => ["saque", "ataque", "bloqueo"].reduce((a, k) => a + (j[k]?.[0] || 0), 0);
  // Each one gets the actions of the player and the rating that decides the MVP.
  const DATA = [
    ["Valoración", (_j, note) => decimal(note)],
    ["Puntos", scored],
    ["Defensas", (j) => (j.defensa?.[0] || 0) + (j.defensa?.[1] || 0)],
    ["Saques directos", (j) => j.saque?.[0] || 0],
    ["Bloqueos", (j) => j.bloqueo?.[0] || 0],
    ["Colocaciones", (j) => j.colocacion?.[0] || 0],
  ];

  // Instagram covers the top and the bottom of a story: nothing important goes outside this area.
  const TOP = 250,
    BOTTOM = 1670;

  function draw(canvas, { card, entry, image, big, badge }) {
    const c = canvas.getContext("2d"),
      { player, actions, note } = entry;
    const text = (t, x, y, size, color = "#fff", max = 960, align = "left") => {
      c.font = `italic 800 ${size}px ${FONT}`;
      c.fillStyle = color;
      c.textAlign = align;
      c.fillText(String(t).toUpperCase(), x, y, max);
    };
    const box = (color, points) => {
      c.fillStyle = color;
      c.beginPath();
      points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
      c.fill();
    };
    // A rectangle with slanted sides.
    const band = (color, x1, x2, y, height, left = 0, right = 0) =>
      box(color, [
        [x1, y],
        [x2, y],
        [x2 - right, y + height],
        [x1 - left, y + height],
      ]);
    const bg = c.createLinearGradient(0, 0, 0, 1920);
    bg.addColorStop(0, "#14523f");
    bg.addColorStop(1, "#070b18");
    band(bg, 0, 1080, 0, 1920);
    if (image) {
      const s = Math.max(1080 / image.width, 1060 / image.height);
      c.drawImage(
        image,
        (1080 - image.width * s) / 2,
        (1060 - image.height * s) * 0.2,
        image.width * s,
        image.height * s,
      );
      // Keeps the white text at the top readable on a bright photo.
      const shade = c.createLinearGradient(0, 0, 0, 560);
      shade.addColorStop(0, "rgba(7,11,24,0.75)");
      shade.addColorStop(0.7, "rgba(7,11,24,0.55)");
      shade.addColorStop(1, "rgba(7,11,24,0)");
      band(shade, 0, 1080, 0, 560);
    } else {
      // Shirt with the name and the number
      const shirt = [
        [350, 0],
        [730, 0],
        [980, 160],
        [890, 350],
        [790, 290],
        [790, 860],
        [290, 860],
        [290, 290],
        [190, 350],
        [100, 160],
      ];
      box(
        "#12a37a",
        shirt.map(([x, y]) => [540 + (x - 540) * 0.68, TOP + 190 + y * 0.68]),
      );
      text(player.nombre.split(" ").slice(1).join(" ") || player.nombre, 540, 605, 44, "#fff", 310, "center");
      text(player.dorsal || "", 540, 830, 220, "#fff", 310, "center");
    }
    const fade = c.createLinearGradient(0, 700, 0, 1040);
    fade.addColorStop(0, "rgba(7,11,24,0)");
    fade.addColorStop(1, "#070b18");
    band(fade, 0, 1080, 700, 1220);
    if (badge) {
      band("#f59e42", 60, 600, TOP, 84, 0, 25);
      text(card.title, 85, TOP + 63, 58, "#070b18", 470);
    }
    text(card.when, 65, TOP + 138, 40);
    text(TEAM, 1020, TOP + 60, 48, "#fff", 380, "right");
    const [first, ...rest] = player.nombre.split(" ");
    text([first, player.posicion].filter(Boolean).join("  ·  "), 65, 1010, 56, "#f59e42");
    text(rest.join(" ") || first, 60, 1132, 124);
    band("#f59e42", 65, 760, 1160, 12, 0, 10);
    text(DATA[big][1](actions, note), 55, 1390, 230, "#f59e42", 420);
    text(DATA[big][0], 65, 1480, 46, "#fff", 420);
    DATA.filter((_, i) => i !== big).forEach(([label, get], row) => {
      const y = 1196 + row * 62;
      band("#161d31", 520, 1020, y, 52, 12, 12);
      text(label, 540, y + 39, 36, "#c6cde0", 350);
      text(get(actions, note), 995, y + 41, 44, "#fff", 100, "right");
    });
    band("#12a37a", 60, 430, 1530, 96, 0, 20);
    band("#fff", 440, 650, 1530, 96, 20, 20);
    band("#3a4361", 660, 1020, 1530, 96, 20, 0);
    text(TEAM, 235, 1595, 48, "#fff", 320, "center");
    text(card.result, 535, 1606, 78, "#070b18", 180, "center");
    text(card.rival, 840, 1595, 48, "#fff", 320, "center");
    text(card.detail || "", 65, BOTTOM - 4, 34, "#8791ab");
  }

  const day = (iso) => iso.split("-").reverse().join("/");
  function open(match, players) {
    const entries = players
      .filter((p) => match.jugadores[p.id])
      .map((p) => ({ player: p, note: root.Ratings.match(p.id, match), actions: match.jugadores[p.id] }))
      .sort((a, b) => b.note - a.note || scored(b.actions) - scored(a.actions));
    show({
      title: "MVP del partido",
      when: day(match.fecha),
      result: `${match.favor}-${match.contra}`,
      rival: match.rival,
      detail: match.parciales,
      file: `mvp-${match.fecha}.png`,
      entries,
    });
  }

  // week: its matches. ranked: the players from best to worst, with their rating of the week.
  function openWeek(week, ranked) {
    const days = week.map((m) => m.fecha).sort(),
      last = days.at(-1);
    const wins = week.filter((m) => m.favor > m.contra).length;
    const one = week.length === 1;
    show({
      title: "MVP de la semana",
      when: one || days[0] === last ? day(last) : `${day(days[0]).slice(0, 5)} - ${day(last)}`,
      result: one ? `${week[0].favor}-${week[0].contra}` : `${wins}V ${week.length - wins}D`,
      rival: one ? week[0].rival : `${week.length} partidos`,
      detail: one ? week[0].parciales : week.map((m) => m.rival).join(" · "),
      file: `mvp-semana-${last}.png`,
      entries: ranked.map(({ p, note }) => ({ player: p, note, actions: added(week, p.id) })),
    });
  }
  // The actions of a player in several matches.
  function added(matches, id) {
    const sum = {};
    matches.forEach((m) =>
      Object.entries(m.jugadores[id] ?? {}).forEach(([skill, counts]) =>
        counts.forEach((n, i) => ((sum[skill] ||= [])[i] = (sum[skill][i] || 0) + n)),
      ),
    );
    return sum;
  }

  function show(card) {
    const { entries } = card;
    if (!entries.length) return alert("Todavía no hay acciones anotadas.");

    const state = { card, entry: entries[0], image: null, big: 0, badge: true };
    const canvas = Object.assign(h("canvas"), { width: 1080, height: 1920 });
    canvas.setAttribute("role", "img");
    const paint = () => {
      canvas.setAttribute("aria-label", `Tarjeta de ${state.entry.player.nombre}`);
      draw(canvas, state);
    };
    const chips = h("div", "row");
    const paintChips = () =>
      chips.replaceChildren(
        ...DATA.map(([label, get], i) => {
          const b = btn(
            `${get(state.entry.actions, state.entry.note)} ${label}`,
            i === state.big ? "solid" : "plain",
            () => {
              state.big = i;
              paintChips();
              paint();
            },
          );
          b.setAttribute("aria-pressed", i === state.big);
          return b;
        }),
      );
    let request = 0;
    const setImage = async (src) => {
      const mine = ++request;
      const image = src ? await load(src) : null;
      if (mine !== request) return;
      state.image = image;
      paint();
    };
    const choose = (entry) => {
      state.entry = entry;
      state.image = null;
      paintChips();
      paint();
      setImage(entry.player.fotoUrl || "");
    };
    const select = h(
      "select",
      "",
      entries.map(({ player: p }, i) => new Option(`${p.dorsal || "–"} · ${p.nombre}${i ? "" : " (MVP)"}`, i)),
    );
    select.onchange = () => {
      state.badge = check.checked = select.value === "0";
      choose(entries[select.value]);
    };
    const check = Object.assign(h("input"), { type: "checkbox", checked: true });
    check.onchange = () => {
      state.badge = check.checked;
      paint();
    };
    const file = Object.assign(h("input"), { type: "file", accept: "image/*" });
    file.onchange = () => {
      if (!file.files[0]) return;
      const reader = new FileReader();
      reader.onload = () => setImage(reader.result);
      reader.readAsDataURL(file.files[0]);
    };

    const error = h("p", "hint");
    error.setAttribute("role", "alert");
    const name = card.file;
    const toFile = () =>
      new Promise((done, fail) => {
        try {
          canvas.toBlob((b) => (b ? done(new File([b], name, { type: "image/png" })) : fail()), "image/png");
        } catch (e) {
          fail(e);
        }
      });
    const download = async () => {
      try {
        const link = Object.assign(h("a"), { href: URL.createObjectURL(await toFile()), download: name });
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      } catch {
        error.textContent = "No se pudo crear la imagen. Prueba con otra foto.";
      }
    };
    const share = async () => {
      try {
        const image = await toFile();
        if (navigator.canShare?.({ files: [image] })) await navigator.share({ files: [image] });
        else {
          await download();
          error.textContent = "Este navegador no permite compartir: se ha descargado la imagen.";
        }
      } catch (e) {
        if (e?.name !== "AbortError") error.textContent = "No se pudo compartir. Usa Descargar.";
      }
    };

    const dialog = h(
      "dialog",
      "mvp-dialog",
      h(
        "div",
        "bar",
        h("div", "", h("h2", "", "Tarjeta del MVP"), h("p", "hint", "Pulsa Compartir y elige Instagram → Historia.")),
        btn("×", "plain", () => dialog.close()),
      ),
      h(
        "div",
        "mvp-body",
        canvas,
        h(
          "div",
          "column",
          h("label", "", "Jugador", select),
          h("label", "check", check, ` Poner «${card.title}»`),
          h("label", "solid photo-btn", "📷 Poner foto", file),
          h(
            "p",
            "hint",
            "Para que se vea nítida, pon una foto del móvil: la de la ficha es pequeña. No se sube a ningún sitio.",
          ),
          h("p", "", "Dato en grande"),
          chips,
          error,
        ),
      ),
      h("div", "row end", btn("Descargar", "plain", download), btn("Compartir", "solid", share)),
    );
    dialog.onclose = () => dialog.remove();
    document.body.append(dialog);
    dialog.showModal();
    choose(state.entry);
    document.fonts?.load(`italic 800 60px "Barlow Condensed"`).then(paint, () => {});
  }
  root.MvpCard = { open, openWeek };
})(window);
