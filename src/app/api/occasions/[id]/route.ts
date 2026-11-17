import { z } from "zod";
import { updateOccasion } from "@/core/calendar/service";
import { occasionInput } from "@/core/calendar/types";
import { requireOrgRole, requireUser } from "@/lib/auth/session";
import { createServiceClient } from "@/lib/db/service";
import { handle, HttpError } from "@/lib/errors";

export const runtime = "nodejs";

const patch = occasionInput.omit({ slug: true }).partial();

// PATCH /api/occasions/[id] — edit fields. A date/scope change on a verified occasion re-holds it.
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const ctx = await requireUser(request);
    await requireOrgRole(ctx, "org_admin", "support");
    const { id } = await params;
    if (!z.string().uuid().safeParse(id).success)
      throw new HttpError(400, "bad_request", "Invalid id");
    const parsed = patch.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "bad_request", parsed.error.issues[0]?.message);
    return Response.json({
      occasion: await updateOccasion(createServiceClient(), id, parsed.data),
    });
  });
}
