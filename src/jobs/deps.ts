import { createWebPushSender } from "@/channels/push";
import { createWaDeps } from "@/channels/whatsapp/deps";
import { createAiClient } from "@/ai/providers";
import { getConfig } from "@/lib/config";
import { createServiceClient } from "@/lib/db/service";
import { makeContext, type JobContext } from "./runner";

/** Production wiring: service-role DB, and an AI client only if the chosen provider has a key (else deterministic fallbacks). */
export function createJobContext(): JobContext {
  const cfg = getConfig();
  const db = createServiceClient();
  const ai = createAiClient(db, cfg); // provider from LLM_PROVIDER (D-026)
  const wa = createWaDeps(db);
  return makeContext(db, ai, { push: createWebPushSender(), wa: wa.client ? wa : null });
}
