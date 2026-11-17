import { z } from "zod";
import type { AiClient } from "../client";

// AI9 - compliance check on the final headline + caption (docs/06). Advisory in Phase 1.
export const COMPLIANCE_PROMPT_VERSION = "compliance-v1";

export const complianceOutput = z.object({
  ok: z.boolean(),
  flags: z.array(
    z.object({
      type: z.enum([
        "unverified_fact",
        "political_claim",
        "promise",
        "attack",
        "sensitive",
        "other",
      ]),
      excerpt: z.string().max(300),
      suggestion: z.string().max(300),
    }),
  ),
});
export type ComplianceOutput = z.infer<typeof complianceOutput>;

const SYSTEM = `You check a social-media post (headline and caption) for an Indian public representative.
Flag: unverified factual claims, political claims, promises, attacks on people or parties, and sensitive content
(religion, caste, community targeting). Greetings and condolences without such content are fine (ok=true, flags=[]).
Quote the problematic excerpt and suggest a safer wording. Reply with JSON only.`;

export function checkWithAi(
  client: AiClient,
  input: {
    profileId: string;
    headline: string;
    caption: string;
    category: string;
    electionMode: boolean;
  },
) {
  return client.runTask({
    task: "compliance",
    profileId: input.profileId,
    tier: "lite",
    system: `${SYSTEM}\n(prompt ${COMPLIANCE_PROMPT_VERSION})`,
    input: {
      headline: input.headline,
      caption: input.caption,
      occasion_category: input.category,
      election_mode: input.electionMode,
    },
    schema: complianceOutput,
    maxOutputTokens: 400,
  });
}
