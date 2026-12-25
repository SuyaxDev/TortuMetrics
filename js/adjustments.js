/* Manual grade changes made by the staff, for example after a training session. */
(function (root) {
  const KEY = "radar-equipo:ajustes:v1";
  const valid = (list) =>
    Array.isArray(list) &&
    list.every(
      (a) =>
        a &&
        typeof a.id === "string" &&
        typeof a.player === "string" &&
        Object.hasOwn(root.Importer.ACTIONS, a.key) &&
        Number.isFinite(a.value) &&
        /^\d{4}-\d{2}-\d{2}$/.test(a.fecha) &&
        typeof a.motivo === "string",
    );
  let list = [],
    locked = false;
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "[]");
    if (!valid(saved)) throw new Error();
    list = saved;
  } catch {
    locked = true; // never overwrite data that could not be read
  }

  function save(next) {
    if (locked || !root.Auth.isAdmin()) return false;
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      return false;
    }
    list = next;
    return true;
  }
  root.Adjustments = {
    all: () => list,
    add: (item) => save([...list, { ...item, id: `${Date.now()}-${list.length}` }]),
    remove: (id) => save(list.filter((a) => a.id !== id)),
    replace: save,
    valid,
  };
})(window);
