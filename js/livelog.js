/* Live matches logged by several people. Keeps the events the database has, sends the ones logged here and
   brings the ones from others. Nothing logged is lost: what is not sent yet stays in this browser. */
(function (root) {
  const STORE = "radar-equipo:pendiente"; // one item per change, by account
  const TICK = 2000; // ms between checks for new events
  const SLOW = 5; // checks between looking for other matches and notes
  const RETRY = 3000;
  const logs = new Map(); // match id -> { head, events, rev }
  let opened = null, // id of the finished match being completed here
    user = null,
    handlers = null,
    tasks = [], // changes not saved yet, in order
    running = false,
    failing = false;
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));

  // ---- Reading
  async function pull(id) {
    const log = logs.get(id);
    if (!log) return false;
    const rows = await root.Cloud.eventsSince(id, log.rev);
    rows.forEach((e) => {
      log.events.set(e.id, e);
      log.rev = Math.max(log.rev, e.rev);
    });
    return rows.length > 0;
  }

  // Valid events of a match: what the database has plus what is still waiting to be sent.
  function eventsOf(id) {
    const events = new Map(logs.get(id)?.events),
      voided = new Set();
    tasks
      .filter((t) => t.match === id)
      .forEach((t) => {
        if (t.type === "void") t.ids.forEach((e) => voided.add(e));
        if (t.type === "add") t.rows.forEach((e) => events.has(e.id) || events.set(e.id, e));
      });
    const order = (e) => e.seq ?? Number.MAX_SAFE_INTEGER;
    return [...events.values()].filter((e) => !e.voided_at && !voided.has(e.id)).sort((a, b) => order(a) - order(b));
  }

  function build(id) {
    const log = logs.get(id);
    if (!log) return null;
    const events = eventsOf(id);
    const actions = events
      .filter((e) => e.kind === "action")
      .map((e) => [e.player_id, e.skill, e.action_index, e.amount ?? 1]);
    const timeline = events.filter((e) => e.kind !== "action");
    const note = tasks.findLast((t) => t.match === id && t.type === "note")?.text ?? log.head.notas;
    const status = log.head.live ? "live" : "incomplete";
    return root.Events.fromRecord({ ...log.head, status, actions, timeline }, root.Cloud.names(), note);
  }

  // What was logged with one tap (an action and its point) is one entry. Most recent last.
  function entries(id) {
    const groups = new Map();
    eventsOf(id).forEach((e) => {
      const key = `${e.created_by} ${Date.parse(e.occurred_at)}`;
      const group = groups.get(key) ?? { by: e.created_by, mine: e.created_by === user, at: e.occurred_at, events: [] };
      group.events.push(e);
      groups.set(key, group);
    });
    // Bigger groups do not come from a tap, but from a backup.
    return [...groups.values()].filter((g) => g.events.length <= 2 && g.events.every((e) => (e.amount ?? 1) === 1));
  }

  // Replaces the live matches of the list with their full log, and keeps following them.
  async function follow(matches) {
    if (!matches.some((m) => m.id === opened && m.incompleto)) opened = null;
    const followed = (m) => m.live || m.id === opened;
    const live = matches.filter(followed);
    [...logs.keys()].forEach((id) => live.some((m) => m.id === id) || logs.delete(id));
    live.forEach((m) => logs.set(m.id, { events: new Map(), rev: 0, ...logs.get(m.id), head: m }));
    await Promise.all(live.map((m) => pull(m.id)));
    return matches.map((m) => (followed(m) && build(m.id)) || m);
  }
  // Follows a finished match that somebody is completing, until it is closed.
  async function open(match) {
    logs.set(match.id, { events: new Map(), rev: 0, head: match });
    await pull(match.id);
    if (opened && opened !== match.id) logs.delete(opened);
    opened = match.id;
  }
  function close() {
    logs.delete(opened);
    opened = null;
  }

  // ---- Saving
  const key = (task) => `${STORE}:${user}:${task.id}`;
  function add(task) {
    task = { ...task, id: crypto.randomUUID(), at: Date.now() + tasks.length / 1000 };
    tasks.push(task);
    try {
      localStorage.setItem(key(task), JSON.stringify(task));
    } catch {} // still in memory
    handlers.changed(task.match);
    run();
  }

  // Someone else may have written in the same notes meanwhile: both texts are kept.
  function mergeNote(saved, base, text) {
    if (!saved || saved === base) return text;
    if (!text || saved.endsWith(text)) return saved;
    if (base && saved.endsWith(base)) return saved.slice(0, -base.length) + text;
    return `${saved}\n${text}`;
  }

  async function send(task) {
    const log = logs.get(task.match);
    if (task.type === "add") {
      await root.Cloud.addEvents(task.match, task.rows);
      if (log) task.rows.forEach((e) => log.events.has(e.id) || log.events.set(e.id, e));
    } else if (task.type === "void") {
      await root.Cloud.voidEvents(task.ids);
      task.ids.forEach((id) => {
        const event = log?.events.get(id);
        if (event) log.events.set(id, { ...event, voided_at: new Date().toISOString() });
      });
    } else {
      const saved = await root.Cloud.matchNote(task.match),
        text = mergeNote(saved, task.base, task.text);
      if (text !== saved) await root.Cloud.saveMatchNote(task.match, text);
      const now = logs.get(task.match);
      if (now) now.head = { ...now.head, notas: text };
    }
  }

  // One at a time and in order. Without connection it keeps trying: the ids avoid duplicates.
  async function run() {
    if (running) return;
    running = true;
    let recovered = false,
      outside = false; // changes in a match that is no longer live
    while (tasks.length) {
      const task = tasks[0];
      try {
        await send(task);
      } catch (err) {
        if (err.offline) {
          if (!failing) {
            failing = true;
            handlers.notify("error", "Sin conexión. Puedes seguir anotando: se enviará al recuperarla.");
            handlers.changed(task.match);
          }
          await wait(RETRY);
          continue;
        }
        handlers.notify("error", "No se ha guardado el último cambio.", [err.message]);
      }
      tasks.shift();
      localStorage.removeItem(key(task));
      recovered ||= failing;
      outside ||= !logs.has(task.match);
      failing = false;
      handlers.changed(task.match);
    }
    running = false;
    if (recovered) handlers.notify("ok", "Conexión recuperada. Todo está guardado.");
    if (outside) handlers.reload().catch(() => {});
  }

  // events: what was logged on a match as it was on screen.
  function log(match, events) {
    const occurred_at = new Date().toISOString();
    // In a match that is being completed later nobody knows the set.
    const set_number = match.live ? Math.min(match.sets.length + 1, 5) : null;
    const rows = events.map((e) => ({
      id: crypto.randomUUID(),
      set_number,
      ...(e.kind === "action" || e.kind === "set_end" ? {} : { rally: match.rally }),
      occurred_at,
      created_by: user,
      ...e,
    }));
    add({ type: "add", match: match.id, rows });
  }
  const cancel = (id, entry) => add({ type: "void", match: id, ids: entry.events.map((e) => e.id) });
  const note = (match, text) => add({ type: "note", match: match.id, base: match.notas, text });

  // Waits until everything is saved and up to date. Returns false without connection.
  async function settle(id) {
    while (tasks.length && !failing) await wait(50);
    if (failing) return false;
    await pull(id);
    return true;
  }

  // ---- Following
  let count = 0,
    busy = false;
  async function check(full) {
    if (busy || document.hidden) return;
    busy = true;
    try {
      for (const id of [...logs.keys()]) if (await pull(id)) handlers.changed(id);
      if (!full && ++count % SLOW) return;
      const ids = await root.Cloud.liveIds();
      const known = [...logs.keys()].filter((id) => id !== opened);
      const changed = ids.sort().join() !== known.sort().join();
      if (changed || (opened && !(await root.Cloud.isIncomplete(opened)))) return await handlers.reload();
      for (const id of [...logs.keys()]) {
        const text = await root.Cloud.matchNote(id);
        const current = logs.get(id);
        if (!current || text === current.head.notas || tasks.some((t) => t.type === "note")) continue;
        current.head = { ...current.head, notas: text };
        handlers.changed(id);
      }
    } catch {
      // the next check tries again
    } finally {
      busy = false;
    }
  }

  // handlers: changed(matchId), reload(), notify(kind, title, lines)
  function start(account, on) {
    user = account;
    handlers = on;
    try {
      tasks = Object.keys(localStorage)
        .filter((k) => k.startsWith(`${STORE}:${user}:`))
        .map((k) => JSON.parse(localStorage.getItem(k)))
        .sort((a, b) => a.at - b.at);
    } catch {
      tasks = [];
    }
    run();
    setInterval(check, TICK);
    root.addEventListener("focus", () => check(true));
  }
  root.LiveLog = {
    start,
    open,
    close,
    follow,
    build,
    entries,
    log,
    cancel,
    note,
    settle,
    waiting: () => (failing ? tasks.length : 0),
  };
})(window);
