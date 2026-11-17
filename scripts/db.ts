// Runs the Supabase CLI against the hosted project using SUPABASE_DB_PASSWORD from .env.local (D-013).
// Usage: pnpm db:push | pnpm db:migrations | pnpm db:types
import { spawnSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const password = process.env.SUPABASE_DB_PASSWORD;
const ref = /^https:\/\/([a-z0-9]+)\.supabase\.co/.exec(url)?.[1];
if (!ref || !password) {
  console.error("Need NEXT_PUBLIC_SUPABASE_URL and SUPABASE_DB_PASSWORD in .env.local");
  process.exit(1);
}
const dbUrl = `postgresql://postgres:${encodeURIComponent(password)}@db.${ref}.supabase.co:5432/postgres`;

const cmd = process.argv[2];
const run = (args: string[], out?: string) => {
  const r = spawnSync("pnpm", ["exec", "supabase", ...args], { encoding: "utf8" });
  if (out && r.status === 0) writeFileSync(out, r.stdout);
  else process.stdout.write(r.stdout);
  process.stderr.write(r.stderr.replaceAll(password, "***"));
  process.exit(r.status ?? 1);
};

if (cmd === "push")
  run(["db", "push", "--db-url", dbUrl, ...(process.argv.includes("--yes") ? ["--yes"] : [])]);
else if (cmd === "migrations") run(["migration", "list", "--db-url", dbUrl]);
else if (cmd === "types")
  run(
    ["gen", "types", "typescript", "--db-url", dbUrl, "--schema", "public"],
    "src/lib/db/types.ts",
  );
else {
  console.error("usage: tsx scripts/db.ts push|migrations|types");
  process.exit(1);
}
