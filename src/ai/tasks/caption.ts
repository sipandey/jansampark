import { z } from "zod";
import type { AiClient } from "../client";

// AI caption rewrite in the profile's style (docs/06). Only when style rewrite is enabled for the profile;
// the default path is reviewed template captions. Uses only the provided verified facts.
export const CAPTION_PROMPT_VERSION = "caption-v2";

export const captionOutput = z.object({
  headline: z.string().min(1).max(40),
  caption: z.string().min(1).max(600),
  lang: z.enum(["hi", "en"]),
  hashtags: z.array(z.string()).max(3),
});
export type CaptionOutput = z.infer<typeof captionOutput>;

const SYSTEM = `Rewrite a reviewed greeting in the representative's own style. Use ONLY the facts provided.
No political claims, promises, attacks, party slogans or references to opponents. Respectful tone matching the
given tone; no emojis for solemn occasions. Headline at most 40 characters, caption at most 600. JSON only.
The headline is printed large on the poster, directly under the occasion name and a greeting line ("... की हार्दिक
शुभकामनाएं" / "Warm wishes to all"), so it must NOT repeat the occasion name or the greeting. Write one warm,
specific line (3 to 7 words) about what the day means, e.g. "प्रेम और शांति का पर्व", "A festival of love and peace".
No quotation marks, no hashtags, no emojis in the headline.`;

export function rewriteWithAi(
  client: AiClient,
  input: {
    profileId: string;
    base: { headline: string; caption: string };
    style: unknown;
    facts: unknown;
    tone: string;
    lang: "hi" | "en";
  },
) {
  return client.runTask({
    task: "caption",
    profileId: input.profileId,
    tier: "text",
    system: `${SYSTEM}\n(prompt ${CAPTION_PROMPT_VERSION})`,
    input: {
      base: input.base,
      style_profile: input.style,
      verified_facts: input.facts,
      tone: input.tone,
      lang: input.lang,
    },
    schema: captionOutput,
    maxOutputTokens: 500,
  });
}
