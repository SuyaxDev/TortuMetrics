/* Única fuente de verdad para notas y geometría radial. */
(function (root) {
  // [mínimo incluido, letra]. Cada tramo llega hasta el siguiente (excluido); S incluye 100.
  const GRADES = [
    [95, "S"],
    [85, "A+"],
    [75, "A"],
    [70, "A-"],
    [60, "B+"],
    [50, "B"],
    [45, "B-"],
    [40, "C+"],
    [35, "C"],
    [30, "C-"],
    [25, "D+"],
    [20, "D"],
    [15, "D-"],
    [10, "E+"],
    [5, "E"],
    [0, "E-"],
  ];
  // Anillos de referencia: donde empieza cada letra principal.
  const RINGS = ["E", "D", "C", "B", "A", "S"].map((letter) => ({
    letter,
    score: GRADES.find((g) => g[1] === letter)[0],
  }));

  function scoreToGrade(score) {
    if (!Number.isFinite(score) || score < 0 || score > 100) return "—";
    return GRADES.find(([min]) => score >= min)[1];
  }
  // Posición continua: 0 = centro, 100 = contorno exterior.
  function scoreToRadius(score, maxRadius) {
    return (Math.min(100, Math.max(0, score)) / 100) * maxRadius;
  }
  // Media redondeada a entero; la letra se calcula sobre ese mismo número.
  function average(values) {
    return Math.round(values.reduce((a, b) => a + b, 0) / values.length);
  }
  const api = { GRADES, RINGS, scoreToGrade, scoreToRadius, average };
  root.Grades = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
