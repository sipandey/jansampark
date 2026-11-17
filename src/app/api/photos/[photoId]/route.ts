import { z } from "zod";
import { requireProfileRole, requireUser } from "@/lib/auth/session";
import { handle, HttpError } from "@/lib/errors";
import { forbidden } from "@/lib/errors";

export const runtime = "nodejs";

// PATCH /api/photos/[photoId] { status: 'approved' | 'retired' } — owner or editor of the photo's profile (docs/04).
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ photoId: string }> },
) {
  return handle(async () => {
    const ctx = await requireUser(request);
    const { photoId } = await params;
    const parsed = z
      .object({ status: z.enum(["approved", "retired"]) })
      .safeParse(await request.json().catch(() => null));
    if (!parsed.success || !z.string().uuid().safeParse(photoId).success)
      throw new HttpError(400, "bad_request", "Invalid request");
    const { data: photo } = await ctx.client
      .from("photos")
      .select("id, profile_id")
      .eq("id", photoId)
      .maybeSingle();
    if (!photo) throw forbidden();
    await requireProfileRole(ctx, photo.profile_id, "owner", "editor");
    const approving = parsed.data.status === "approved";
    const { data, error } = await ctx.client
      .from("photos")
      .update({
        status: parsed.data.status,
        approved_by: approving ? ctx.user.id : null,
        approved_at: approving ? new Date().toISOString() : null,
      })
      .eq("id", photoId)
      .select("id, status")
      .single();
    if (error || !data) throw new HttpError(409, "conflict", "Could not update the photo");
    return Response.json({ photo: data });
  });
}
