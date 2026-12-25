/* Lectura, validación y exportación de jugadores. No toca la interfaz. */
(function (root) {
  const STORAGE_KEY = "radar-equipo:v1";
  const BASE = ["nombre", "dorsal", "posicion", "nota", "foto", "id"];

  const norm = (s) =>
    String(s ?? "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim()
      .toLowerCase();
  const text = (v) => String(v ?? "").trim();
  const slug = (name) =>
    norm(name)
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "jugador";

  /* Every player keeps the same id forever, even if the name changes. New ids come from the name,
     so old matches (stored by name) can be linked to them. known: players that already have an id. */
  function assignIds(players, known = []) {
    const used = new Set(players.map((p) => p.id).filter(Boolean));
    return players.map((p) => {
      if (p.id) return p;
      const same = known.find((k) => norm(k.nombre) === norm(p.nombre) && !used.has(k.id));
      let id = same?.id;
      if (!id) {
        const base = slug(p.nombre);
        id = base;
        for (let n = 2; used.has(id) || known.some((k) => k.id === id); n++) id = `${base}-${n}`;
      }
      used.add(id);
      return { ...p, id };
    });
  }

  // Acepta rutas relativas, http(s) y data:image. Rechaza otros esquemas.
  function validPhoto(src) {
    if (!src) return true;
    if (/^(https?:\/\/|data:image\/)/i.test(src)) return true;
    return !/^[a-z][a-z0-9+.-]*:/i.test(src) && !src.includes("\\") && /\.(jpe?g|png|webp|gif|avif|svg)$/i.test(src);
  }

  /* rows: array de objetos {columna: valor}. firstRow: nº de fila en la hoja del primer dato. */
  function validate(rows, stats, firstRow = 2) {
    const errors = [],
      warnings = [],
      players = [];
    if (!Array.isArray(stats) || stats.length !== 6)
      return { errors: ["La configuración debe definir exactamente 6 estadísticas."], warnings, players };
    if (!Array.isArray(rows) || !rows.length)
      return { errors: ["El archivo no contiene jugadores."], warnings, players };

    const headers = new Map();
    rows.forEach((r) => Object.keys(r).forEach((k) => headers.set(norm(k), k)));
    // Cada estadística puede venir por su clave (power) o por su etiqueta (Power).
    const OLD = {
      saque: "power",
      recepcion: "jump",
      bloqueo: "stamina",
      defensa: "strategy",
      colocacion: "technique",
      ataque: "speed",
    };
    const column = (key, label) => headers.get(norm(key)) ?? headers.get(norm(label)) ?? headers.get(OLD[key]);
    const statCols = stats.map((s) => column(s.key, s.label));
    // Base grades are optional, but a file with only some of the six columns is a mistake.
    const absent = stats.filter((s, i) => statCols[i] === undefined).map((s) => s.key);
    const missing = absent.length < stats.length ? absent : [];
    if (!headers.has("nombre")) missing.unshift("nombre");
    if (missing.length) return { errors: [`Faltan columnas obligatorias: ${missing.join(", ")}.`], warnings, players };

    const dorsals = new Set(),
      ids = new Set();
    rows.forEach((row, i) => {
      const where = `Fila ${i + firstRow}`;
      // Las filas totalmente vacías se ignoran.
      if (Object.values(row).every((v) => text(v) === "")) return;
      const p = {};
      BASE.forEach((f) => {
        p[f] = text(row[headers.get(f)]);
      });
      if (!p.nombre) errors.push(`${where}: falta el nombre.`);
      if (p.id && !/^[a-z0-9-]+$/.test(p.id)) errors.push(`${where}: id no válido "${p.id}".`);
      if (p.id && ids.has(p.id)) errors.push(`${where}: id "${p.id}" repetido.`);
      ids.add(p.id);
      stats.forEach((s, n) => {
        const raw = text(row[statCols[n]]);
        if (raw === "") return;
        if (!/^\d{1,3}$/.test(raw) || Number(raw) > 100) {
          errors.push(
            `${where} (${p.nombre || "sin nombre"}): "${s.key}" debe ser un entero de 0 a 100; hay "${raw}".`,
          );
        } else p[s.key] = Number(raw);
      });
      if (!validPhoto(p.foto))
        errors.push(`${where}: ruta de foto no válida "${p.foto}" (usa photos/07.jpg o https://…).`);
      if (p.dorsal) {
        if (dorsals.has(p.dorsal)) warnings.push(`${where}: dorsal ${p.dorsal} repetido.`);
        dorsals.add(p.dorsal);
      }
      players.push(p);
    });
    if (!players.length) errors.push("El archivo no contiene jugadores.");
    return { errors, warnings, players };
  }

  function decode(buffer) {
    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
    } catch {
      return new TextDecoder("windows-1252").decode(buffer);
    } // CSV clásico de Excel
  }

  async function readFile(file) {
    const buffer = await file.arrayBuffer();
    if (/\.csv$/i.test(file.name)) {
      if (!root.Papa) throw new Error("No se ha cargado PapaParse. Revisa la conexión a internet.");
      const out = root.Papa.parse(decode(buffer).replace(/^\uFEFF/, ""), { header: true, skipEmptyLines: false });
      const bad = out.errors.find((e) => e.type === "Quotes");
      if (bad) throw new Error(`CSV mal formado (comillas) cerca de la fila ${(bad.row ?? 0) + 2}.`);
      return out.data;
    }
    if (/\.xlsx?$/i.test(file.name)) {
      if (!root.XLSX) throw new Error("No se ha cargado SheetJS. Revisa la conexión a internet.");
      const book = root.XLSX.read(buffer, { type: "array" });
      // Se lee la primera hoja, con la cabecera en la primera fila.
      return root.XLSX.utils.sheet_to_json(book.Sheets[book.SheetNames[0]], { defval: "", raw: true, blankrows: true });
    }
    throw new Error("Formato no admitido. Usa .csv, .xlsx o .xls.");
  }

  function toCSV(players, stats) {
    const cols = [...BASE, ...stats.map((s) => s.key)];
    const cell = (v) => {
      let s = String(v ?? "");
      if (/^[=+\-@]/.test(s)) s = "'" + s; // evita que Excel lo ejecute como fórmula
      return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    return (
      "\uFEFF" + [cols, ...players.map((p) => cols.map((c) => p[c]))].map((r) => r.map(cell).join(";")).join("\r\n")
    );
  }

  async function loadDefaults() {
    if (location.protocol !== "file:") {
      try {
        const res = await fetch("data/players.json", { cache: "no-store" });
        if (res.ok) return await res.json();
        console.warn("players.json no disponible:", res.status);
      } catch (e) {
        console.warn("players.json no válido; uso players.js", e);
      }
    }
    return root.DEFAULT_DATA;
  }

  // Saved players may lack some base grades; blank values are accepted.
  function restore(players, stats) {
    const blank = Object.fromEntries(stats.map((s) => [s.key, ""]));
    const result = validate(
      players.map((p) => ({ ...blank, ...p })),
      stats,
    );
    return result.errors.length ? null : assignIds(result.players);
  }

  // What versions before the accounts saved in this browser, in the format of a backup.
  const LEGACY = { players: STORAGE_KEY, matches: "radar-equipo:partidos:v1", adjustments: "radar-equipo:ajustes:v1" };
  const legacy = {
    read() {
      try {
        const [players, matches, adjustments] = Object.values(LEGACY).map((k) => JSON.parse(localStorage.getItem(k)));
        if (!players && !matches?.length && !adjustments?.length) return null;
        return { players: players?.players ?? null, matches: matches ?? [], adjustments: adjustments ?? [] };
      } catch {
        return null;
      }
    },
    clear: () => Object.values(LEGACY).forEach((k) => localStorage.removeItem(k)),
  };

  root.Data = { validate, readFile, toCSV, loadDefaults, legacy, restore, assignIds, slug, norm };
})(window);
