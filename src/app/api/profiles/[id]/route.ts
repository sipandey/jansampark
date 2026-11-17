import { advanceStep, missingForDone, profilePatch } from "@/core/profiles/schemas";
import { requireOrgRole, requireProfileRole, requireUser } from "@/lib/auth/session";
import { createServiceClient } from "@/lib/db/service";
import { forbidden, handle, HttpError } from "@/lib/errors";

export const runtime = "nodejs";

// GET /api/profiles/[id] — the profile row (RLS-scoped: no access means 403, never a hint that it exists).
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const ctx = await requireUser(request);
    const { id } = await params;
    await requireProfileRole(ctx, id);
    const { data } = await ctx.client.from("profiles").select("*").eq("id", id).single();
    if (!data) throw forbidden();
    return Response.json({ profile: data });
  });
}

// PATCH /api/profiles/[id] — partial update by an editor; advances onboarding_step forward only (FR1, resumable).
// `active` and `ai_budget_paise` need an org_admin. A WhatsApp number can belong to one active profile only.
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const ctx = await requireUser(request);
    const { id } = await params;
    await requireProfileRole(ctx, id, "editor");
    const parsed = profilePatch.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "bad_request", parsed.error.issues[0]?.message);
    const { step, ...fields } = parsed.data;
    const svc = createServiceClient();

    const { data: current } = await ctx.client.from("profiles").select("*").eq("id", id).single();
    if (!current) throw forbidden();
    if (fields.active !== undefined || fields.ai_budget_paise !== undefined)
      await requireOrgRole(ctx, "org_admin");

    if (fields.region_ids) {
      const { data: known } = await svc.from("regions").select("id").in("id", fields.region_ids);
      if ((known ?? []).length !== new Set(fields.region_ids).size)
        throw new HttpError(400, "unknown_region", "Unknown region");
    }
    if (fields.whatsapp_e164) {
      const { data: clash } = await svc
        .from("profiles")
        .select("id")
        .eq("whatsapp_e164", fields.whatsapp_e164)
        .eq("active", true)
        .neq("id", id)
        .limit(1);
      if (clash?.length)
        throw new HttpError(
          409,
          "number_in_use",
          "That WhatsApp number is already used by another profile",
        );
    }

    const merged = { ...current, ...fields };
    const update: typeof fields & { onboarding_step?: string } = { ...fields };
    if (fields.primary_lang && !merged.caption_langs.includes(fields.primary_lang))
      update.caption_langs = [...merged.caption_langs, fields.primary_lang];
    if (step) {
      if (step === "done") {
        const missing = missingForDone(merged);
        if (missing.length)
          throw new HttpError(400, "incomplete", `Missing: ${missing.join(", ")}`);
      }
      update.onboarding_step = advanceStep(current.onboarding_step, step);
    }
    if (!Object.keys(update).length) return Response.json({ profile: current });
    const { data, error } = await ctx.client
      .from("profiles")
      .update(update)
      .eq("id", id)
      .select("*")
      .single();
    if (error || !data) throw new HttpError(400, "bad_request", "Could not update the profile");
    return Response.json({ profile: data });
  });
}
