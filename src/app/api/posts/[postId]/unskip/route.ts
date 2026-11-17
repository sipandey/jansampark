import { setSkipped } from "@/core/posts";
import { postAccess } from "@/lib/auth/access";
import { requireUser } from "@/lib/auth/session";
import { createServiceClient } from "@/lib/db/service";
import { handle } from "@/lib/errors";

export const runtime = "nodejs";

// POST /api/posts/[postId]/unskip — owner or editor (docs/03: skipped only by explicit user action, undoable).
export async function POST(request: Request, { params }: { params: Promise<{ postId: string }> }) {
  return handle(async () => {
    const ctx = await requireUser(request);
    const { postId } = await params;
    await postAccess(ctx, postId, "owner", "editor", "approver");
    const status = await setSkipped(createServiceClient(), postId, false);
    return Response.json({ status });
  });
}
