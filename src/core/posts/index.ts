import type { Db } from "@/lib/db/service";
import { ConflictError } from "@/core/errors";
import { HttpError } from "@/lib/errors";

type PostStatus = "draft" | "approved" | "shared" | "skipped" | "published";

export interface HistoryItem {
  postId: string;
  status: PostStatus;
  localDate: string;
  occasion: { name_hi: string; name_en: string } | null;
  revisionId: string | null;
  /** Title for posts without an occasion (topic posts, recaps). */
  headline: string | null;
  captionStart: string | null;
  posterPaths: Record<string, string> | null;
}

export interface HistoryPage {
  items: HistoryItem[];
  nextCursor: string | null;
}

const encode = (date: string, id: string) => Buffer.from(`${date}|${id}`).toString("base64url");
const decode = (c: string): [string, string] | null => {
  const [d, i] = Buffer.from(c, "base64url").toString().split("|");
  return d && i && /^\d{4}-\d{2}-\d{2}$/.test(d) && /^[0-9a-f-]{36}$/.test(i) ? [d, i] : null;
};

/** FR8: newest first (by the day the post is for), keyset-paginated, optional status filter. */
export async function listHistory(
  db: Db,
  profileId: string,
  opts: { cursor?: string | null; status?: PostStatus | null; limit?: number } = {},
): Promise<HistoryPage> {
  const limit = Math.min(opts.limit ?? 20, 50);
  let q = db
    .from("posts")
    .select("id, status, local_date, occasion_id, current_revision_id")
    .eq("profile_id", profileId)
    .order("local_date", { ascending: false })
    .order("id", { ascending: false })
    .limit(limit + 1);
  if (opts.status) q = q.eq("status", opts.status);
  if (opts.cursor) {
    const c = decode(opts.cursor);
    if (!c) throw new HttpError(400, "bad_request", "Invalid cursor");
    q = q.or(`local_date.lt.${c[0]},and(local_date.eq.${c[0]},id.lt.${c[1]})`);
  }
  const { data: rows } = await q;
  const page = (rows ?? []).slice(0, limit);
  const occIds = page.map((p) => p.occasion_id).filter((x): x is string => Boolean(x));
  const revIds = page.map((p) => p.current_revision_id).filter((x): x is string => Boolean(x));
  const [{ data: occs }, { data: revs }] = await Promise.all([
    occIds.length
      ? db.from("occasions").select("id, name_hi, name_en").in("id", occIds)
      : Promise.resolve({ data: [] }),
    revIds.length
      ? db.from("revisions").select("id, poster_paths, headline, caption").in("id", revIds)
      : Promise.resolve({ data: [] }),
  ]);
  const occ = new Map((occs ?? []).map((o) => [o.id, o]));
  const rev = new Map((revs ?? []).map((r) => [r.id, r]));
  const last = page.at(-1);
  return {
    items: page.map((p) => ({
      postId: p.id,
      status: p.status,
      localDate: p.local_date,
      occasion: p.occasion_id ? (occ.get(p.occasion_id) ?? null) : null,
      revisionId: p.current_revision_id,
      headline: (p.current_revision_id ? rev.get(p.current_revision_id)?.headline : null) ?? null,
      captionStart:
        (p.current_revision_id ? rev.get(p.current_revision_id)?.caption : null)
          ?.split("\n")[0]
          ?.slice(0, 90) ?? null,
      posterPaths:
        (p.current_revision_id
          ? (rev.get(p.current_revision_id)?.poster_paths as Record<string, string> | null)
          : null) ?? null,
    })),
    nextCursor: (rows ?? []).length > limit && last ? encode(last.local_date, last.id) : null,
  };
}

/** Skip (not after sharing) and un-skip back to draft (docs/03 status rules). Approval is re-checked by the DB. */
export async function setSkipped(db: Db, postId: string, skip: boolean): Promise<PostStatus> {
  const { data: post } = await db.from("posts").select("id, status").eq("id", postId).maybeSingle();
  if (!post) throw new HttpError(404, "not_found", "Post not found");
  if (skip) {
    if (post.status === "skipped") return "skipped";
    if (post.status === "shared" || post.status === "published")
      throw new ConflictError("already_shared", "A shared post cannot be skipped");
    const { error } = await db
      .from("posts")
      .update({ status: "skipped" })
      .eq("id", postId)
      .in("status", ["draft", "approved"]);
    if (error) throw new Error(error.message);
    return "skipped";
  }
  if (post.status !== "skipped") return post.status as PostStatus;
  const { error } = await db
    .from("posts")
    .update({ status: "draft" })
    .eq("id", postId)
    .eq("status", "skipped");
  if (error) {
    if (/not verified/.test(error.message))
      throw new ConflictError("occasion_not_verified", "This occasion is on hold");
    throw new Error(error.message);
  }
  return "draft";
}
