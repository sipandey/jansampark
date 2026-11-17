import { z } from "zod";
import type { AiClient } from "../client";

// AI - custom post text for a topic the owner typed (D-024). Same guardrails as every caption: only the facts given,
// no political claims, promises, attacks or slogans, no invented names, numbers or quotes.
export const CUSTOM_PROMPT_VERSION = "custom-v1";

export const customOutput = z.object({
  headline: z.string().min(1).max(40),
  caption: z.string().min(1).max(600),
  scene_prompt: z.string().min(1).max(400),
});
export type CustomOutput = z.infer<typeof customOutput>;

const SYSTEM = `You write one social-media post for an Indian public representative about a topic they give you, in the requested
language and their style. Headline at most 40 characters; caption at most 600 characters, ending with their name.
Use ONLY facts in the topic: never invent names, dates, numbers, quotes, places, schemes or promises, and add no political
claims, attacks, party slogans or voter appeals. Greetings and thanks are fine. Also give scene_prompt: an English description (at most 60 words)
of an abstract background illustration that suits the topic and tone (colours, motifs, decoration, light). The scene must
contain NO people, faces, hands, text, letters or logos. Reply with JSON only.`;

export function customWithAi(
  client: AiClient,
  input: {
    profileId: string;
    topic: string;
    lang: "hi" | "en";
    name: string;
    designation: string;
    style: unknown;
    tone: string;
  },
) {
  return client.runTask({
    task: "custom",
    profileId: input.profileId,
    tier: "text",
    system: `${SYSTEM}\n(prompt ${CUSTOM_PROMPT_VERSION})`,
    input: {
      topic: input.topic,
      language: input.lang,
      representative: { name: input.name, designation: input.designation },
      style_profile: input.style,
      tone: input.tone,
    },
    schema: customOutput,
    maxOutputTokens: 600,
  });
}
