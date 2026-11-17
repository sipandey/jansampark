import { z } from "zod";
import type { AiClient } from "../client";

// AI4 - tag a photo (docs/06). Describes attire, setting, mood and quality only. The model is NEVER asked who is
// in a photo (D-010): photos are trusted because an editor or the owner approved them for that profile.
export const TAG_PROMPT_VERSION = "tag-v1";

export const tagOutput = z.object({
  people_count: z.number().int().min(0).max(100),
  subject_is_prominent: z.boolean(),
  attire: z.enum(["traditional", "formal", "casual", "unknown"]),
  setting: z.enum(["indoor", "outdoor", "stage", "office", "field", "unknown"]),
  event_type: z.enum([
    "meeting",
    "rally",
    "inauguration",
    "festival",
    "visit",
    "portrait",
    "other",
  ]),
  mood: z.enum(["celebratory", "solemn", "neutral"]),
  quality: z.number().min(0).max(1),
  issues: z.array(z.enum(["blurry", "dark", "cropped_face"])).max(3),
});
export type TagOutput = z.infer<typeof tagOutput>;

const SYSTEM = `You describe a photo for a social-media poster tool. Describe only visible, non-identifying attributes:
how many people, whether the main subject is prominent, clothing style, setting, event type, mood, technical quality
(0 to 1) and issues (blurry, dark, cropped_face). NEVER identify or name anyone and never guess who a person is.
Reply with JSON only.`;

export function tagWithAi(client: AiClient, input: { profileId: string; jpegBase64: string }) {
  return client.runTask({
    task: "tag",
    profileId: input.profileId,
    tier: "lite",
    system: `${SYSTEM}\n(prompt ${TAG_PROMPT_VERSION})`,
    input: { task: "tag this photo" },
    schema: tagOutput,
    maxOutputTokens: 200,
    media: [{ mime: "image/jpeg", base64: input.jpegBase64 }],
  });
}
