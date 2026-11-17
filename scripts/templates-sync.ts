// `pnpm templates:sync` — upserts assets/templates/*.json into the templates table (needs .env.local).
import { existsSync } from "node:fs";
import path from "node:path";
import { loadTemplateFiles } from "../src/core/rendering/spec";
import { syncTemplates } from "../src/core/rendering/templates-sync";
import { createServiceClient } from "../src/lib/db/service";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

async function main() {
  const templates = loadTemplateFiles(path.join(process.cwd(), "assets", "templates"));
  const actions = await syncTemplates(createServiceClient(), templates);
  let failed = false;
  for (const a of actions) {
    if (a.type === "error") {
      failed = true;
      console.error(`ERROR ${a.id}: ${a.message}`);
    } else console.log(`${a.type.padEnd(9)} ${"template" in a ? a.template.id : a.id}`);
  }
  if (failed) process.exit(1);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
