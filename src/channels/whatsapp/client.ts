import { z } from "zod";
import type { WaHttp } from "./http";

// Cloud API request builders. Button titles <= 20 chars, body <= 1024, at most 3 buttons (docs/05).

export const BODY_MAX = 1024;
export const BUTTON_TITLE_MAX = 20;

export const truncate = (s: string, max: number): string =>
  [...s].length <= max ? s : `${[...s].slice(0, max - 1).join("")}…`;

export type OutboundPayload =
  | { kind: "text"; body: string }
  | { kind: "image"; mediaId: string; caption?: string }
  | {
      kind: "buttons";
      header?: { mediaId: string };
      body: string;
      footer?: string;
      buttons: { id: string; title: string }[];
    }
  | { kind: "template"; name: string; lang: string; bodyParams: string[] };

/** The JSON body of POST /{phone-number-id}/messages (without the `to`). */
export function buildMessage(p: OutboundPayload): Record<string, unknown> {
  switch (p.kind) {
    case "text":
      return { type: "text", text: { body: truncate(p.body, 4096), preview_url: false } };
    case "image":
      return {
        type: "image",
        image: { id: p.mediaId, ...(p.caption ? { caption: truncate(p.caption, BODY_MAX) } : {}) },
      };
    case "buttons": {
      if (p.buttons.length < 1 || p.buttons.length > 3)
        throw new Error("interactive messages need 1-3 buttons");
      return {
        type: "interactive",
        interactive: {
          type: "button",
          ...(p.header ? { header: { type: "image", image: { id: p.header.mediaId } } } : {}),
          body: { text: truncate(p.body, BODY_MAX) },
          ...(p.footer ? { footer: { text: truncate(p.footer, 60) } } : {}),
          action: {
            buttons: p.buttons.map((b) => ({
              type: "reply",
              reply: { id: b.id, title: truncate(b.title, BUTTON_TITLE_MAX) },
            })),
          },
        },
      };
    }
    case "template":
      return {
        type: "template",
        template: {
          name: p.name,
          language: { code: p.lang },
          components: p.bodyParams.length
            ? [{ type: "body", parameters: p.bodyParams.map((text) => ({ type: "text", text })) }]
            : [],
        },
      };
  }
}

const sendResponse = z.object({ messages: z.array(z.object({ id: z.string() })).min(1) });
const mediaResponse = z.object({ id: z.string() });
const mediaUrlResponse = z.object({ url: z.string().url(), mime_type: z.string().optional() });

export class WaClient {
  constructor(
    private http: WaHttp,
    private phoneNumberId: string,
  ) {}

  /** Returns the wamid of the sent message. */
  async send(to: string, payload: OutboundPayload): Promise<string> {
    const res = await this.http.json("POST", `${this.phoneNumberId}/messages`, {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: to.replace(/\D/g, ""),
      ...buildMessage(payload),
    });
    return sendResponse.parse(res).messages[0]!.id;
  }

  /** Upload an image and send it by media id (never expose signed storage URLs to Meta). */
  async uploadMedia(data: Buffer, mime: string, name: string): Promise<string> {
    const res = await this.http.upload(
      `${this.phoneNumberId}/media`,
      { messaging_product: "whatsapp", type: mime },
      { name, type: mime, data },
    );
    return mediaResponse.parse(res).id;
  }

  /** Inbound media: GET /{media-id} -> url, then an authenticated GET of the url. */
  async downloadMedia(mediaId: string): Promise<{ data: Buffer; mime: string | null }> {
    const meta = mediaUrlResponse.parse(await this.http.json("GET", mediaId));
    return { data: await this.http.download(meta.url), mime: meta.mime_type ?? null };
  }
}
