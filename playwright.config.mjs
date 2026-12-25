import { defineConfig, devices } from "@playwright/test";

const url = "http://localhost:8123";

export default defineConfig({
  testDir: "tests",
  use: { baseURL: url },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: { command: "npx http-server . -p 8123 -c-1 --silent", url, reuseExistingServer: false },
});
