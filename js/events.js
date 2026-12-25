/* A match is stored as events (action, point, set_end, rotation). This turns them into the match the
   interface uses, and back. Pure functions: no storage, no interface. */
(function (root) {
  const blank = () => ({ sets: [], score: [0, 0], rotation: 1, serving: true, rallies: [] });
  const scores = (sets) => sets.map((s) => s.join("-")).join(" ");

  // Changes the match m with one event.
  function apply(m, e) {
    if (e.kind === "action") {
      const record = (m.jugadores[e.player_id] ||= {});
      const list = (record[e.skill] ||= root.Importer.ACTIONS[e.skill].map(() => 0));
      list[e.action_index] = (list[e.action_index] || 0) + (e.amount ?? 1);
      return;
    }
    if (e.rotation) m.rotation = e.rotation;
    if (typeof e.serving === "boolean") m.serving = e.serving;
    if (e.kind === "point") {
      m.rallies.push({ set: m.sets.length + 1, r: m.rotation, serving: m.serving, won: e.won });
      m.score[e.won ? 0 : 1]++;
      // Winning back the serve rotates the team: the setter moves to the previous zone.
      if (e.won && !m.serving) m.rotation = m.rotation === 1 ? 6 : m.rotation - 1;
      m.serving = e.won;
    } else if (e.kind === "set_end") {
      const [a, b] = m.score;
      m.sets.push([a, b]);
      m[a > b ? "favor" : "contra"]++;
      m.parciales = scores(m.sets);
      m.score = [0, 0];
    }
  }

  // record: a row of match_records. names: every known player, by id.
  function fromRecord(record, names, note) {
    const { id, fecha, rival, lugar, status, actions, timeline } = record;
    const live = status === "live";
    const m = { v: 3, id, fecha, rival, lugar, favor: 0, contra: 0, parciales: "", jugadores: {}, nombres: {} };
    Object.assign(m, blank(), { live, notas: note ?? "" });
    actions.forEach(([player_id, skill, action_index, amount]) =>
      apply(m, { kind: "action", player_id, skill, action_index, amount }),
    );
    Object.keys(m.jugadores).forEach((p) => (m.nombres[p] = names[p] ?? p));
    timeline.forEach((e) => apply(m, e));
    if (live) return m;
    // Once finished, the stored result rules: it may have been corrected by hand.
    if (m.parciales !== record.parciales || !m.sets.length) delete m.sets;
    return Object.assign(m, { favor: record.favor, contra: record.contra, parciales: record.parciales });
  }

  const actionsOf = (m) =>
    Object.entries(m.jugadores).flatMap(([player_id, record]) =>
      Object.entries(record).flatMap(([skill, counts]) =>
        counts.flatMap((amount, action_index) => (amount ? [{ player_id, skill, action_index, amount }] : [])),
      ),
    );

  // Points and sets of a match from a backup.
  function timelineOf(m) {
    const sets = m.sets || [],
      out = [];
    for (let i = 0; i <= sets.length; i++) {
      const set_number = i + 1;
      (m.rallies || [])
        .filter((r) => r.set === set_number)
        .forEach((r) => out.push({ kind: "point", set_number, won: r.won, rotation: r.r, serving: r.serving }));
      if (i < sets.length) out.push({ kind: "set_end", set_number });
    }
    if (m.live) out.push({ kind: "rotation", rotation: m.rotation, serving: m.serving });
    return out;
  }
  root.Events = { apply, fromRecord, actionsOf, timelineOf };
})(window);
