import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import { forbidden, handle, HttpError } from "@/lib/errors";

export const runtime = "nodejs";

// GET /api/requests/[requestId] — poll a change request (RLS decides visibility; anything else is 403).
export async function GET(
  request: Request,
  { params }: { params: Promise<{ requestId: string }> },
) {
  return handle(async () => {
    const ctx = await requireUser(request);
    const { requestId } = await params;
    if (!z.string().uuid().safeParse(requestId).success)
      throw new HttpError(400, "bad_request", "Invalid id");
    const { data } = await ctx.client
      .from("change_requests")
      .select("status, result_revision_id, interpretation")
      .eq("id", requestId)
      .maybeSingle();
    if (!data) throw forbidden();
    const i = (data.interpretation ?? {}) as {
      summary_hi?: string;
      clarify?: string;
      skip_requested?: boolean;
      reason?: string;
    };
    return Response.json({
      status: data.status,
      resultRevisionId: data.result_revision_id ?? undefined,
      summary: i.summary_hi,
      clarify: i.clarify,
      skipRequested: i.skip_requested,
      reason: i.reason,
    });
  });
}
