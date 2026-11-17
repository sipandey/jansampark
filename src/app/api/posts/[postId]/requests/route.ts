import { after } from "next/server";
import { z } from "zod";
import { createChangeRequest, MAX_REQUEST_CHARS } from "@/core/requests";
import { postAccess } from "@/lib/auth/access";
import { rateLimit } from "@/lib/rate-limit";
import { requireUser } from "@/lib/auth/session";
import { createServiceClient } from "@/lib/db/service";
import { handle, HttpError } from "@/lib/errors";
import { createJobContext } from "@/jobs/deps";
import { handlers } from "@/jobs/handlers";
import { enqueueJob } from "@/jobs/queue";
import { runJobs } from "@/jobs/runner";

export const runtime = "nodejs";

const body = z
  .object({
    baseRevisionId: z.string().uuid(),
    text: z.string().trim().min(1).max(MAX_REQUEST_CHARS).optional(),
    audioUploadPath: z.string().max(300).optional(),
    channel: z.enum(["pwa", "console"]).default("pwa"),
  })
  .refine((b) => Boolean(b.text) !== Boolean(b.audioUploadPath), "send text or audio, not both");

// POST /api/posts/[postId]/requests — typed or spoken change request (FR6, AC6). Creates a queued request; the job
// transcribes (voice), asks the AI, and creates ONE new revision that still needs approval.
export async function POST(request: Request, { params }: { params: Promise<{ postId: string }> }) {
  return handle(async () => {
    const ctx = await requireUser(request);
    const { postId } = await params;
    if (!rateLimit(`req:${ctx.user.id}`, 20, 60_000).ok)
      throw new HttpError(429, "rate_limited", "Too many requests, try again shortly");
    const { post } = await postAccess(ctx, postId, "owner", "editor");
    const parsed = body.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "bad_request", parsed.error.issues[0]?.message);
    if (
      parsed.data.audioUploadPath &&
      !parsed.data.audioUploadPath.startsWith(`${post.profile_id}/`)
    )
      throw new HttpError(400, "bad_request", "Invalid audio path");
    const svc = createServiceClient();
    const req = await createChangeRequest(svc, (j) => enqueueJob(svc, j), {
      postId,
      baseRevisionId: parsed.data.baseRevisionId,
      channel: parsed.data.channel,
      text: parsed.data.text,
      audioPath: parsed.data.audioUploadPath,
      userId: ctx.user.id,
    });
    // Best effort: run this request's jobs right away so the page does not wait for the next cron tick.
    after(async () => {
      const jobCtx = createJobContext();
      for (const prefix of [`transcribe:${req.id}`, `request:${req.id}`])
        await runJobs(jobCtx, handlers, { budgetMs: 100_000, keyPrefix: prefix }).catch(() => null);
    });
    return Response.json({ requestId: req.id }, { status: 201 });
  });
}
