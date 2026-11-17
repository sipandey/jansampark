import { z } from "zod";
import { signedUrl } from "@/core/storage";
import { revisionAccess } from "@/lib/auth/access";
import { requireUser } from "@/lib/auth/session";
import { createServiceClient } from "@/lib/db/service";
import { handle, HttpError } from "@/lib/errors";

export const runtime = "nodejs";

const q = z.object({
  format: z.enum(["square", "story"]).default("square"),
  ext: z.enum(["png", "jpg"]).default("jpg"),
});

// GET /api/revisions/[revisionId]/file?format=square|story&ext=jpg|png — access check, then 302 to a signed URL
// valid for at most 10 minutes. The signed URL is never stored or returned to people who lack access (AC1).
export async function GET(
  request: Request,
  { params }: { params: Promise<{ revisionId: string }> },
) {
  return handle(async () => {
    const ctx = await requireUser(request);
    const { revisionId } = await params;
    const { revision } = await revisionAccess(ctx, revisionId);
    const parsed = q.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!parsed.success) throw new HttpError(400, "bad_request", "Invalid query");
    const paths = revision.poster_paths as Record<string, string> | null;
    const key = parsed.data.ext === "jpg" ? `${parsed.data.format}_jpg` : parsed.data.format;
    const path =
      paths?.[key] ?? (parsed.data.ext === "jpg" ? paths?.[parsed.data.format] : undefined);
    if (revision.render_status !== "done" || !path)
      throw new HttpError(404, "not_ready", "The poster is not ready yet");
    const url = await signedUrl(createServiceClient(), "posters", path);
    if (!url) throw new HttpError(404, "not_ready", "The poster is not available");
    return new Response(null, {
      status: 302,
      headers: { location: url, "cache-control": "private, no-store" },
    });
  });
}
