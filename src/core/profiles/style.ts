import type { AiClient } from "@/ai/client";
import { learnStyle, STYLE_PROMPT_VERSION } from "@/ai/tasks/style";
import type { Db } from "@/lib/db/service";
import type { Json } from "@/lib/db/types";

export const MAX_SAMPLES = 20;
export const MAX_SAMPLE_CHARS = 2000;

export const samplesOf = (styleProfile: unknown): string[] => {
  const s = (styleProfile as { samples?: unknown } | null)?.samples;
  return Array.isArray(s) ? s.filter((x): x is string => typeof x === "string") : [];
};

/**
 * AI5 (docs/06): learn the representative's style from pasted samples and the last 20 edits they made (before/after).
 * Writes the result next to the raw samples in `profiles.style_profile`; never touches the `rewrite` switch.
 */
export async function refreshStyle(
  deps: { db: Db; ai: AiClient | null },
  profileId: string,
): Promise<"updated" | "skipped"> {
  const { db, ai } = deps;
  const { data: profile } = await db
    .from("profiles")
    .select("id, style_profile")
    .eq("id", profileId)
    .maybeSingle();
  if (!profile) return "skipped";
  const samples = samplesOf(profile.style_profile);

  const { data: posts } = await db.from("posts").select("id").eq("profile_id", profileId);
  let edits: { before: string; after: string }[] = [];
  if (posts?.length) {
    const { data: revs } = await db
      .from("revisions")
      .select("caption, parent_revision_id, created_at")
      .in(
        "post_id",
        posts.map((p) => p.id),
      )
      .eq("source", "user")
      .not("parent_revision_id", "is", null)
      .order("created_at", { ascending: false })
      .limit(20);
    const parents = revs?.length
      ? ((
          await db
            .from("revisions")
            .select("id, caption")
            .in(
              "id",
              revs.map((r) => r.parent_revision_id!),
            )
        ).data ?? [])
      : [];
    const byId = new Map(parents.map((p) => [p.id, p.caption]));
    edits = (revs ?? [])
      .map((r) => ({ before: byId.get(r.parent_revision_id!) ?? "", after: r.caption }))
      .filter((e) => e.before && e.before !== e.after);
  }
  if (!ai || (!samples.length && !edits.length)) return "skipped";

  const res = await learnStyle(ai, { profileId, samples, edits });
  if (!res.ok) return "skipped";
  const next = {
    ...(profile.style_profile as Record<string, unknown>),
    ...res.data,
    samples,
    updated_at: new Date().toISOString(),
    model: res.model,
    prompt_version: STYLE_PROMPT_VERSION,
  };
  await db
    .from("profiles")
    .update({ style_profile: next as unknown as NonNullable<Json> })
    .eq("id", profileId);
  return "updated";
}
