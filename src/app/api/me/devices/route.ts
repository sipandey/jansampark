import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import { handle, HttpError } from "@/lib/errors";

export const runtime = "nodejs";

// GET /api/me/devices — this user's notification devices (docs/04). Sign-in sessions themselves are managed by
// Supabase Auth; revoking a device here stops its push notifications.
export async function GET(request: Request) {
  return handle(async () => {
    const ctx = await requireUser(request);
    const { data } = await ctx.client
      .from("push_subscriptions")
      .select("id, device_label, created_at, last_ok_at")
      .eq("user_id", ctx.user.id)
      .order("created_at");
    return Response.json({ devices: data ?? [] });
  });
}

// DELETE /api/me/devices { id }
export async function DELETE(request: Request) {
  return handle(async () => {
    const ctx = await requireUser(request);
    const parsed = z
      .object({ id: z.string().uuid() })
      .safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "bad_request", "id is required");
    await ctx.client
      .from("push_subscriptions")
      .delete()
      .eq("id", parsed.data.id)
      .eq("user_id", ctx.user.id);
    return Response.json({ ok: true });
  });
}
