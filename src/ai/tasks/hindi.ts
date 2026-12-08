import { z } from "zod";
import type { AiClient } from "../client";

// D-034: the owner types their details once, in English (most people type Hindi words in Roman letters). This task
// writes the Hindi (Devanagari) version that goes on Hindi posters. Names and places are transliterated as they are
// pronounced (never translated); titles become the usual Hindi title. The owner can correct it in the Profile tab.
export const HINDI_PROMPT_VERSION = "hindi-v1";

const deva = z
  .string()
  .trim()
  .max(80)
  .refine((s) => s === "" || /[ऀ-ॿ]/.test(s), "must be written in Devanagari");
export const hindiOutput = z.object({ name: deva, designation: deva, area: deva });
export type HindiOutput = z.infer<typeof hindiOutput>;

const SYSTEM = `You write an Indian public representative's details in Hindi (Devanagari script) for a poster.
- name: transliterate the person's name exactly as it is pronounced (e.g. "Siddharth Pandey" -> "सिद्धार्थ पांडेय"). Never translate a name or add honorifics.
- designation: the title as Hindi speakers write it (e.g. "MP" -> "सांसद", "MLA" -> "विधायक", "Councillor" -> "पार्षद"). Keep party or office words that are names as transliterations.
- area: the place name as it is commonly written in Hindi (e.g. "Bikaner" -> "बीकानेर"). Keep words such as "Lok Sabha" or "ward 12" in their usual Hindi form.
The input may already be Hinglish (Hindi words in Roman letters): write the Hindi words in Devanagari.
An empty input field gives an empty string. Reply with JSON only.`;

export function toHindi(
  client: Pick<AiClient, "runTask">,
  input: { profileId: string; name: string; designation: string; area: string },
) {
  return client.runTask({
    task: "hindi",
    profileId: input.profileId,
    tier: "lite",
    system: `${SYSTEM}\n(prompt ${HINDI_PROMPT_VERSION})`,
    input: { name: input.name, designation: input.designation, area: input.area },
    schema: hindiOutput,
    maxOutputTokens: 200,
  });
}
