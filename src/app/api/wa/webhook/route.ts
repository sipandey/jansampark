import { after } from "next/server";
import { getConfig } from "@/lib/config";
import { createServiceClient } from "@/lib/db/service";
import { log } from "@/lib/log";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { createJobContext } from "@/jobs/deps";
import { handlers } from "@/jobs/handlers";
import { enqueueJob } from "@/jobs/queue";
import { runJobs } from "@/jobs/runner";
import { parseWebhook, verifySignature } from "@/channels/whatsapp/webhook";
import { toE164 } from "@/channels/whatsapp/webhook";
import type { Json } from "@/lib/db/types";

export const runtime = "nodejs";
export const maxDuration = 60;

// GET: subscribe handshake. If hub.mode=subscribe and hub.verify_token matches, echo hub.challenge as text (docs/04).
export async function GET(request: Request) {
  const sp = new URL(request.url).searchParams;
  const expected = getConfig().WA_VERIFY_TOKEN;
  if (expected && sp.get("hub.mode") === "subscribe" && sp.get("hub.verify_token") === expected) {
    return new Response(sp.get("hub.challenge") ?? "", {
      status: 200,
      headers: { "content-type": "text/plain" },
    });
  }
  return new Response("forbidden", { status: 403 });
}

// POST: verify X-Hub-Signature-256 over the RAW body, persist each message, enqueue `wa_inbound` keyed by wamid and
// answer 200 immediately. Slow work (media download, replies) happens in the job, never here.
export async function POST(request: Request) {
  const secret = getConfig().WA_APP_SECRET;
  const raw = await request.text(); // raw body BEFORE any JSON parsing
  if (!secret) {
    log.error("whatsapp webhook refused: WA_APP_SECRET is not configured");
    return new Response("unauthorized", { status: 401 });
  }
  if (!verifySignature(raw, request.headers.get("x-hub-signature-256"), secret)) {
    log.warn("whatsapp webhook refused: bad signature");
    if (!rateLimit(`wa-bad:${clientIp(request)}`, 20, 60_000).ok)
      return new Response("too many requests", { status: 429 });
    return new Response("unauthorized", { status: 401 });
  }

  let json: unknown = null;
  try {
    json = JSON.parse(raw);
  } catch {
    return new Response("ok", { status: 200 }); // unparseable but correctly signed: nothing to do, do not trigger retries
  }
  const { messages, statuses } = parseWebhook(json);
  const db = createServiceClient();

  for (const m of messages) {
    const { data } = await db
      .from("wa_messages")
      .upsert(
        {
          direction: "in",
          wamid: m.id,
          e164: toE164(m.from),
          type: m.type,
          payload: m as unknown as NonNullable<Json>,
          status: "received",
        },
        { onConflict: "wamid", ignoreDuplicates: true },
      )
      .select("id");
    if (data?.length)
      await enqueueJob(db, { type: "wa_inbound", key: `wa_in:${m.id}`, payload: { wamid: m.id } });
  }
  // Hobby has no per-minute cron: process the new messages right after answering 200 (the tick stays the safety net).
  if (messages.length)
    after(async () => {
      await runJobs(createJobContext(), handlers, { budgetMs: 45_000, keyPrefix: "wa_in:" }).catch(
        () => null,
      );
    });
  for (const s of statuses) {
    const failed = s.status === "failed";
    await db
      .from("wa_messages")
      .update({
        status: s.status,
        ...(failed ? { error: { errors: s.errors ?? [] } as unknown as NonNullable<Json> } : {}),
      })
      .eq("wamid", s.id)
      .eq("direction", "out");
  }
  return new Response("ok", { status: 200 });
}
