import { randomUUID } from "node:crypto";
import { z } from "zod";
import { postAccess } from "@/lib/auth/access";
import { requireUser } from "@/lib/auth/session";
import { createServiceClient } from "@/lib/db/service";
import { handle, HttpError } from "@/lib/errors";

export const runtime = "nodejs";

const body = z.object({ ext: z.enum(["webm", "m4a", "mp4"]).default("webm") });
const MIME = { webm: "audio/webm", m4a: "audio/mp4", mp4: "audio/mp4" } as const;

// POST /api/posts/[postId]/audio-upload-url — owner/editor. Signed upload URL into the private `audio` bucket; the voice
// note is deleted right after transcription (docs/06). Path is `{profileId}/{uuid}.{ext}`.
export async function POST(request: Request, { params }: { params: Promise<{ postId: string }> }) {
  return handle(async () => {
    const ctx = await requireUser(request);
    const { postId } = await params;
    const { post } = await postAccess(ctx, postId, "owner", "editor");
    const parsed = body.safeParse((await request.json().catch(() => ({}))) ?? {});
    if (!parsed.success) throw new HttpError(400, "bad_request", "ext must be webm, m4a or mp4");
    const path = `${post.profile_id}/${randomUUID()}.${parsed.data.ext}`;
    const { data, error } = await createServiceClient()
      .storage.from("audio")
      .createSignedUploadUrl(path);
    if (error || !data) throw new Error(`audio upload url: ${error?.message}`);
    return Response.json(
      { path, token: data.token, signedUrl: data.signedUrl, mime: MIME[parsed.data.ext] },
      { status: 201 },
    );
  });
}
