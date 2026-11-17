import { z } from "zod";
import { requireOrgRole, requireUser } from "@/lib/auth/session";
import { createServiceClient } from "@/lib/db/service";
import { handle, HttpError } from "@/lib/errors";

export const runtime = "nodejs";

const q = z.object({
  status: z.enum(["queued", "running", "retry", "done", "failed"]).default("failed"),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

// GET /api/admin/jobs?status=failed — support and org_admin only. Jobs are service-role data (no client RLS access).
export async function GET(request: Request) {
  return handle(async () => {
    const ctx = await requireUser(request);
    await requireOrgRole(ctx, "org_admin", "support");
    const parsed = q.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!parsed.success) throw new HttpError(400, "bad_request", "Invalid query");
    const { data } = await createServiceClient()
      .from("jobs")
      .select("id, type, key, status, attempts, run_after, last_error, created_at, finished_at")
      .eq("status", parsed.data.status)
      .order("id", { ascending: false })
      .limit(parsed.data.limit);
    return Response.json({ jobs: data ?? [] });
  });
}
