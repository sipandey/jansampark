import { z } from "zod";
import { createUploadSlot } from "@/core/photos/ingest";
import { requireProfileRole, requireUser } from "@/lib/auth/session";
import { createServiceClient } from "@/lib/db/service";
import { handle, HttpError } from "@/lib/errors";

export const runtime = "nodejs";

const body = z.object({
  mime: z.enum(["image/jpeg", "image/png", "image/webp", "image/heic"]),
  source: z.enum(["console", "pwa"]).default("console"),
});

// POST /api/profiles/[id]/photos/upload-url — owner or editor. Returns a pending photo and a signed upload URL; the client
// uploads straight to private storage, then calls /api/photos/[photoId]/complete (docs/04).
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const ctx = await requireUser(request);
    const { id } = await params;
    await requireProfileRole(ctx, id, "owner", "editor");
    const parsed = body.safeParse(await request.json().catch(() => null));
    if (!parsed.success)
      throw new HttpError(400, "bad_request", "mime must be jpeg, png, webp or heic");
    const slot = await createUploadSlot(createServiceClient(), { profileId: id, ...parsed.data });
    return Response.json(slot, { status: 201 });
  });
}
