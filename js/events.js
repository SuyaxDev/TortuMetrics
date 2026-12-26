/* A match is stored as events (action, point, set_end, rotation, lineup, sub). This turns them into the match the
   interface uses, and back. Pure functions: no storage, no interface. */
(function (root) {
  const MAX_SETS = 5;
  const scores = (sets) => sets.map((s) => s.join("-")).join(" ");

  // A lineup goes in rotation order from the setter; "rotation" is the zone of the setter.
  // zones: who is in zones 1 to 6. lineupOf: the way back.
  const zones = (lineup, rotation) => lineup.map((_, zone) => lineup[(zone - rotation + 7) % 6]);
  const lineupOf = (inZones, rotation) => inZones.map((_, i) => inZones[(rotation - 1 + i) % 6]);

  /* Replays points, sets and rotations, given in the order they were saved. The result depends on the set and
     the rally of each event, not on when it arrived: people without connection send theirs later. */
  function replay(m, timeline) {
    const sets = {},
      closed = new Set();
    timeline.forEach((e) => {
      const number = e.set_number ?? closed.size + 1;
      if (e.kind === "set_end") return closed.add(number);
      const set = (sets[number] ||= { items: [], last: 0 });
      const rally = e.rally ?? set.last + 1; // events saved before rallies had a number
      if (e.kind === "point") set.last = Math.max(set.last, rally);
      set.items.push({ ...e, rally });
    });
    for (let number = 1; number <= MAX_SETS + 1; number++) {
      const { items, last } = sets[number] ?? { items: [], last: 0 };
      const counted = new Map();
      // A rotation correction comes before the point of its rally. The sort keeps the saved order otherwise.
      items.sort((a, b) => a.rally - b.rally || (a.kind === "point") - (b.kind === "point"));
      m.score = [0, 0];
      m.dispute = null;
      items.forEach((e) => {
        if (e.kind === "point" && counted.has(e.rally)) {
          // The same rally logged by two people counts once. If they disagree, the first one stays.
          if (e.rally === last && counted.get(e.rally) !== e.won) m.dispute = e.rally;
          return;
        }
        if (e.rotation) m.rotation = e.rotation;
        if (typeof e.serving === "boolean") m.serving = e.serving;
        if (e.kind === "lineup" && e.lineup) {
          m.lineup = [...e.lineup];
          m.starters = { set: number, zones: zones(e.lineup, e.rotation) };
        }
        // Two people logging the same substitution: the second time the player is no longer there.
        if (e.kind === "sub" && m.lineup?.includes(e.player_out) && !m.lineup.includes(e.player_id))
          m.lineup[m.lineup.indexOf(e.player_out)] = e.player_id;
        if (e.kind !== "point") return;
        counted.set(e.rally, e.won);
        m.rallies.push({ set: number, r: m.rotation, serving: m.serving, won: e.won });
        m.score[e.won ? 0 : 1]++;
        // Winning back the serve rotates the team: the setter moves to the previous zone.
        if (e.won && !m.serving) m.rotation = m.rotation === 1 ? 6 : m.rotation - 1;
        m.serving = e.won;
      });
      m.rally = last + 1;
      if (!closed.has(number)) return;
      const [a, b] = m.score;
      m.sets.push([a, b]);
      m[a > b ? "favor" : "contra"]++;
      m.parciales = scores(m.sets);
    }
  }

  // record: a row of match_records. names: every known player, by id.
  function fromRecord(record, names, note) {
    const { id, fecha, rival, lugar, status, actions, timeline } = record;
    const live = status === "live";
    const m = { v: 3, id, fecha, rival, lugar, favor: 0, contra: 0, parciales: "", jugadores: {}, nombres: {} };
    Object.assign(m, { sets: [], score: [0, 0], rotation: 1, serving: true, rallies: [] });
    Object.assign(m, { live, notas: note ?? "" });
    if (status === "incomplete") m.incompleto = true; // finished, but there are actions still to log
    actions.forEach(([player, skill, index, amount]) => {
      const counts = ((m.jugadores[player] ||= {})[skill] ||= root.Importer.ACTIONS[skill].map(() => 0));
      counts[index] = (counts[index] || 0) + amount;
      m.nombres[player] = names[player] ?? player;
    });
    replay(m, timeline);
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
  root.Events = { zones, lineupOf, fromRecord, actionsOf, timelineOf };
})(window);
