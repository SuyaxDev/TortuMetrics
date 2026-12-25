import { defineConfig, devices } from "@playwright/test";

const url = "http://localhost:8123";

export default defineConfig({
  testDir: "tests",
  use: { baseURL: url },
  projects: [
    { name: "database", testMatch: "db/*.spec.mjs" },
    { name: "desktop", testIgnore: "db/*.spec.mjs", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", testIgnore: "db/*.spec.mjs", use: { ...devices["Pixel 7"] } },
  ],
  webServer: { command: "npx http-server . -p 8123 -c-1 --silent", url, reuseExistingServer: false },
});
