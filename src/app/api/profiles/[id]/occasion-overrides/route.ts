import { z } from "zod";
import { requireProfileRole, requireUser } from "@/lib/auth/session";
import { handle, HttpError } from "@/lib/errors";

export const runtime = "nodejs";

const body = z.object({
  overrides: z.array(z.object({ occasionId: z.string().uuid(), include: z.boolean() })).max(500),
});

// GET: current overrides (any role with access).
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const ctx = await requireUser(request);
    const { id } = await params;
    await requireProfileRole(ctx, id);
    const { data } = await ctx.client
      .from("profile_occasion_overrides")
      .select("occasion_id, include")
      .eq("profile_id", id);
    return Response.json({
      overrides: (data ?? []).map((o) => ({ occasionId: o.occasion_id, include: o.include })),
    });
  });
}

// PUT /api/profiles/[id]/occasion-overrides — replaces the profile's include/exclude set (editor only).
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const ctx = await requireUser(request);
    const { id } = await params;
    await requireProfileRole(ctx, id, "editor");
    const parsed = body.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "bad_request", parsed.error.issues[0]?.message);
    const rows = parsed.data.overrides.map((o) => ({
      profile_id: id,
      occasion_id: o.occasionId,
      include: o.include,
    }));
    if (rows.length) {
      const { error } = await ctx.client.from("profile_occasion_overrides").upsert(rows);
      if (error) throw new HttpError(400, "bad_request", "Unknown occasion");
    }
    const keep = rows.map((r) => r.occasion_id);
    const del = ctx.client.from("profile_occasion_overrides").delete().eq("profile_id", id);
    const { error } = keep.length
      ? await del.not("occasion_id", "in", `(${keep.join(",")})`)
      : await del;
    if (error) throw new HttpError(500, "internal", "Could not save overrides");
    return Response.json({ overrides: parsed.data.overrides });
  });
}
