import { createHmac, timingSafeEqual } from "node:crypto";
import { webhookSchema, type InboundEvent, type WaMessage, type WaStatus } from "./types";

/**
 * X-Hub-Signature-256 = "sha256=" + HMAC-SHA256(raw body, app secret), compared in constant time (docs/05).
 * The RAW body must be used: re-serialising parsed JSON changes the bytes.
 */
export function verifySignature(
  rawBody: string,
  header: string | null,
  appSecret: string,
): boolean {
  if (!header?.startsWith("sha256=")) return false;
  const given = Buffer.from(header.slice(7), "hex");
  const expected = createHmac("sha256", appSecret).update(rawBody).digest();
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export const signBody = (rawBody: string, appSecret: string): string =>
  `sha256=${createHmac("sha256", appSecret).update(rawBody).digest("hex")}`;

export interface ParsedWebhook {
  messages: WaMessage[];
  statuses: WaStatus[];
}

/** Zod-validates the payload; unknown shapes yield nothing (the route still answers 200). */
export function parseWebhook(json: unknown): ParsedWebhook {
  const parsed = webhookSchema.safeParse(json);
  if (!parsed.success) return { messages: [], statuses: [] };
  const out: ParsedWebhook = { messages: [], statuses: [] };
  for (const e of parsed.data.entry) {
    for (const c of e.changes) {
      out.messages.push(...(c.value.messages ?? []));
      out.statuses.push(...(c.value.statuses ?? []));
    }
  }
  return out;
}

export const toE164 = (waId: string): string => `+${waId.replace(/\D/g, "")}`;
export const digits = (s: string): string => s.replace(/\D/g, "");

/** Normalises a raw message into the event the state machine uses. */
export function toInboundEvent(m: WaMessage): InboundEvent {
  const base = {
    wamid: m.id,
    from: toE164(m.from),
    at: m.timestamp ? new Date(Number(m.timestamp) * 1000) : new Date(),
    ...(m.context?.id ? { contextId: m.context.id } : {}),
  };
  const err = m.errors?.[0];
  if (err) return { ...base, type: "error", code: err.code ?? null, title: err.title };
  switch (m.type) {
    case "text":
      return { ...base, type: "text", text: m.text?.body ?? "" };
    case "interactive":
      return m.interactive?.button_reply
        ? {
            ...base,
            type: "button",
            id: m.interactive.button_reply.id,
            title: m.interactive.button_reply.title,
          }
        : { ...base, type: "other", raw: "interactive" };
    case "button": // quick-reply button of a template (the brief_ready template)
      return { ...base, type: "button", id: m.button?.payload ?? "", title: m.button?.text };
    case "audio":
      return m.audio
        ? { ...base, type: "audio", mediaId: m.audio.id, mime: m.audio.mime_type }
        : { ...base, type: "other", raw: "audio" };
    case "image":
      return m.image
        ? {
            ...base,
            type: "image",
            mediaId: m.image.id,
            mime: m.image.mime_type,
            caption: m.image.caption,
          }
        : { ...base, type: "other", raw: "image" };
    default:
      return { ...base, type: "other", raw: m.type };
  }
}
