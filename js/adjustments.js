/* Manual grade changes made by the staff, for example after a training session. */
(function (root) {
  let list = [];
  const valid = (items) =>
    Array.isArray(items) &&
    items.every(
      (a) =>
        a &&
        typeof a.player === "string" &&
        Object.hasOwn(root.Importer.ACTIONS, a.key) &&
        Number.isFinite(a.value) &&
        /^\d{4}-\d{2}-\d{2}$/.test(a.fecha) &&
        typeof a.motivo === "string",
    );
  root.Adjustments = { all: () => list, set: (items) => (list = items), valid };
})(window);
