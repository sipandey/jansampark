import { z } from "zod";
import { thumbPath } from "@/core/photos/ingest";
import { signedUrls } from "@/core/storage";
import { requireProfileRole, requireUser } from "@/lib/auth/session";
import { createServiceClient } from "@/lib/db/service";
import { handle, HttpError } from "@/lib/errors";

export const runtime = "nodejs";

const q = z.object({ status: z.enum(["pending", "approved", "retired"]).optional() });

// GET /api/profiles/[id]/photos?status= — with signed thumbnail URLs, AI tags and quality (docs/04).
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const ctx = await requireUser(request);
    const { id } = await params;
    await requireProfileRole(ctx, id);
    const parsed = q.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!parsed.success) throw new HttpError(400, "bad_request", "Invalid status");
    let query = ctx.client
      .from("photos")
      .select("id, status, source, tags, quality, width, height, storage_path, created_at")
      .eq("profile_id", id)
      .order("created_at", { ascending: false })
      .limit(200);
    if (parsed.data.status) query = query.eq("status", parsed.data.status);
    const { data } = await query;
    const urls = await signedUrls(
      createServiceClient(),
      "photos",
      (data ?? []).map((p) => thumbPath(p.storage_path)),
    );
    return Response.json({
      photos: (data ?? []).map(({ storage_path, ...p }) => ({
        ...p,
        thumbUrl: urls.get(thumbPath(storage_path)) ?? null,
      })),
    });
  });
}
