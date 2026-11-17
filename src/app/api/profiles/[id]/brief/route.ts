import { z } from "zod";
import { buildBrief } from "@/core/brief";
import { signedUrls } from "@/core/storage";
import { requireProfileRole, requireUser } from "@/lib/auth/session";
import { isIsoDate, istDate } from "@/lib/clock";
import { createServiceClient } from "@/lib/db/service";
import { handle, HttpError } from "@/lib/errors";

export const runtime = "nodejs";

// GET /api/profiles/[id]/brief?date= — today's posts by rank, with signed thumbnail URLs (docs/04).
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const ctx = await requireUser(request);
    const { id } = await params;
    await requireProfileRole(ctx, id);
    const date = new URL(request.url).searchParams.get("date") ?? istDate(new Date());
    if (!z.string().refine(isIsoDate).safeParse(date).success)
      throw new HttpError(400, "bad_request", "Invalid date");
    const items = await buildBrief(ctx.client, id, date);
    const svc = createServiceClient();
    const thumbs = await signedUrls(
      svc,
      "posters",
      items.flatMap((i) => {
        const p = i.revision?.poster_paths as Record<string, string> | null;
        const t = p?.square_thumb ?? p?.square_jpg;
        return t ? [t] : [];
      }),
    );
    return Response.json({
      date,
      items: items.map((i) => {
        const p = i.revision?.poster_paths as Record<string, string> | null;
        return { ...i, thumbUrl: thumbs.get(p?.square_thumb ?? p?.square_jpg ?? "") ?? null };
      }),
    });
  });
}
