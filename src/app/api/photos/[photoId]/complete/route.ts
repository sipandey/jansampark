import { z } from "zod";
import { finalizeUploadedPhoto } from "@/core/photos/ingest";
import { requireProfileRole, requireUser } from "@/lib/auth/session";
import { createServiceClient } from "@/lib/db/service";
import { forbidden, handle, HttpError } from "@/lib/errors";
import { enqueueJob } from "@/jobs/queue";

export const runtime = "nodejs";

// POST /api/photos/[photoId]/complete — verify the uploaded object, de-duplicate by hash, thumbnail, queue AI4 tagging.
export async function POST(request: Request, { params }: { params: Promise<{ photoId: string }> }) {
  return handle(async () => {
    const ctx = await requireUser(request);
    const { photoId } = await params;
    if (!z.string().uuid().safeParse(photoId).success)
      throw new HttpError(400, "bad_request", "Invalid id");
    const { data: photo } = await ctx.client
      .from("photos")
      .select("id, profile_id")
      .eq("id", photoId)
      .maybeSingle();
    if (!photo) throw forbidden();
    await requireProfileRole(ctx, photo.profile_id, "owner", "editor");
    const svc = createServiceClient();
    const result = await finalizeUploadedPhoto(svc, (j) => enqueueJob(svc, j), {
      profileId: photo.profile_id,
      photoId,
    });
    return Response.json(result);
  });
}
