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
  const DATA = [
    ["Puntos", (j) => ["saque", "ataque", "bloqueo"].reduce((a, k) => a + (j[k]?.[0] || 0), 0)],
    ["Defensas", (j) => (j.defensa?.[0] || 0) + (j.defensa?.[1] || 0)],
    ["Saques directos", (j) => j.saque?.[0] || 0],
    ["Bloqueos", (j) => j.bloqueo?.[0] || 0],
    ["Colocaciones", (j) => j.colocacion?.[0] || 0],
  ];

  function draw(canvas, { match, player, image, big, badge }) {
    const c = canvas.getContext("2d"),
      j = match.jugadores[player.nombre];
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
    const bg = c.createLinearGradient(0, 0, 0, 1920);
    bg.addColorStop(0, "#14523f");
    bg.addColorStop(1, "#070b18");
    box(bg, [
      [0, 0],
      [1080, 0],
      [1080, 1920],
      [0, 1920],
    ]);
    if (image) {
      const s = Math.max(1080 / image.width, 1200 / image.height);
      c.drawImage(
        image,
        (1080 - image.width * s) / 2,
        (1200 - image.height * s) * 0.2,
        image.width * s,
        image.height * s,
      );
    } else {
      // camiseta con nombre y dorsal
      box("#12a37a", [
        [350, 260],
        [730, 260],
        [980, 420],
        [890, 610],
        [790, 550],
        [790, 1120],
        [290, 1120],
        [290, 550],
        [190, 610],
        [100, 420],
      ]);
      text(player.nombre.split(" ").slice(1).join(" ") || player.nombre, 540, 500, 62, "#fff", 450, "center");
      text(player.dorsal || "", 540, 870, 340, "#fff", 450, "center");
    }
    const fade = c.createLinearGradient(0, 850, 0, 1200);
    fade.addColorStop(0, "rgba(7,11,24,0)");
    fade.addColorStop(1, "#070b18");
    box(fade, [
      [0, 850],
      [1080, 850],
      [1080, 1920],
      [0, 1920],
    ]);
    if (badge) {
      box("#f59e42", [
        [60, 70],
        [560, 70],
        [535, 150],
        [60, 150],
      ]);
      text("MVP del partido", 85, 130, 58, "#070b18", 440);
    }
    text(match.fecha.split("-").reverse().join("/"), 65, 205, 40);
    text(TEAM, 1020, 130, 48, "#fff", 400, "right");
    const [first, ...rest] = player.nombre.split(" ");
    text(`${first}  ·  ${player.posicion || ""}`, 65, 1210, 56, "#f59e42");
    text(rest.join(" ") || first, 60, 1340, 132);
    box("#f59e42", [
      [65, 1370],
      [760, 1370],
      [750, 1382],
      [65, 1382],
    ]);
    text(DATA[big][1](j), 55, 1630, 270, "#f59e42", 420);
    text(DATA[big][0], 65, 1695, 46, "#fff", 420);
    DATA.map((d, i) => [d[0], d[1](j), i])
      .filter((d) => d[2] !== big)
      .slice(0, 4)
      .forEach(([label, value], row) => {
        const y = 1420 + row * 76;
        box("#161d31", [
          [520, y],
          [1020, y],
          [1008, y + 62],
          [508, y + 62],
        ]);
        text(label, 540, y + 46, 40, "#c6cde0", 360);
        text(value, 995, y + 48, 50, "#fff", 90, "right");
      });
    box("#12a37a", [
      [60, 1740],
      [430, 1740],
      [410, 1840],
      [60, 1840],
    ]);
    box("#fff", [
      [440, 1740],
      [650, 1740],
      [630, 1840],
      [420, 1840],
    ]);
    box("#3a4361", [
      [660, 1740],
      [1020, 1740],
      [1020, 1840],
      [640, 1840],
    ]);
    text(TEAM, 235, 1808, 50, "#fff", 320, "center");
    text(`${match.favor}-${match.contra}`, 535, 1820, 84, "#070b18", 190, "center");
    text(match.rival, 840, 1808, 50, "#fff", 320, "center");
    text(match.parciales || "", 65, 1890, 34, "#8791ab");
  }

  function open(match, players) {
    const rated = players
      .filter((p) => match.jugadores[p.nombre])
      .map((p) => ({
        p,
        note: root.Ratings.overall(p.posicion, root.Ratings.player(p.nombre, [match]).scores),
        pts: DATA[0][1](match.jugadores[p.nombre]),
      }))
      .sort((a, b) => b.note - a.note || b.pts - a.pts);
    if (!rated.length) return alert("Todavía no hay acciones anotadas.");

    const state = { match, player: rated[0].p, image: null, big: 0, badge: true };
    const canvas = Object.assign(h("canvas"), { width: 1080, height: 1920 });
    canvas.setAttribute("role", "img");
    const paint = () => {
      canvas.setAttribute("aria-label", `Tarjeta de ${state.player.nombre}`);
      draw(canvas, state);
    };
    const chips = h("div", "row");
    const paintChips = () =>
      chips.replaceChildren(
        ...DATA.map(([label, get], i) => {
          const b = btn(
            `${get(match.jugadores[state.player.nombre])} ${label}`,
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
    const choose = (player) => {
      state.player = player;
      state.image = null;
      paintChips();
      paint();
      // En file:// una foto local impediría exportar la imagen.
      const src = player.foto || "";
      setImage(src.startsWith("data:") || location.protocol !== "file:" ? src : "");
    };
    const select = h(
      "select",
      "",
      rated.map(({ p }, i) => new Option(`${p.dorsal || "–"} · ${p.nombre}${i ? "" : " (MVP)"}`, i)),
    );
    select.onchange = () => {
      state.badge = check.checked = select.value === "0";
      choose(rated[select.value].p);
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
    const name = `mvp-${match.fecha}.png`;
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
        h("div", "", h("h2", "", "Tarjeta del MVP"), h("p", "hint", "Lista para subir a stories de Instagram.")),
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
          h("label", "check", check, " Poner «MVP del partido»"),
          h("label", "solid photo-btn", "📷 Poner foto", file),
          h("p", "hint", "Queda mejor con una sola persona y buena luz. La foto no se sube a ningún sitio."),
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
    choose(state.player);
    document.fonts?.load(`italic 800 60px "Barlow Condensed"`).then(paint, () => {});
  }
  root.MvpCard = { open };
})(window);
