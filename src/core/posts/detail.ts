import type { Db } from "@/lib/db/service";

/**
 * Everything the post screen needs. `db` is the caller's RLS-scoped client (isolation by the database);
 * `service` is used only to read the advisory compliance flags, which owners cannot read directly.
 */
export async function loadPostDetail(db: Db, service: Db, postId: string) {
  const { data: post } = await db
    .from("posts")
    .select("id, profile_id, kind, status, local_date, occasion_id, current_revision_id, rank")
    .eq("id", postId)
    .maybeSingle();
  if (!post) return null;
  const [{ data: revisions }, { data: exportsList }] = await Promise.all([
    db
      .from("revisions")
      .select(
        "id, n, headline, caption, lang, source, render_status, poster_paths, template_id, photo_id, label_ai_generated, created_at, parent_revision_id",
      )
      .eq("post_id", post.id)
      .order("n", { ascending: false }),
    db
      .from("export_events")
      .select("id, revision_id, kind, channel, ok, error, created_at")
      .eq("post_id", post.id)
      .order("created_at", { ascending: false })
      .limit(20),
  ]);
  const current = (revisions ?? []).find((r) => r.id === post.current_revision_id) ?? null;
  const [{ data: occasion }, { data: approvals }] = await Promise.all([
    post.occasion_id
      ? db
          .from("occasions")
          .select("id, slug, name_hi, name_en, category")
          .eq("id", post.occasion_id)
          .single()
      : Promise.resolve({ data: null }),
    current
      ? db
          .from("approvals")
          .select("id, channel, on_behalf, created_at")
          .eq("revision_id", current.id)
      : Promise.resolve({ data: [] }),
  ]);
  let flags: { type: string; excerpt: string; suggestion: string }[] = [];
  if (current) {
    const { data: ev } = await service
      .from("compliance_events")
      .select("details")
      .eq("revision_id", current.id)
      .eq("event", "ai_check")
      .order("id", { ascending: false })
      .limit(1);
    flags = ((ev?.[0]?.details as { flags?: typeof flags } | undefined)?.flags ??
      []) as typeof flags;
  }
  return {
    post,
    occasion,
    current,
    revisions: revisions ?? [],
    approvals: approvals ?? [],
    exports: exportsList ?? [],
    flags,
  };
}
