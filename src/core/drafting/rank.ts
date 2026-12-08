import {
  rankWithAi,
  RANK_PROMPT_VERSION,
  type RankCandidate,
  type RankProfileBasics,
} from "@/ai/tasks/rank";
import type { AiClient } from "@/ai/client";

// AI1 with deterministic fallback (docs/06): the brief never depends on the model being available.

export const CATEGORY_WEIGHTS: Record<string, number> = {
  local: 1.0,
  condolence: 0.95,
  congratulation: 0.9, // not in docs/06; placed between condolence and national (D-018)
  national: 0.8,
  festival: 0.7,
  vrat: 0.65, // D-032: tithi observances rank just under festivals
  commemoration: 0.6,
};
export const BRIEF_CAP = 5;

export interface Ranked {
  occasionId: string;
  score: number;
  include: boolean;
  reason: string;
  via: "ai" | "fallback";
}

export function fallbackRank(candidates: readonly RankCandidate[]): Ranked[] {
  return candidates
    .map((c) => ({
      occasionId: c.id,
      score: CATEGORY_WEIGHTS[c.category] ?? 0.5,
      include: true,
      reason: `category weight (${c.category})`,
      via: "fallback" as const,
    }))
    .sort((a, b) => b.score - a.score || a.occasionId.localeCompare(b.occasionId));
}

export async function rankCandidates(input: {
  ai: AiClient | null;
  profileId: string;
  profile: RankProfileBasics;
  candidates: RankCandidate[];
  recent: { kind: string; status: string }[];
}): Promise<{
  ranked: Ranked[];
  source: "ai" | "fallback";
  promptVersion?: string;
  reason?: string;
}> {
  const fallback = fallbackRank(input.candidates);
  // Ranking a single occasion is pointless; skip the paid call.
  if (!input.ai || input.candidates.length < 2)
    return {
      ranked: fallback,
      source: "fallback",
      reason: input.ai ? "single candidate" : "no ai",
    };

  const res = await rankWithAi(input.ai, input);
  if (!res.ok) return { ranked: fallback, source: "fallback", reason: res.reason };

  const known = new Map(fallback.map((f) => [f.occasionId, f]));
  const fromAi = new Map<string, Ranked>();
  for (const item of res.data.items) {
    if (!known.has(item.occasionId)) continue; // never invent occasions
    if (!fromAi.has(item.occasionId)) fromAi.set(item.occasionId, { ...item, via: "ai" });
  }
  // Anything the model left out keeps its fallback score so no verified occasion silently disappears.
  const merged = fallback.map((f) => fromAi.get(f.occasionId) ?? f);
  merged.sort((a, b) => b.score - a.score || a.occasionId.localeCompare(b.occasionId));
  return { ranked: merged, source: "ai", promptVersion: RANK_PROMPT_VERSION };
}
