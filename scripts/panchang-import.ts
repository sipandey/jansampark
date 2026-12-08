// D-032: computed tithi calendar → DRAFT occasions (vriddhi/kshaya days enter HELD with the reason).
// `pnpm calendar:panchang --from 2026-12-01 --to 2027-12-31 [--states UP,DL] [--dry-run]`
// States default to every state that has a region. Nothing is drafted until a human verifies each row against a
// published panchang in /console/calendar (D-008).
import { existsSync } from "node:fs";
import { panchangCandidates, STATE_REF } from "../src/core/calendar/panchang";
import { importCandidates } from "../src/core/calendar/service";
import { createServiceClient } from "../src/lib/db/service";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const args = process.argv.slice(2);
const arg = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

async function main() {
  const from = arg("--from");
  const to = arg("--to");
  if (!from || !to)
    throw new Error("usage: --from YYYY-MM-DD --to YYYY-MM-DD [--states UP,DL] [--dry-run]");
  const dryRun = args.includes("--dry-run");
  const db = createServiceClient();
  let states = arg("--states")?.split(",").filter(Boolean);
  if (!states) {
    const { data } = await db.from("regions").select("state_code");
    const all = [...new Set((data ?? []).map((r) => r.state_code))].sort();
    states = all.filter((s) => STATE_REF[s]);
    const skipped = all.filter((s) => !STATE_REF[s]);
    if (skipped.length)
      console.warn(`skipping states with no reference city: ${skipped.join(", ")}`);
  }
  const candidates = panchangCandidates({ from, to }, states);
  const plan = await importCandidates(db, candidates, { dryRun });
  console.log(
    `${dryRun ? "[dry run] " : ""}states ${states.join(",")}: ${candidates.length} computed`,
    plan.summary,
  );
  for (const a of plan.actions) {
    const r = a.type === "insert" ? a.row : a.patch;
    if (r.status === "held")
      console.log(
        `HELD ${r.observed_on ?? ""} ${a.type === "insert" ? a.row.slug : ""}: ${r.hold_reason}`,
      );
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
