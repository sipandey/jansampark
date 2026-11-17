import { z } from "zod";
import { holdOccasion } from "@/core/calendar/service";
import { requireOrgRole, requireUser } from "@/lib/auth/session";
import { createServiceClient } from "@/lib/db/service";
import { handle, HttpError } from "@/lib/errors";

export const runtime = "nodejs";

// POST /api/occasions/[id]/hold — org_admin or support only (docs/09 status machine).
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const ctx = await requireUser(request);
    await requireOrgRole(ctx, "org_admin", "support");
    const { id } = await params;
    if (!z.string().uuid().safeParse(id).success)
      throw new HttpError(400, "bad_request", "Invalid id");
    const body = z
      .object({ reason: z.string().min(1) })
      .safeParse(await request.json().catch(() => null));
    if (!body.success) throw new HttpError(400, "reason_required", "A hold reason is required");
    const occasion = await holdOccasion(createServiceClient(), id, body.data.reason);
    return Response.json({ occasion });
  });
}
