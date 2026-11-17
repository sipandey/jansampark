import { z } from "zod";

// WhatsApp Cloud API webhook payloads (Meta's documented shapes) and the normalised inbound event.

const contextSchema = z
  .object({ from: z.string().optional(), id: z.string().optional() })
  .passthrough();
const errorSchema = z
  .object({
    code: z.number().optional(),
    title: z.string().optional(),
    message: z.string().optional(),
  })
  .passthrough();

const messageSchema = z
  .object({
    from: z.string(),
    id: z.string(),
    timestamp: z.string().optional(),
    type: z.string(),
    context: contextSchema.optional(),
    errors: z.array(errorSchema).optional(),
    text: z.object({ body: z.string() }).optional(),
    interactive: z
      .object({
        type: z.string(),
        button_reply: z.object({ id: z.string(), title: z.string().optional() }).optional(),
        list_reply: z.object({ id: z.string(), title: z.string().optional() }).optional(),
      })
      .optional(),
    button: z.object({ payload: z.string().optional(), text: z.string().optional() }).optional(),
    audio: z
      .object({ id: z.string(), mime_type: z.string().optional(), voice: z.boolean().optional() })
      .optional(),
    image: z
      .object({
        id: z.string(),
        mime_type: z.string().optional(),
        sha256: z.string().optional(),
        caption: z.string().optional(),
      })
      .optional(),
  })
  .passthrough();

const statusSchema = z
  .object({
    id: z.string(),
    status: z.string(),
    timestamp: z.string().optional(),
    recipient_id: z.string().optional(),
    errors: z.array(errorSchema).optional(),
  })
  .passthrough();

export const webhookSchema = z.object({
  object: z.string().optional(),
  entry: z
    .array(
      z.object({
        id: z.string().optional(),
        changes: z.array(
          z.object({
            field: z.string().optional(),
            value: z
              .object({
                metadata: z
                  .object({ phone_number_id: z.string().optional() })
                  .passthrough()
                  .optional(),
                messages: z.array(messageSchema).optional(),
                statuses: z.array(statusSchema).optional(),
              })
              .passthrough(),
          }),
        ),
      }),
    )
    .default([]),
});

export type WaMessage = z.infer<typeof messageSchema>;
export type WaStatus = z.infer<typeof statusSchema>;

/** What the state machine reasons about. `from` is E.164 with a leading "+". */
export type InboundEvent = {
  wamid: string;
  from: string;
  at: Date;
  /** wamid of OUR message the user replied to / tapped a button on. */
  contextId?: string;
} & (
  | { type: "text"; text: string }
  | { type: "button"; id: string; title?: string }
  | { type: "audio"; mediaId: string; mime?: string }
  | { type: "image"; mediaId: string; mime?: string; caption?: string }
  | { type: "error"; code: number | null; title?: string }
  | { type: "other"; raw: string }
);

export type BriefOutbound =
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
