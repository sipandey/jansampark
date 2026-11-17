// Calendar importer (docs/09): `pnpm calendar:import <file.csv> [--dry-run]` or `--national <year>`.
// Creates/updates DRAFT rows; a different date for the same slug+year puts the rows on hold (AC4).
// A human verifies them in /console/calendar. Lunar festival dates must come from a sourced CSV (D-008).
import { existsSync, readFileSync } from "node:fs";
import { importCandidates, importCsv } from "../src/core/calendar/service";
import { nationalCandidates } from "../src/core/calendar/national";
import { createServiceClient } from "../src/lib/db/service";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const db = createServiceClient();

async function main() {
  const ni = args.indexOf("--national");
  if (ni >= 0) {
    const year = Number(args[ni + 1]);
    if (!Number.isInteger(year)) throw new Error("--national needs a year");
    report(await importCandidates(db, nationalCandidates(year), { dryRun }));
    return;
  }
  const file = args.find((a) => !a.startsWith("--"));
  if (!file)
    throw new Error("usage: pnpm calendar:import <file.csv> [--dry-run] | --national <year>");
  const { errors, plan } = await importCsv(db, readFileSync(file, "utf8"), { dryRun });
  if (errors.length) {
    for (const e of errors) console.error(`line ${e.line}: ${e.message}`);
    throw new Error("CSV has errors; nothing was imported");
  }
  report(plan!);
}

function report(plan: Awaited<ReturnType<typeof importCandidates>>) {
  console.log(`${dryRun ? "[dry run] " : ""}`, plan.summary);
  for (const a of plan.actions) {
    if (a.type === "update" ? a.patch.status === "held" : a.row.status === "held") {
      const r = a.type === "update" ? a.patch : a.row;
      console.log(`HELD: ${r.hold_reason}`);
    }
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
