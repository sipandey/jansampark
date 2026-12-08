import { z } from "zod";
import { createAiClient } from "@/ai/providers";
import { fillHindi } from "@/core/profiles/hindi";
import { requireUser } from "@/lib/auth/session";
import { createServiceClient } from "@/lib/db/service";
import { getConfig } from "@/lib/config";
import { handle, HttpError } from "@/lib/errors";
import { log } from "@/lib/log";

export const runtime = "nodejs";

const text = z.string().trim().min(2).max(80);
// D-034: the welcome form asks in English only; the Hindi fields are optional here and filled in when absent.
const body = z.object({
  name_hi: z.string().trim().max(80).optional(),
  name_en: text,
  designation_hi: z.string().trim().max(80).optional(),
  designation_en: z.string().trim().max(80).optional(),
  constituency_hi: z.string().trim().max(80).optional(),
  constituency_en: z.string().trim().max(80).optional(),
  region_id: z.string().min(1).max(40),
  primary_lang: z.enum(["hi", "en"]),
});

// POST /api/me/profile — self-serve start (D-027): a signed-in person with no profile creates their own office (an
// organisation they administer) and their profile as its owner. Profiles are created with the service role after the
// session check, because RLS cannot return a just-inserted profile to its creator (D-021).
export async function POST(request: Request) {
  return handle(async () => {
    const ctx = await requireUser(request);
    const parsed = body.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new HttpError(400, "bad_request", parsed.error.issues[0]?.message);
    const svc = createServiceClient();
    const { count } = await svc
      .from("profile_members")
      .select("profile_id", { count: "exact", head: true })
      .eq("user_id", ctx.user.id)
      .eq("role", "owner");
    if ((count ?? 0) > 0) throw new HttpError(409, "has_profile", "You already have a profile");
    const { data: region } = await svc
      .from("regions")
      .select("id, name_hi, name_en")
      .eq("id", parsed.data.region_id)
      .maybeSingle();
    if (!region) throw new HttpError(400, "unknown_region", "Unknown region");

    const d = parsed.data;
    const { data: org, error: orgErr } = await svc
      .from("organizations")
      .insert({ name: `${d.name_en} office` })
      .select("id")
      .single();
    if (orgErr || !org) throw new Error(`self-serve org: ${orgErr?.message}`);
    const { data: profile, error } = await svc
      .from("profiles")
      .insert({
        org_id: org.id,
        name_hi: d.name_hi || d.name_en, // replaced below by the Hindi fill (D-034)
        name_en: d.name_en,
        designation_hi: d.designation_hi || null,
        designation_en: d.designation_en || null,
        constituency_hi: d.constituency_hi || null,
        constituency_en: d.constituency_en || null,
        region_ids: [d.region_id],
        primary_lang: d.primary_lang,
        caption_langs: d.primary_lang === "en" ? ["en", "hi"] : ["hi", "en"],
        ai_budget_paise: getConfig().AI_BUDGET_DEFAULT_PAISE,
        onboarding_step: "done",
      })
      .select("id")
      .single();
    if (error || !profile) {
      await svc.from("organizations").delete().eq("id", org.id);
      throw new Error(`self-serve profile: ${error?.message}`);
    }
    await svc
      .from("org_members")
      .insert({ org_id: org.id, user_id: ctx.user.id, role: "org_admin" });
    await svc
      .from("profile_members")
      .insert({ profile_id: profile.id, user_id: ctx.user.id, role: "owner", can_approve: true });
    // D-034: write the Hindi poster text from the English the owner typed. After the insert, so the AI call is
    // budget-checked against this profile; any failure keeps the English and never blocks sign-up.
    if (!d.name_hi || !d.designation_hi || !d.constituency_hi) {
      try {
        const hi = await fillHindi(createAiClient(svc, getConfig()), {
          profileId: profile.id,
          name: d.name_hi || d.name_en,
          designation: d.designation_hi || d.designation_en,
          area: d.constituency_hi || d.constituency_en,
          regions: [region],
        });
        await svc
          .from("profiles")
          .update({
            name_hi: d.name_hi || hi.name_hi,
            designation_hi: d.designation_hi || hi.designation_hi,
            constituency_hi: d.constituency_hi || hi.constituency_hi,
          })
          .eq("id", profile.id);
      } catch (e) {
        log.warn("hindi fill failed", { message: e instanceof Error ? e.message : String(e) });
      }
    }
    log.info("self-serve profile created", { profileId: profile.id });
    return Response.json({ profileId: profile.id }, { status: 201 });
  });
}
