import { after } from "next/server";
import { z } from "zod";
import { createRecap } from "@/core/recaps";
import { requireProfileRole, requireUser } from "@/lib/auth/session";
import { createServiceClient } from "@/lib/db/service";
import { handle, HttpError } from "@/lib/errors";
import { createJobContext } from "@/jobs/deps";
import { handlers } from "@/jobs/handlers";
import { enqueueJob } from "@/jobs/queue";
import { runJobs } from "@/jobs/runner";

export const runtime = "nodejs";
export const maxDuration = 120;

const body = z.object({
  photoIds: z.array(z.string().uuid()).min(3).max(30),
  title: z.string().trim().max(80).optional(),
});

// POST /api/profiles/[id]/recaps — owner or editor (FR10). Queues `build_recap`; the result is a post of kind `recap`.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const ctx = await requireUser(request);
    const { id } = await params;
    await requireProfileRole(ctx, id, "owner", "editor");
    const parsed = body.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "bad_request", "Choose 3 to 30 photos");
    const svc = createServiceClient();
    const recap = await createRecap(svc, (j) => enqueueJob(svc, j), {
      profileId: id,
      ...parsed.data,
      userId: ctx.user.id,
    });
    after(async () => {
      await runJobs(createJobContext(), handlers, {
        budgetMs: 100_000,
        keyPrefix: `recap:${recap.id}`,
      }).catch(() => null);
    });
    return Response.json({ recapId: recap.id }, { status: 201 });
  });
}
