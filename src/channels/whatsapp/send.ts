import type { Json } from "@/lib/db/types";
import { log, redactPhone } from "@/lib/log";
import { WaApiError } from "./http";
import type { OutboundPayload } from "./client";
import type { WaDeps } from "./deps";

// The ONLY sender (docs/05 "Outbound guard"). Every send: allowlist (non-production) -> customer-service
// window for free-form -> wa_messages row -> API call -> wamid stored. Bodies and full numbers are never logged.

export const WINDOW_MS = 23 * 3_600_000; // 23 h: a safety margin inside Meta's 24 h window

export type SendPurpose =
  | "brief_notice"
  | "brief_header"
  | "draft_card"
  | "final_poster"
  | "ask_change"
  | "working"
  | "stale"
  | "login_link"
  | "photo_received"
  | "help"
  | "prompt"
  | "error";

export interface Outbound {
  to: string; // E.164
  profileId: string | null;
  purpose: SendPurpose;
  refRevisionId?: string | null;
  payload: OutboundPayload;
}

export type SendResult =
  | { sent: true; wamid: string }
  | {
      sent: false;
      reason: "not_configured" | "not_allowed" | "window_closed" | "api_error";
      code?: number | null;
    };

const digits = (s: string) => s.replace(/\D/g, "");

export async function windowOpen(deps: WaDeps, e164: string): Promise<boolean> {
  const { data } = await deps.db
    .from("wa_contacts")
    .select("last_inbound_at")
    .eq("e164", e164)
    .maybeSingle();
  return Boolean(
    data?.last_inbound_at && deps.clock().getTime() - Date.parse(data.last_inbound_at) < WINDOW_MS,
  );
}

export async function sendWa(deps: WaDeps, msg: Outbound): Promise<SendResult> {
  const who = redactPhone(msg.to);
  if (!deps.client) return { sent: false, reason: "not_configured" };
  if (!deps.production && !deps.allowed.includes(digits(msg.to))) {
    log.warn("whatsapp send refused: number not on the allowlist", {
      purpose: msg.purpose,
      to: who,
    });
    return { sent: false, reason: "not_allowed" };
  }
  if (msg.payload.kind !== "template" && !(await windowOpen(deps, msg.to))) {
    log.info("whatsapp send skipped: customer-service window closed", {
      purpose: msg.purpose,
      to: who,
    });
    return { sent: false, reason: "window_closed" };
  }

  const { data: row, error } = await deps.db
    .from("wa_messages")
    .insert({
      direction: "out",
      e164: msg.to,
      profile_id: msg.profileId,
      type: msg.payload.kind,
      purpose: msg.purpose,
      ref_revision_id: msg.refRevisionId ?? null,
      payload: msg.payload as unknown as NonNullable<Json>,
      status: "queued",
    })
    .select("id")
    .single();
  if (error || !row) throw new Error(`wa_messages insert failed: ${error?.message}`);

  try {
    const wamid = await deps.client.send(msg.to, msg.payload);
    await deps.db.from("wa_messages").update({ wamid, status: "sent" }).eq("id", row.id);
    return { sent: true, wamid };
  } catch (e) {
    const code = e instanceof WaApiError ? e.code : null;
    await deps.db
      .from("wa_messages")
      .update({
        status: "failed",
        error: { code, message: e instanceof Error ? e.message.slice(0, 200) : "error" },
      })
      .eq("id", row.id);
    log.warn("whatsapp send failed", { purpose: msg.purpose, to: who, code });
    return { sent: false, reason: "api_error", code };
  }
}
