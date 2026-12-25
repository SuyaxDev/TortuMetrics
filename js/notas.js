/* Player grades (0-100) and match ratings (0-10). Pure calculations: no storage, no interface. */
(function (root) {
  // Weight (%) of each skill in the overall grade, by position.
  const WEIGHTS = {
    colocador: { saque: 15, recepcion: 2, bloqueo: 15, defensa: 15, colocacion: 50, ataque: 3 },
    receptor: { saque: 15, recepcion: 30, bloqueo: 10, defensa: 15, colocacion: 5, ataque: 25 },
    opuesto: { saque: 15, recepcion: 5, bloqueo: 20, defensa: 10, colocacion: 5, ataque: 45 },
    central: { saque: 15, recepcion: 5, bloqueo: 40, defensa: 5, colocacion: 5, ataque: 30 },
    libero: { saque: 0, recepcion: 50, bloqueo: 0, defensa: 40, colocacion: 10, ataque: 0 },
  };
  // Effect of each action in tenths, in the same order as ACTIONS. Integers avoid rounding errors.
  const EFFECTS = {
    saque: [3, 0, -3],
    recepcion: [1, 1, -1, -3],
    bloqueo: [3, 1, -3],
    defensa: [1, 0, -3],
    colocacion: [1, 0, -3],
    ataque: [3, 0, -3, -3],
  };
  const MATCH_START = 5.25;
  const DEFAULT_BASE = 50; // used until the staff sets a base grade
  const clamp = (n, max) => Math.min(max, Math.max(0, n));

  function weights(position) {
    const p = root.Data.norm(position);
    const key = Object.keys(WEIGHTS).find((k) => p.startsWith(k)) || (p.startsWith("punta") ? "receptor" : null);
    return WEIGHTS[key] || null;
  }

  // Effects and number of actions of one player, by skill.
  function player(id, matches) {
    const effects = {},
      actions = {};
    Object.entries(EFFECTS).forEach(([key, values]) => {
      let tenths = 0,
        n = 0;
      matches.forEach((m) =>
        (m.jugadores[id]?.[key] || []).forEach((count, i) => {
          n += count;
          tenths += count * values[i];
        }),
      );
      effects[key] = tenths / 10;
      actions[key] = n;
    });
    return { effects, actions, played: matches.filter((m) => m.jugadores[id]).length };
  }

  // Rating of a single match from 0 to 10, or null without actions.
  function match(id, m) {
    const { effects, actions } = player(id, [m]);
    if (!Object.values(actions).some(Boolean)) return null;
    return clamp(MATCH_START + Object.values(effects).reduce((a, b) => a + b, 0), 10);
  }

  // Grade by skill: base + effect of the matches + manual adjustments.
  function grades(p, matches, adjustments) {
    const { effects, actions } = player(p.id, matches);
    const scores = {},
      detail = {};
    Object.keys(EFFECTS).forEach((key) => {
      const own = adjustments.filter((a) => a.player === p.id && a.key === key);
      const manual = own.reduce((sum, a) => sum + a.value, 0);
      const known = Number.isFinite(p[key]) || actions[key] > 0 || own.length > 0;
      const base = p[key] ?? DEFAULT_BASE;
      detail[key] = { base, matches: effects[key], manual, known };
      scores[key] = Math.round(clamp(base + effects[key] + manual, 100) * 10) / 10;
    });
    return { scores, detail, overall: overall(p.posicion, scores) };
  }

  function overall(position, scores) {
    const w = weights(position);
    let total = 0,
      sum = 0;
    Object.entries(scores).forEach(([key, v]) => {
      const weight = w ? w[key] : 1;
      total += weight;
      sum += weight * v;
    });
    return Math.round((sum / total) * 10) / 10;
  }
  root.Ratings = { player, match, grades, weights, DEFAULT_BASE };
})(window);
