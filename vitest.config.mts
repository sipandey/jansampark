import { existsSync } from "node:fs";
import { defineConfig } from "vitest/config";

// Integration tests need .env.local (hosted dev project, D-013); they skip themselves when it is absent.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    environment: "node",
    include: ["tests/unit/**/*.test.ts", "tests/integration/**/*.test.ts"],
    testTimeout: 60_000,
    hookTimeout: 120_000,
  },
});
