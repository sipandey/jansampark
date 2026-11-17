// `pnpm wa:simulate <fixture.json> [--var key=value ...]` — signs a WhatsApp webhook fixture with WA_APP_SECRET and
// posts it to the local webhook route (docs/05). Placeholders in the fixture: {{from}} (digits), {{wamid}},
// {{ts}}, {{phoneNumberId}}, plus any `--var name=value`.  Example:
//   pnpm wa:simulate tests/fixtures/wa/text_brief.json --var from=919876543210
import { existsSync, readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { signBody } from "../src/channels/whatsapp/webhook";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

async function main() {
  const args = process.argv.slice(2);
  const file = args.find((a) => !a.startsWith("--") && !a.includes("="));
  if (!file) throw new Error("usage: pnpm wa:simulate <fixture.json> [--var key=value ...]");
  const secret = process.env.WA_APP_SECRET;
  if (!secret) throw new Error("WA_APP_SECRET is not set in .env.local");

  const vars: Record<string, string> = {
    from: process.env.WA_SIM_FROM ?? "919999999999",
    wamid: `wamid.SIM${randomUUID().replaceAll("-", "")}`,
    ts: String(Math.floor(Date.now() / 1000)),
    phoneNumberId: process.env.WA_PHONE_NUMBER_ID ?? "123456789",
  };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--var" && args[i + 1]) {
      const [k, ...v] = args[i + 1]!.split("=");
      vars[k!] = v.join("=");
    }
  }
  let body = readFileSync(file, "utf8");
  for (const [k, v] of Object.entries(vars)) body = body.replaceAll(`{{${k}}}`, v);
  JSON.parse(body); // fail early on invalid JSON

  const url =
    process.env.WA_SIMULATE_URL ??
    `${process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"}/api/wa/webhook`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", "x-hub-signature-256": signBody(body, secret) },
    body,
  });
  console.log(`${res.status} ${await res.text()}  (wamid ${vars.wamid})`);
  if (!res.ok) process.exit(1);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
