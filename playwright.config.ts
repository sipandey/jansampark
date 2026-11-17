import { defineConfig, devices } from "@playwright/test";

// Mobile emulation: owners use mid-range Android phones (docs/11-testing.md).
export default defineConfig({
  testDir: "tests/e2e",
  use: { baseURL: "http://localhost:3000" },
  projects: [{ name: "mobile", use: { ...devices["Pixel 7"] } }],
  webServer: { command: "pnpm dev", url: "http://localhost:3000", reuseExistingServer: true },
});
