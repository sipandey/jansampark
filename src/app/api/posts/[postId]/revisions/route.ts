import { z } from "zod";
import { createRevision } from "@/core/drafting/revisions";
import { postAccess } from "@/lib/auth/access";
import { requireUser } from "@/lib/auth/session";
import { createServiceClient } from "@/lib/db/service";
import { handle, HttpError } from "@/lib/errors";
import { enqueueJob } from "@/jobs/queue";

export const runtime = "nodejs";

const body = z
  .object({
    baseRevisionId: z.string().uuid(),
    caption: z.string().trim().min(1).max(1000).optional(),
    headline: z.string().trim().max(120).nullable().optional(),
  })
  .refine((b) => b.caption !== undefined || b.headline !== undefined, "nothing to change");

// POST /api/posts/[postId]/revisions — direct edit (FR6). Caption-only edits reuse the poster files and queue no
// render; a headline change queues one. 409 if `baseRevisionId` is not the current revision.
export async function POST(request: Request, { params }: { params: Promise<{ postId: string }> }) {
  return handle(async () => {
    const ctx = await requireUser(request);
    const { postId } = await params;
    await postAccess(ctx, postId, "owner", "editor");
    const parsed = body.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "bad_request", parsed.error.issues[0]?.message);
    const svc = createServiceClient();
    const revision = await createRevision(
      { db: svc, enqueue: (j) => enqueueJob(svc, j) },
      {
        postId,
        baseRevisionId: parsed.data.baseRevisionId,
        changes: { caption: parsed.data.caption, headline: parsed.data.headline },
        source: "user",
        userId: ctx.user.id,
      },
    );
    return Response.json({ revision }, { status: 201 });
  });
}
