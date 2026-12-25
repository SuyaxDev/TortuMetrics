/* Lectura, validación, exportación y persistencia. No toca la interfaz. */
(function (root) {
  const STORAGE_KEY = "radar-equipo:v1";
  const BASE = ["nombre", "dorsal", "posicion", "nota", "foto"];
  const EXPECTED_PLAYERS = 18;

  const norm = (s) =>
    String(s ?? "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim()
      .toLowerCase();
  const text = (v) => String(v ?? "").trim();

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

    const dorsals = new Set();
    rows.forEach((row, i) => {
      const where = `Fila ${i + firstRow}`;
      // Las filas totalmente vacías se ignoran.
      if (Object.values(row).every((v) => text(v) === "")) return;
      const p = {};
      BASE.forEach((f) => {
        p[f] = text(row[headers.get(f)]);
      });
      if (!p.nombre) errors.push(`${where}: falta el nombre.`);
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
    else if (players.length !== EXPECTED_PLAYERS)
      warnings.push(`Jugadores leídos: ${players.length} (se esperaban ${EXPECTED_PLAYERS}).`);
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

  const storage = {
    load(stats) {
      try {
        const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
        if (!saved) return null;
        const result = validate(saved.players, stats);
        return result.errors.length ? null : result.players;
      } catch {
        return null;
      }
    },
    save(players) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ players }));
        return true;
      } catch {
        return false;
      }
    },
    clear() {
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch {}
    },
  };

  root.Data = { validate, readFile, toCSV, loadDefaults, storage, norm };
})(window);
