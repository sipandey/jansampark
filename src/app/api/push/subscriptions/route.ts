import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import { handle, HttpError } from "@/lib/errors";

export const runtime = "nodejs";

const sub = z.object({
  endpoint: z.string().url().startsWith("https://"),
  keys: z.object({ p256dh: z.string().min(10), auth: z.string().min(10) }),
  deviceLabel: z.string().max(80).optional(),
});

// POST /api/push/subscriptions — save the subscription for the current user (RLS: own rows only).
export async function POST(request: Request) {
  return handle(async () => {
    const ctx = await requireUser(request);
    const parsed = sub.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "bad_request", "Invalid subscription");
    const { error } = await ctx.client.from("push_subscriptions").upsert(
      {
        user_id: ctx.user.id,
        endpoint: parsed.data.endpoint,
        keys: parsed.data.keys,
        device_label: parsed.data.deviceLabel ?? null,
      },
      { onConflict: "endpoint" },
    );
    if (error) throw new HttpError(409, "conflict", "This device is registered to another user");
    return Response.json({ ok: true }, { status: 201 });
  });
}

// DELETE /api/push/subscriptions { endpoint }
export async function DELETE(request: Request) {
  return handle(async () => {
    const ctx = await requireUser(request);
    const parsed = z
      .object({ endpoint: z.string().url() })
      .safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "bad_request", "endpoint is required");
    await ctx.client
      .from("push_subscriptions")
      .delete()
      .eq("endpoint", parsed.data.endpoint)
      .eq("user_id", ctx.user.id);
    return Response.json({ ok: true });
  });
}
