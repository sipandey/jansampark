import { AiClient } from "@/ai/client";
import { createWebPushSender } from "@/channels/push";
import { createWaDeps } from "@/channels/whatsapp/deps";
import { geminiTransport } from "@/ai/transport";
import { getConfig } from "@/lib/config";
import { createServiceClient } from "@/lib/db/service";
import { makeContext, type JobContext } from "./runner";

/** Production wiring: service-role DB, and Gemini only if a key is configured (else deterministic fallbacks). */
export function createJobContext(): JobContext {
  const cfg = getConfig();
  const db = createServiceClient();
  const ai = cfg.GEMINI_API_KEY
    ? new AiClient({
        db,
        transport: geminiTransport(cfg.GEMINI_API_KEY),
        models: {
          text: cfg.GEMINI_MODEL_TEXT,
          lite: cfg.GEMINI_MODEL_TEXT_LITE,
          transcribe: cfg.GEMINI_MODEL_TRANSCRIBE,
          image: cfg.GEMINI_MODEL_IMAGE,
        },
      })
    : null;
  const wa = createWaDeps(db);
  return makeContext(db, ai, { push: createWebPushSender(), wa: wa.client ? wa : null });
}
