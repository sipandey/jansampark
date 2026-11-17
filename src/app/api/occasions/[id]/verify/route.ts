import { z } from "zod";
import { verifyOccasion } from "@/core/calendar/service";
import { requireOrgRole, requireUser } from "@/lib/auth/session";
import { createServiceClient } from "@/lib/db/service";
import { handle, HttpError } from "@/lib/errors";

export const runtime = "nodejs";

// POST /api/occasions/[id]/verify — org_admin or support only (docs/09 status machine).
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const ctx = await requireUser(request);
    await requireOrgRole(ctx, "org_admin", "support");
    const { id } = await params;
    if (!z.string().uuid().safeParse(id).success)
      throw new HttpError(400, "bad_request", "Invalid id");
    const occasion = await verifyOccasion(createServiceClient(), id, ctx.user.id);
    return Response.json({ occasion });
  });
}
