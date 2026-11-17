import { randomUUID } from "node:crypto";
import { z } from "zod";
import { requireOrgRole, requireProfileRole, requireUser } from "@/lib/auth/session";
import { istDate, isIsoDate } from "@/lib/clock";
import { createServiceClient } from "@/lib/db/service";
import { handle, HttpError } from "@/lib/errors";
import { enqueueJob } from "@/jobs/queue";

export const runtime = "nodejs";

const body = z.object({
  profileId: z.string().uuid(),
  date: z.string().refine(isIsoDate).optional(),
});

// POST /api/admin/run-plan — org_admin: enqueue prepare_drafts for a profile/date now (demo button).
// prepare_drafts is idempotent, so the key carries a nonce and can be run again.
export async function POST(request: Request) {
  return handle(async () => {
    const ctx = await requireUser(request);
    await requireOrgRole(ctx, "org_admin");
    const parsed = body.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "bad_request", "profileId is required");
    await requireProfileRole(ctx, parsed.data.profileId, "editor"); // org_admin counts as editor of its profiles
    const date = parsed.data.date ?? istDate(new Date());
    await enqueueJob(createServiceClient(), {
      type: "prepare_drafts",
      key: `prepare:${parsed.data.profileId}:${date}:manual:${randomUUID().slice(0, 8)}`,
      payload: { profileId: parsed.data.profileId, date },
    });
    return Response.json({ queued: true, date });
  });
}
