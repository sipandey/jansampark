import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import { forbidden, handle, HttpError } from "@/lib/errors";

export const runtime = "nodejs";

// GET /api/recaps/[recapId] — poll a recap (RLS scoped). `postId` appears once the recap post exists.
export async function GET(request: Request, { params }: { params: Promise<{ recapId: string }> }) {
  return handle(async () => {
    const ctx = await requireUser(request);
    const { recapId } = await params;
    if (!z.string().uuid().safeParse(recapId).success)
      throw new HttpError(400, "bad_request", "Invalid id");
    const { data: recap } = await ctx.client
      .from("recaps")
      .select("status, selected_photo_ids, press_note")
      .eq("id", recapId)
      .maybeSingle();
    if (!recap) throw forbidden();
    const { data: post } = await ctx.client
      .from("posts")
      .select("id")
      .eq("recap_id", recapId)
      .maybeSingle();
    return Response.json({
      status: recap.status,
      postId: post?.id,
      selected: recap.selected_photo_ids ?? [],
      pressNote: recap.press_note,
    });
  });
}
