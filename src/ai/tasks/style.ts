import { z } from "zod";
import type { AiClient } from "../client";

// AI5 - learned style profile (docs/06): from pasted past posts and the owner's last edits (before/after).
export const STYLE_PROMPT_VERSION = "style-v1";

export const styleOutput = z.object({
  formality: z.enum(["formal", "warm", "casual"]),
  script: z.enum(["devanagari", "roman", "mixed"]),
  uses_honorifics: z.boolean(),
  signature_phrases: z.array(z.string().max(80)).max(10),
  avoid: z.array(z.string().max(80)).max(10),
  avg_caption_chars: z.number().int().min(0).max(2000),
  emoji_level: z.enum(["none", "light", "medium"]),
});
export type StyleOutput = z.infer<typeof styleOutput>;

const SYSTEM = `You summarise how a public representative writes social-media posts. From the samples and the edits
(before/after) infer formality, script, honorifics, recurring phrases, things to avoid, typical length and emoji use.
Describe style only: do not copy personal data and do not add claims. Reply with JSON only.`;

export function learnStyle(
  client: AiClient,
  input: { profileId: string; samples: string[]; edits: { before: string; after: string }[] },
) {
  return client.runTask({
    task: "style",
    profileId: input.profileId,
    tier: "text",
    system: `${SYSTEM}\n(prompt ${STYLE_PROMPT_VERSION})`,
    input: { samples: input.samples, edits: input.edits },
    schema: styleOutput,
    maxOutputTokens: 400,
  });
}
