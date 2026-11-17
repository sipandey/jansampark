import { z } from "zod";
import type { AiClient } from "../client";

// AI3 - event recap selection and copy (docs/06). Sees up to 30 thumbnails at 512 px with their ids; code validates that
// every id it returns was actually offered, so the model cannot add photos.
export const RECAP_PROMPT_VERSION = "recap-v1";

export const recapOutput = z.object({
  selected: z.array(z.string().uuid()).min(1).max(5),
  cover: z.string().uuid(),
  caption: z.string().min(1).max(600),
  press_note: z.string().max(1600),
});
export type RecapOutput = z.infer<typeof recapOutput>;

const SYSTEM = `You build an event recap for a public representative from photos of an event. Choose the 3 to 5 best, most varied,
sharpest photos (ids from the list), the best cover, a short social-media caption (at most 600 characters) and a press note of
120 to 200 words in a factual third-person voice. Use ONLY the event title and notes provided: never invent names, numbers,
quotes, places or claims, and never name people. Reply with JSON only.`;

export function recapWithAi(
  client: AiClient,
  input: {
    profileId: string;
    title: string | null;
    lang: "hi" | "en";
    profile: { designation: string; constituency: string };
    photos: { id: string; base64: string; tags: unknown }[];
  },
) {
  return client.runTask({
    task: "recap",
    profileId: input.profileId,
    tier: "text",
    system: `${SYSTEM}\n(prompt ${RECAP_PROMPT_VERSION})`,
    input: {
      title: input.title,
      language: input.lang,
      representative: input.profile,
      photo_ids_in_order: input.photos.map((p) => ({ id: p.id, tags: p.tags })),
    },
    schema: recapOutput,
    maxOutputTokens: 900,
    media: input.photos.map((p) => ({ mime: "image/jpeg", base64: p.base64 })),
  });
}
