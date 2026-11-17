import { requireOrgRole, requireUser } from "@/lib/auth/session";
import { createServiceClient } from "@/lib/db/service";
import { handle, HttpError } from "@/lib/errors";

export const runtime = "nodejs";

// POST /api/admin/jobs/[id]/retry — reset a failed job to `retry` with a fresh attempt budget.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const ctx = await requireUser(request);
    await requireOrgRole(ctx, "org_admin", "support");
    const id = Number((await params).id);
    if (!Number.isInteger(id) || id < 1) throw new HttpError(400, "bad_request", "Invalid id");
    const { data } = await createServiceClient()
      .from("jobs")
      .update({
        status: "retry",
        attempts: 0,
        run_after: new Date().toISOString(),
        locked_at: null,
        finished_at: null,
      })
      .eq("id", id)
      .eq("status", "failed")
      .select("id");
    if (!data?.length) throw new HttpError(409, "not_failed", "Only failed jobs can be retried");
    return Response.json({ ok: true });
  });
}
