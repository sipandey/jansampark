import { z } from "zod";
import { requireProfileRole, type AuthContext, type ProfileRole } from "@/lib/auth/session";
import { forbidden, HttpError } from "@/lib/errors";

const uuid = z.string().uuid();

/**
 * Resolve a post through the CALLER's RLS-scoped client, then check the role (docs/04: "403 is also used for
 * not found on another profile's resources"). Anything the caller cannot see is a plain 403 (AC1).
 */
export async function postAccess(ctx: AuthContext, postId: string, ...roles: ProfileRole[]) {
  if (!uuid.safeParse(postId).success) throw new HttpError(400, "bad_request", "Invalid id");
  const { data: post } = await ctx.client
    .from("posts")
    .select("id, profile_id, status, current_revision_id, local_date")
    .eq("id", postId)
    .maybeSingle();
  if (!post) throw forbidden();
  const role = await requireProfileRole(ctx, post.profile_id, ...roles);
  return { post, role };
}

export async function revisionAccess(
  ctx: AuthContext,
  revisionId: string,
  ...roles: ProfileRole[]
) {
  if (!uuid.safeParse(revisionId).success) throw new HttpError(400, "bad_request", "Invalid id");
  const { data: rev } = await ctx.client
    .from("revisions")
    .select("id, post_id, lang, render_status, poster_paths")
    .eq("id", revisionId)
    .maybeSingle();
  if (!rev) throw forbidden();
  const { post, role } = await postAccess(ctx, rev.post_id, ...roles);
  return { revision: rev, post, role };
}
