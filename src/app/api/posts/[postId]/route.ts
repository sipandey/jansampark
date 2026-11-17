import { loadPostDetail } from "@/core/posts/detail";
import { postAccess } from "@/lib/auth/access";
import { requireUser } from "@/lib/auth/session";
import { createServiceClient } from "@/lib/db/service";
import { handle, forbidden } from "@/lib/errors";

export const runtime = "nodejs";

// GET /api/posts/[postId] — post, current revision, revisions, approvals, exports, compliance flags (docs/04).
export async function GET(request: Request, { params }: { params: Promise<{ postId: string }> }) {
  return handle(async () => {
    const ctx = await requireUser(request);
    const { postId } = await params;
    const { role } = await postAccess(ctx, postId);
    const detail = await loadPostDetail(ctx.client, createServiceClient(), postId);
    if (!detail) throw forbidden();
    return Response.json({ ...detail, role });
  });
}
