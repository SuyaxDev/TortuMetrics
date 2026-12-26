/* Radar hexagonal en SVG (vectorial: nítido en cualquier densidad de pantalla). */
(function (root) {
  const NS = "http://www.w3.org/2000/svg";
  const W = 600,
    H = 520,
    CX = 300,
    CY = 260,
    R = 180;

  const el = (tag, attrs = {}, content) => {
    const node = document.createElementNS(NS, tag);
    Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, v));
    if (content !== undefined) node.textContent = content;
    return node;
  };
  const angle = (i) => ((-90 + i * 60) * Math.PI) / 180;
  const point = (i, r) => [CX + r * Math.cos(angle(i)), CY + r * Math.sin(angle(i))];
  const hex = (r) => Array.from({ length: 6 }, (_, i) => point(i, r).join(",")).join(" ");

  function render(container, stats, player) {
    const { scoreToGrade, scoreToRadius, RINGS } = root.Grades;
    container.replaceChildren();
    const summary = stats
      .map((s) => `${s.label} ${player[s.key] ?? "sin datos"} (${scoreToGrade(player[s.key])})`)
      .join(", ");
    const svg = el("svg", {
      viewBox: `0 0 ${W} ${H}`,
      role: "group",
      "aria-label": `Radar de ${player.nombre}: ${summary}`,
    });
    const tip = document.createElement("div");
    tip.className = "tooltip";
    tip.hidden = true;

    svg.append(el("polygon", { points: hex(R), class: "r-bg" }));
    RINGS.forEach((ring) => svg.append(el("polygon", { points: hex(scoreToRadius(ring.score, R)), class: "r-ring" })));

    // Ejes radiales con una marca cada 10 puntos.
    for (let i = 0; i < 6; i++) {
      const [x, y] = point(i, R);
      svg.append(el("line", { x1: CX, y1: CY, x2: x, y2: y, class: "r-axis" }));
      const a = angle(i),
        nx = -Math.sin(a),
        ny = Math.cos(a);
      for (let v = 10; v < 100; v += 10) {
        const [tx, ty] = point(i, scoreToRadius(v, R));
        const h = v === 50 ? 6 : 3.5;
        svg.append(el("line", { x1: tx - nx * h, y1: ty - ny * h, x2: tx + nx * h, y2: ty + ny * h, class: "r-tick" }));
      }
    }
    svg.append(el("polygon", { points: hex(R), class: "r-outline" }));

    const vertices = stats.map((s, i) => point(i, scoreToRadius(player[s.key], R)));
    svg.append(el("polygon", { points: vertices.map((p) => p.join(",")).join(" "), class: "r-area" }));

    // Letras de los anillos, sobre la bisectriz entre los dos primeros ejes.
    RINGS.forEach((ring) => {
      const r = scoreToRadius(ring.score, R) * Math.cos(Math.PI / 6);
      const x = CX + r * Math.cos(-Math.PI / 3),
        y = CY + r * Math.sin(-Math.PI / 3);
      svg.append(el("text", { x, y: y + 4, class: "r-ring-label" }, ring.letter));
    });

    stats.forEach((s, i) => {
      const value = player[s.key],
        grade = scoreToGrade(value);
      const [vx, vy] = vertices[i];
      let [lx, ly] = point(i, R + 46);
      if (i % 3) lx = CX + Math.sign(lx - CX) * 226; // etiquetas laterales, fuera del hexágono
      const top = ly - 8;

      const label = el("g", { class: "r-label" });
      label.append(el("text", { x: lx, y: top, "text-anchor": "middle", class: "r-name" }, s.label));
      const line = el("text", { x: lx, y: top + 27, "text-anchor": "middle" });
      line.append(
        el("tspan", { class: "r-grade" }, grade),
        el("tspan", { class: "r-value", dx: 6 }, value ?? "sin datos"),
      );
      label.append(line);

      const dot = el("circle", { cx: vx, cy: vy, r: 5.5, class: "r-dot" });
      const hit = el("circle", {
        cx: vx,
        cy: vy,
        r: 16,
        class: "r-hit",
        tabindex: 0,
        role: "img",
        "aria-label": value === null ? `${s.label}: sin datos` : `${s.label}: ${value} de 100, nota ${grade}`,
      });

      const show = () => {
        tip.textContent = value === null ? `${s.label}: sin datos` : `${s.label} · ${grade} · ${value}/100`;
        tip.hidden = false;
        const box = svg.getBoundingClientRect(),
          host = container.getBoundingClientRect();
        // El SVG puede quedar centrado dentro de su caja: se calcula la escala real.
        const scale = Math.min(box.width / W, box.height / H);
        const ox = box.left - host.left + (box.width - W * scale) / 2;
        const oy = box.top - host.top + (box.height - H * scale) / 2;
        const half = tip.offsetWidth / 2;
        tip.style.left = `${Math.min(host.width - half, Math.max(half, ox + vx * scale))}px`;
        tip.style.top = `${oy + vy * scale}px`;
        dot.classList.add("on");
      };
      const hide = () => {
        tip.hidden = true;
        dot.classList.remove("on");
      };
      [hit, label].forEach((target) => {
        target.addEventListener("pointerenter", show);
        target.addEventListener("pointerleave", hide);
        target.addEventListener("click", show);
      });
      hit.addEventListener("focus", show);
      hit.addEventListener("blur", hide);
      svg.append(label, dot, hit);
    });
    container.append(svg, tip);
  }
  root.Radar = { render };
})(window);
