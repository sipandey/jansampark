import { z } from "zod";
import type { AiClient } from "../client";

// AI1 - rank occasions for a profile's brief (docs/06). One batched call per profile, lite model.
export const RANK_PROMPT_VERSION = "rank-v1";

export const rankOutput = z.object({
  items: z.array(
    z.object({
      occasionId: z.string().uuid(),
      score: z.number().min(0).max(1),
      include: z.boolean(),
      reason: z.string().max(300),
    }),
  ),
});
export type RankOutput = z.infer<typeof rankOutput>;

export interface RankCandidate {
  id: string;
  name: string;
  category: string;
  scope_state_codes: string[] | null;
  scope_region_ids: string[] | null;
  tone: string;
  days_until: number;
}

export interface RankProfileBasics {
  designation: string;
  constituency: string;
  regions: string[];
  languages: string[];
  categories: string[];
}

const SYSTEM = `You rank occasions for an Indian public representative's morning social-media brief.
Rules: local events and condolences rank above national days, which rank above generic festivals. Exclude (include=false)
occasions outside the representative's scope. Never invent occasions: only use the occasionIds you are given.
Score from 0 to 1. Reply with JSON only. Keep each reason to one short English sentence.`;

export async function rankWithAi(
  client: AiClient,
  input: {
    profileId: string;
    profile: RankProfileBasics;
    candidates: RankCandidate[];
    recent: { kind: string; status: string }[];
  },
) {
  return client.runTask({
    task: "rank",
    profileId: input.profileId,
    tier: "lite",
    system: `${SYSTEM}\n(prompt ${RANK_PROMPT_VERSION})`,
    input: { profile: input.profile, candidates: input.candidates, recent_posts_30d: input.recent },
    schema: rankOutput,
    maxOutputTokens: 120 * Math.max(1, input.candidates.length),
  });
}
