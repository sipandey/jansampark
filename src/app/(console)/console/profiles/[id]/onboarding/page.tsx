import { ownerEmails } from "@/core/profiles/owner";
import { createServiceClient } from "@/lib/db/service";
import { notFound } from "next/navigation";
import { Wizard } from "@/components/console/wizard";
import { samplesOf } from "@/core/profiles/style";
import { createCookieClient } from "@/lib/db/server";
import { loadRegions, publicSupabase } from "../../../data";

export const dynamic = "force-dynamic";

// Resume the onboarding wizard where the editor left off (FR1). RLS-scoped: no access means 404.
export default async function OnboardingPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ step?: string }>;
}) {
  const { id } = await params;
  const { step } = await searchParams;
  const db = await createCookieClient();
  const { data: p } = await db.from("profiles").select("*").eq("id", id).maybeSingle();
  if (!p) notFound();
  const [{ count: approved }, { count: pending }] = await Promise.all([
    db
      .from("photos")
      .select("id", { count: "exact", head: true })
      .eq("profile_id", id)
      .eq("status", "approved"),
    db
      .from("photos")
      .select("id", { count: "exact", head: true })
      .eq("profile_id", id)
      .eq("status", "pending"),
  ]);
  const { url, key } = publicSupabase();
  const valid = ["basics", "regions", "photos", "style", "whatsapp", "review"] as const;
  return (
    <Wizard
      regions={await loadRegions()}
      supabaseUrl={url}
      supabaseKey={key}
      initialStep={valid.find((s) => s === step)}
      profile={{
        id: p.id,
        onboarding_step: p.onboarding_step,
        basics: {
          name_hi: p.name_hi,
          name_en: p.name_en,
          designation_hi: p.designation_hi ?? "",
          designation_en: p.designation_en ?? "",
          constituency_hi: p.constituency_hi ?? "",
          constituency_en: p.constituency_en ?? "",
          primary_lang: p.primary_lang,
          brief_time: p.brief_time.slice(0, 5),
        },
        regions: {
          region_ids: p.region_ids,
          occasion_categories: p.occasion_categories,
          election_mode_from: p.election_mode_from ?? "",
          election_mode_to: p.election_mode_to ?? "",
        },
        owner_email: (await ownerEmails(createServiceClient(), p.id))[0] ?? "",
        sampleCount: samplesOf(p.style_profile).length,
        approvedPhotos: approved ?? 0,
        pendingPhotos: pending ?? 0,
      }}
    />
  );
}
