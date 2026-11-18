import { z } from "zod";
import type { AiClient } from "../client";

// AI2 - interpret a change request (typed or transcribed) into ALLOWED actions (docs/06). The model only proposes;
// code validates every action and applies at most one new revision. It never writes to the database.
export const INTERPRET_PROMPT_VERSION = "interpret-v1";

export const interpretOutput = z.object({
  actions: z
    .array(
      z.discriminatedUnion("type", [
        z.object({
          type: z.literal("rewrite_caption"),
          headline: z.string().max(80).optional(),
          caption: z.string().min(1).max(1200),
        }),
        z.object({ type: z.literal("swap_photo"), photoId: z.string().uuid() }),
        z.object({ type: z.literal("swap_template"), templateId: z.string().min(1).max(80) }),
        z.object({ type: z.literal("skip_post") }),
        z.object({ type: z.literal("clarify"), question: z.string().min(1).max(300) }),
      ]),
    )
    .max(6),
  summary_hi: z.string().max(200),
});
export type InterpretOutput = z.infer<typeof interpretOutput>;
export type InterpretAction = InterpretOutput["actions"][number];

const SYSTEM = `You help an Indian public representative change a social-media post draft. You receive the current headline and
caption, a request in Hindi, English or Hinglish, the representative's style profile, the allowed templates and the approved
photos (with descriptive tags). Reply with JSON: a list of actions and a one-line summary of what you changed, in the language of the current caption (Hindi or English).
Allowed actions: rewrite_caption (new headline of at most 40 characters and new caption of at most 600 characters, same
language as the current caption), swap_photo (an approvedPhotoId from the list), swap_template (an id from the allowed
templates), skip_post (only if the person clearly asks to drop the post), clarify (a short question when the request is
unclear). Use only facts already in the draft or the request: no political claims, promises, attacks, party slogans, new
numbers or quotes, and never invent names. No emojis for solemn occasions. Only use ids you are given.`;

export function interpretWithAi(
  client: AiClient,
  input: {
    profileId: string;
    request: string;
    current: {
      headline: string | null;
      caption: string;
      lang: string;
      templateId: string;
      photoTags: unknown;
    };
    style: unknown;
    tone: string;
    templates: { id: string; tone: string }[];
    photos: { id: string; tags: unknown }[];
  },
) {
  return client.runTask({
    task: "interpret",
    profileId: input.profileId,
    tier: "text",
    system: `${SYSTEM}\n(prompt ${INTERPRET_PROMPT_VERSION})`,
    input: {
      request: input.request,
      current: input.current,
      style_profile: input.style,
      occasion_tone: input.tone,
      allowed_templates: input.templates,
      approved_photos: input.photos,
    },
    schema: interpretOutput,
    maxOutputTokens: 700,
  });
}
