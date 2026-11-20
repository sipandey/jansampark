import { randomUUID } from "node:crypto";
import { z } from "zod";
import { buildOnDemandPost } from "@/core/custom";
import { requireProfileRole, requireUser } from "@/lib/auth/session";
import { handle, HttpError } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { createJobContext } from "@/jobs/deps";

export const runtime = "nodejs";
export const maxDuration = 60; // an AI scene can take 20-40 s

const body = z
  .object({
    occasionId: z.string().uuid().optional(),
    topic: z.string().trim().min(3).max(400).optional(),
    scene: z.boolean().default(false),
  })
  .refine((b) => Boolean(b.occasionId) !== Boolean(b.topic), "choose an occasion or write a topic");

// POST /api/profiles/[id]/on-demand — owner or editor makes a post now (D-024, web): a verified calendar occasion or a
// typed topic, plain template or AI scene. Returns the post to review; nothing is approved or shared here.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const ctx = await requireUser(request);
    const { id } = await params;
    await requireProfileRole(ctx, id, "owner", "editor");
    if (!rateLimit(`ondemand:${ctx.user.id}`, 10, 60_000).ok)
      throw new HttpError(429, "rate_limited", "Too many requests, try again shortly");
    const parsed = body.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "bad_request", parsed.error.issues[0]?.message);
    const res = await buildOnDemandPost(createJobContext(), {
      profileId: id,
      occasionId: parsed.data.occasionId ?? null,
      topic: parsed.data.topic ?? null,
      scene: parsed.data.scene,
      userId: ctx.user.id,
      ref: `web-${randomUUID()}`,
      notify: null,
    });
    if (!res.ok)
      return Response.json({ error: { code: res.reason, message: res.reason } }, { status: 409 });
    return Response.json({ postId: res.postId, revisionId: res.revisionId }, { status: 201 });
  });
}
