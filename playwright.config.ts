import { defineConfig } from "@playwright/test";
import { existsSync } from "node:fs";

const chromium = "/opt/pw-browsers/chromium";

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 90_000,
  fullyParallel: true,
  workers: 4,
  use: {
    baseURL: "http://localhost:3210",
    viewport: { width: 1366, height: 768 },
    permissions: ["clipboard-read", "clipboard-write"],
    launchOptions: existsSync(chromium) ? { executablePath: chromium } : {},
  },
  // Runs against the production build: `npm run build` first.
  webServer: { command: "npm run start -- -p 3210", url: "http://localhost:3210", reuseExistingServer: false },
});
