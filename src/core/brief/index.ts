import type { Db } from "@/lib/db/service";

export interface BriefItem {
  postId: string;
  status: string;
  rank: number | null;
  occasion: { id: string; slug: string; name_hi: string; name_en: string } | null;
  revision: {
    id: string;
    n: number;
    headline: string | null;
    caption: string;
    lang: string;
    render_status: string;
    poster_paths: unknown;
  } | null;
}

/** FR3: the day's posts for a profile, highest rank first. Skipped posts are hidden (they live in History). */
export async function buildBrief(
  db: Db,
  profileId: string,
  localDate: string,
): Promise<BriefItem[]> {
  const { data: posts } = await db
    .from("posts")
    .select("id, status, rank, occasion_id, current_revision_id, created_at")
    .eq("profile_id", profileId)
    .eq("local_date", localDate)
    .neq("status", "skipped")
    .order("rank", { ascending: false, nullsFirst: false })
    .order("created_at");
  if (!posts?.length) return [];
  const occIds = posts.map((p) => p.occasion_id).filter((x): x is string => Boolean(x));
  const revIds = posts.map((p) => p.current_revision_id).filter((x): x is string => Boolean(x));
  const [{ data: occasions }, { data: revisions }] = await Promise.all([
    db.from("occasions").select("id, slug, name_hi, name_en").in("id", occIds),
    db
      .from("revisions")
      .select("id, n, headline, caption, lang, render_status, poster_paths")
      .in("id", revIds),
  ]);
  const occ = new Map((occasions ?? []).map((o) => [o.id, o]));
  const rev = new Map((revisions ?? []).map((r) => [r.id, r]));
  return posts.map((p) => ({
    postId: p.id,
    status: p.status,
    rank: p.rank,
    occasion: p.occasion_id ? (occ.get(p.occasion_id) ?? null) : null,
    revision: p.current_revision_id ? (rev.get(p.current_revision_id) ?? null) : null,
  }));
}
