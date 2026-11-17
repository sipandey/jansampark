import { readFileSync } from "node:fs";
import path from "node:path";
import { signBody } from "@/channels/whatsapp/webhook";
import { parseWebhook, toInboundEvent } from "@/channels/whatsapp/webhook";
import { randomUUID } from "node:crypto";

export const TEST_APP_SECRET = "test-app-secret";

export interface Fixture {
  raw: string;
  json: unknown;
  wamid: string;
  signature: string;
}

/** Loads tests/fixtures/wa/<name>.json, fills {{placeholders}} and signs it like Meta would. */
export function waFixture(name: string, vars: Record<string, string> = {}): Fixture {
  const wamid = vars.wamid ?? `wamid.T${randomUUID().replaceAll("-", "")}`;
  const all: Record<string, string> = {
    from: "919999999999",
    ts: String(Math.floor(Date.now() / 1000)),
    phoneNumberId: "PHONE_ID",
    ...vars,
    wamid,
  };
  let raw = readFileSync(
    path.join(process.cwd(), "tests", "fixtures", "wa", `${name}.json`),
    "utf8",
  );
  for (const [k, v] of Object.entries(all)) raw = raw.replaceAll(`{{${k}}}`, v);
  return { raw, json: JSON.parse(raw), wamid, signature: signBody(raw, TEST_APP_SECRET) };
}

export function fixtureEvent(name: string, vars: Record<string, string> = {}) {
  const f = waFixture(name, vars);
  const { messages } = parseWebhook(f.json);
  if (!messages[0]) throw new Error(`fixture ${name} has no message`);
  return toInboundEvent(messages[0]);
}
