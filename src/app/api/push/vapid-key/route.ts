import { getConfig } from "@/lib/config";
import { handle, HttpError } from "@/lib/errors";

export const runtime = "nodejs";

// GET /api/push/vapid-key — the public key (docs/04). 404 when push is not configured so the UI can hide the prompt.
export async function GET() {
  return handle(async () => {
    const key = getConfig().VAPID_PUBLIC_KEY;
    if (!key) throw new HttpError(404, "push_unavailable", "Push is not configured");
    return Response.json({ key });
  });
}
