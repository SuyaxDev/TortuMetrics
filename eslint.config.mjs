import js from "@eslint/js";
import globals from "globals";

export default [
  { ignores: ["test-results/", "playwright-report/"] },
  js.configs.recommended,
  {
    files: ["**/*.js"],
    languageOptions: { sourceType: "script", globals: { ...globals.browser, module: "writable" } },
    rules: { "no-empty": ["error", { allowEmptyCatch: true }] },
  },
  { files: ["**/*.mjs"], languageOptions: { globals: { ...globals.node, ...globals.browser } } },
];
