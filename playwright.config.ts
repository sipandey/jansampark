import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

// e2e runs against a production build served locally and the hosted dev Supabase project (D-013).
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const PORT = 3100;

// Mobile emulation: owners use mid-range Android phones (docs/11, docs/08 AC5).
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 90_000,
  workers: 1,
  fullyParallel: false,
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    locale: "hi-IN",
    timezoneId: "Asia/Kolkata",
  },
  projects: [
    { name: "mobile", testMatch: /owner-app\.spec\.ts/, use: { ...devices["Pixel 5"] } },
    // The consultant console is a desktop web app (wireframes 11-15, 1440 px wide).
    { name: "desktop", testMatch: /console\.spec\.ts/, use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
  ],
  webServer: {
    command: `pnpm start -p ${PORT}`,
    url: `http://localhost:${PORT}/offline`,
    reuseExistingServer: false,
    timeout: 60_000,
    // The browser suites sign in with Supabase sessions directly (device links, staff passwords): run without Clerk
    // (D-027). Clerk itself is covered by its own manual check; an empty secret switches it off at runtime.
    env: { CLERK_SECRET_KEY: "" },
  },
});
