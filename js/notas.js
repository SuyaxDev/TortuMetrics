/* Notas de 1 a 100 a partir de los partidos, ponderadas según la posición. */
(function (root) {
  // Peso (%) de cada fundamento en la nota global. Cámbialos aquí.
  const WEIGHTS = {
    colocador: { saque: 15, recepcion: 2, bloqueo: 15, defensa: 15, colocacion: 50, ataque: 3 },
    receptor: { saque: 15, recepcion: 30, bloqueo: 10, defensa: 15, colocacion: 5, ataque: 25 },
    opuesto: { saque: 15, recepcion: 5, bloqueo: 20, defensa: 10, colocacion: 5, ataque: 45 },
    central: { saque: 15, recepcion: 5, bloqueo: 40, defensa: 5, colocacion: 5, ataque: 30 },
    libero: { saque: 0, recepcion: 50, bloqueo: 0, defensa: 40, colocacion: 10, ataque: 0 },
  };
  const weights = (position) => {
    const p = root.Data.norm(position);
    const key = Object.keys(WEIGHTS).find((k) => p.startsWith(k)) || (p.startsWith("punta") ? "receptor" : null);
    return WEIGHTS[key] || null;
  };

  // La peor acción posible vale 1 y la mejor 100; sin acciones, null.
  function player(name, matches) {
    const scores = {},
      actions = {};
    let played = 0;
    matches.forEach((m) => {
      if (m.jugadores[name]) played++;
    });
    Object.entries(root.Importer.ACTIONS).forEach(([key, list]) => {
      const values = list.map((a) => a[1]),
        min = Math.min(...values),
        max = Math.max(...values);
      let n = 0,
        sum = 0;
      matches.forEach((m) =>
        (m.jugadores[name]?.[key] || []).forEach((count, i) => {
          n += count;
          sum += count * values[i];
        }),
      );
      actions[key] = n;
      scores[key] = n ? Math.round(1 + (99 * (sum / n - min)) / (max - min)) : null;
    });
    return { scores, actions, played };
  }

  // Los fundamentos sin datos no cuentan; los pesos restantes se reparten.
  function overall(position, scores) {
    const w = weights(position);
    let total = 0,
      sum = 0;
    Object.entries(scores).forEach(([key, v]) => {
      const weight = w ? w[key] : 1;
      if (v !== null) {
        total += weight;
        sum += weight * v;
      }
    });
    return total ? Math.round(sum / total) : null;
  }
  root.Ratings = { player, overall, weights };
})(window);
