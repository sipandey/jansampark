import { z } from "zod";
import { recordExport } from "@/core/exports";
import { postAccess } from "@/lib/auth/access";
import { requireUser } from "@/lib/auth/session";
import { createServiceClient } from "@/lib/db/service";
import { handle, HttpError } from "@/lib/errors";

export const runtime = "nodejs";

const body = z.object({
  revisionId: z.string().uuid(),
  kind: z.enum(["share_sheet", "download", "copy_caption", "user_marked_shared"]),
  ok: z.boolean(),
  error: z.string().max(200).nullable().optional(),
  clientEventId: z.string().uuid(),
});

// POST /api/posts/[postId]/exports — FR7 / AC3. A retried request (same clientEventId) is one event; the post
// becomes `shared` only after a successful share on its approved current revision.
export async function POST(request: Request, { params }: { params: Promise<{ postId: string }> }) {
  return handle(async () => {
    const ctx = await requireUser(request);
    const { postId } = await params;
    const { role } = await postAccess(ctx, postId, "owner", "editor", "approver");
    const parsed = body.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "bad_request", parsed.error.issues[0]?.message);
    const result = await recordExport(createServiceClient(), {
      postId,
      ...parsed.data,
      channel: role === "owner" ? "pwa" : "console",
      userId: ctx.user.id,
    });
    return Response.json(result, { status: result.duplicate ? 200 : 201 });
  });
}
