import type { Db } from "@/lib/db/service";
import { ConflictError, ForbiddenError, StaleRevisionError } from "@/core/errors";
import { HttpError } from "@/lib/errors";

export type Channel = "pwa" | "whatsapp" | "console" | "system";

export interface ApproveInput {
  revisionId: string;
  userId: string;
  channel: Channel;
  onBehalf: boolean;
}

/**
 * The ONE approval path (CH4): PWA, WhatsApp and console all call this. Nothing is shared or published
 * without an approval row on the exact current revision (CLAUDE.md hard rule); the database enforces the
 * same rule in triggers. Re-approving an already approved revision is a no-op.
 */
export async function approveRevision(
  db: Db,
  input: ApproveInput,
): Promise<{ postId: string; status: "approved"; alreadyApproved: boolean }> {
  const { data: rev } = await db
    .from("revisions")
    .select("id, post_id, render_status")
    .eq("id", input.revisionId)
    .maybeSingle();
  if (!rev) throw new HttpError(404, "not_found", "Revision not found");
  const { data: post } = await db
    .from("posts")
    .select("id, profile_id, status, current_revision_id")
    .eq("id", rev.post_id)
    .single();
  if (!post) throw new HttpError(404, "not_found", "Post not found");

  // Same rule as RLS `can_approve`: owner, approver, or an editor with delegated approval.
  const { data: allowed } = await db.rpc("can_approve_as", {
    p_user: input.userId,
    p_profile: post.profile_id,
  });
  if (!allowed) throw new ForbiddenError();

  if (post.current_revision_id !== rev.id)
    throw new StaleRevisionError("This version is out of date");
  if (post.status === "skipped") throw new ConflictError("post_skipped", "This post was skipped");
  if (rev.render_status !== "done")
    throw new ConflictError("not_ready", "The poster is not ready yet");

  // FR12: in election mode an `attack` / `political_claim` flag needs a consultant (org editor or admin) to approve.
  const { data: ai } = await db
    .from("compliance_events")
    .select("details")
    .eq("revision_id", rev.id)
    .eq("event", "ai_check")
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle();
  const checked = (ai?.details ?? {}) as { election_mode?: boolean; flags?: { type: string }[] };
  const gated =
    checked.election_mode === true &&
    (checked.flags ?? []).some((f) => f.type === "attack" || f.type === "political_claim");
  if (gated) {
    const { data: prof } = await db
      .from("profiles")
      .select("org_id")
      .eq("id", post.profile_id)
      .single();
    const { data: staff } = prof
      ? await db
          .from("org_members")
          .select("role")
          .eq("org_id", prof.org_id)
          .eq("user_id", input.userId)
          .in("role", ["org_admin", "editor"])
          .maybeSingle()
      : { data: null };
    if (!staff) {
      await db.from("compliance_events").insert({
        revision_id: rev.id,
        event: "election_gate",
        details: { user_id: input.userId, channel: input.channel, blocked: true },
      });
      throw new ConflictError(
        "election_review_required",
        "In election mode this post needs your consultant's review before approval",
      );
    }
  }

  // Anyone who is not the profile's owner is approving on the owner's behalf.
  const { data: ownerRow } = await db
    .from("profile_members")
    .select("user_id")
    .eq("profile_id", post.profile_id)
    .eq("user_id", input.userId)
    .eq("role", "owner")
    .maybeSingle();
  const onBehalf = input.onBehalf || !ownerRow;

  const { error } = await db.from("approvals").insert({
    revision_id: rev.id,
    user_id: input.userId,
    channel: input.channel,
    on_behalf: onBehalf,
  });
  const duplicate = error?.code === "23505";
  if (error && !duplicate) {
    if (/stale/i.test(error.message)) throw new StaleRevisionError();
    throw new Error(`approve: ${error.message}`);
  }

  if (post.status !== "approved" && post.status !== "shared") {
    const { error: upErr } = await db
      .from("posts")
      .update({ status: "approved" })
      .eq("id", post.id)
      .eq("current_revision_id", rev.id);
    if (upErr) throw new Error(`approve: ${upErr.message}`);
  }
  if (!duplicate) {
    await db.from("compliance_events").insert({
      revision_id: rev.id,
      event: "approved",
      details: { user_id: input.userId, channel: input.channel, on_behalf: onBehalf },
    });
  }
  return { postId: post.id, status: "approved", alreadyApproved: duplicate };
}
