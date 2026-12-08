import { panchangCandidates } from "../src/core/calendar/panchang";
for (const c of panchangCandidates({ from: "2025-01-01", to: "2026-12-31" }, ["UP", "DL", "HR", "MH"])) console.log(c.observed_on, c.slug.padEnd(26), c.scope_state_codes!.join("|").padEnd(12), c.hold_reason ? "HELD " + c.hold_reason.slice(0, 70) : "");
