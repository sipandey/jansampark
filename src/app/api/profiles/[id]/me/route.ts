import { z } from "zod";
import { requireProfileRole, requireUser } from "@/lib/auth/session";
import { createServiceClient } from "@/lib/db/service";
import { handle, HttpError } from "@/lib/errors";

export const runtime = "nodejs";

const text = z.string().trim().min(2).max(80);
const optional = z.string().trim().max(80).nullable();
const body = z
  .object({
    name_hi: text,
    name_en: text,
    designation_hi: optional,
    designation_en: optional,
    constituency_hi: optional,
    constituency_en: optional,
    primary_lang: z.enum(["hi", "en"]),
    brief_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    profile_photo_id: z.string().uuid().nullable(),
  })
  .partial();

// PATCH /api/profiles/[id]/me — the owner (or an editor) edits what appears on their posters: names, designation,
// area, post language, morning time and which photo is "me". Org-level settings (regions, budget, election mode)
// stay with the office console. The chosen photo must belong to this profile; posters still use it only once approved.
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const ctx = await requireUser(request);
    const { id } = await params;
    await requireProfileRole(ctx, id, "owner", "editor");
    const parsed = body.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "bad_request", parsed.error.issues[0]?.message);
    const fields = parsed.data;
    const svc = createServiceClient();
    if (fields.profile_photo_id) {
      const { data: photo } = await svc
        .from("photos")
        .select("profile_id, status")
        .eq("id", fields.profile_photo_id)
        .maybeSingle();
      if (!photo || photo.profile_id !== id || photo.status === "retired")
        throw new HttpError(400, "bad_photo", "That photo cannot be used");
    }
    const update: typeof fields & { caption_langs?: ("hi" | "en")[] } = { ...fields };
    if (fields.primary_lang) {
      const { data: p } = await svc.from("profiles").select("caption_langs").eq("id", id).single();
      update.caption_langs = [
        ...new Set<"hi" | "en">([...(p?.caption_langs ?? []), fields.primary_lang]),
      ];
    }
    const { error } = await svc.from("profiles").update(update).eq("id", id);
    if (error) throw new Error(`profile update: ${error.message}`);
    return Response.json({ ok: true });
  });
}
