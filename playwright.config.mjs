import { defineConfig, devices } from "@playwright/test";

// PORT lets several parts of the suite run at the same time.
const port = process.env.PORT ?? 8123;
const url = `http://localhost:${port}`;

export default defineConfig({
  testDir: "tests",
  use: { baseURL: url },
  projects: [
    { name: "database", testMatch: "db/*.spec.mjs" },
    { name: "desktop", testIgnore: "db/*.spec.mjs", fullyParallel: true, use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", testIgnore: "db/*.spec.mjs", fullyParallel: true, use: { ...devices["Pixel 7"] } },
  ],
  webServer: { command: `npx http-server . -p ${port} -c-1 --silent`, url, reuseExistingServer: false },
});
