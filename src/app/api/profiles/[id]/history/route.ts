import { z } from "zod";
import { listHistory } from "@/core/posts";
import { signedUrls } from "@/core/storage";
import { requireProfileRole, requireUser } from "@/lib/auth/session";
import { createServiceClient } from "@/lib/db/service";
import { handle, HttpError } from "@/lib/errors";

export const runtime = "nodejs";

const q = z.object({
  cursor: z.string().optional(),
  status: z.enum(["draft", "approved", "shared", "skipped"]).optional(),
});

// GET /api/profiles/[id]/history?cursor=&status= — newest first (docs/04).
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const ctx = await requireUser(request);
    const { id } = await params;
    await requireProfileRole(ctx, id);
    const parsed = q.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!parsed.success) throw new HttpError(400, "bad_request", "Invalid query");
    const page = await listHistory(ctx.client, id, {
      cursor: parsed.data.cursor,
      status: parsed.data.status,
    });
    const thumbs = await signedUrls(
      createServiceClient(),
      "posters",
      page.items.flatMap((i) => {
        const t = i.posterPaths?.square_thumb ?? i.posterPaths?.square_jpg;
        return t ? [t] : [];
      }),
    );
    return Response.json({
      nextCursor: page.nextCursor,
      items: page.items.map((i) => ({
        ...i,
        thumbUrl:
          thumbs.get(i.posterPaths?.square_thumb ?? i.posterPaths?.square_jpg ?? "") ?? null,
      })),
    });
  });
}
