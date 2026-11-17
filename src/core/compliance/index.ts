import type { AiClient } from "@/ai/client";
import { checkWithAi, COMPLIANCE_PROMPT_VERSION } from "@/ai/tasks/compliance";
import type { Db } from "@/lib/db/service";
import type { Json } from "@/lib/db/types";

/**
 * AI9 compliance check on a revision (docs/06). Advisory in Phase 1: the result is a `compliance_events`
 * row the approver sees. Idempotent (one `ai_check` event per revision); when AI is unavailable or the
 * profile is over budget a `skipped` event is written instead, so nothing retries in a loop.
 * FR12: in election mode `attack` / `political_claim` flags require an editor to approve (enforced in core/approvals).
 */
export async function runComplianceCheck(
  deps: { db: Db; ai: AiClient | null },
  revisionId: string,
): Promise<"checked" | "skipped" | "exists"> {
  const { db, ai } = deps;
  const { data: prior } = await db
    .from("compliance_events")
    .select("id")
    .eq("revision_id", revisionId)
    .eq("event", "ai_check")
    .limit(1);
  if (prior?.length) return "exists";

  const { data: rev } = await db
    .from("revisions")
    .select("id, post_id, headline, caption")
    .eq("id", revisionId)
    .maybeSingle();
  if (!rev) throw new Error("revision not found");
  const { data: post } = await db
    .from("posts")
    .select("profile_id, occasion_id, local_date")
    .eq("id", rev.post_id)
    .single();
  const { data: profile } = await db
    .from("profiles")
    .select("election_mode_from, election_mode_to")
    .eq("id", post!.profile_id)
    .single();
  const { data: occ } = post!.occasion_id
    ? await db.from("occasions").select("category").eq("id", post!.occasion_id).single()
    : { data: null };

  const record = (details: Record<string, unknown>) =>
    db.from("compliance_events").insert({
      revision_id: revisionId,
      event: "ai_check",
      details: details as NonNullable<Json>,
    });

  if (!ai) {
    await record({ skipped: "no_ai", prompt_version: COMPLIANCE_PROMPT_VERSION });
    return "skipped";
  }
  const election = Boolean(
    profile?.election_mode_from &&
    profile?.election_mode_to &&
    profile.election_mode_from <= post!.local_date &&
    post!.local_date <= profile.election_mode_to,
  );
  const res = await checkWithAi(ai, {
    profileId: post!.profile_id,
    headline: rev.headline ?? "",
    caption: rev.caption,
    category: occ?.category ?? "other",
    electionMode: election,
  });
  if (!res.ok) {
    await record({ skipped: res.reason, prompt_version: COMPLIANCE_PROMPT_VERSION });
    return "skipped";
  }
  await record({
    ok: res.data.ok,
    flags: res.data.flags,
    model: res.model,
    prompt_version: COMPLIANCE_PROMPT_VERSION,
    election_mode: election,
  });
  return "checked";
}
