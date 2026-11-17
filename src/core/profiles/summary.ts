import { LOOKAHEAD_DAYS, matchOccasions } from "@/core/calendar/match";
import type { Db } from "@/lib/db/service";
import { addDays } from "@/lib/clock";

export interface ProfileSummary {
  id: string;
  name_hi: string;
  name_en: string;
  designation_en: string | null;
  constituency_hi: string | null;
  constituency_en: string | null;
  onboarding_step: string;
  active: boolean;
  /** Draft posts waiting for a decision today. */
  pendingToday: number;
  /** Held occasions that would otherwise match this profile in the next days. */
  held: number;
  lastActivity: string | null;
}

/**
 * Console home (FR11): one row per profile the caller can access. `userDb` is the caller's RLS-scoped client, so it can
 * only ever list its own profiles; `service` is used for counts that cross tables the console role cannot read directly.
 */
export async function listProfileSummaries(
  userDb: Db,
  service: Db,
  today: string,
): Promise<ProfileSummary[]> {
  const { data: mine } = await userDb.rpc("my_profiles");
  const ids = (mine ?? []).map((p) => p.id);
  if (!ids.length) return [];
  const { data: profiles } = await userDb
    .from("profiles")
    .select(
      "id, name_hi, name_en, designation_en, constituency_hi, constituency_en, onboarding_step, active, region_ids, occasion_categories, created_at",
    )
    .in("id", ids)
    .order("created_at");
  const [{ data: drafts }, { data: held }, { data: regions }, { data: recent }] = await Promise.all(
    [
      service
        .from("posts")
        .select("profile_id")
        .in("profile_id", ids)
        .eq("local_date", today)
        .eq("status", "draft"),
      service
        .from("occasions")
        .select("*")
        .eq("status", "held")
        .gte("observed_on", today)
        .lte("observed_on", addDays(today, LOOKAHEAD_DAYS)),
      service.from("regions").select("id, state_code"),
      service
        .from("posts")
        .select("profile_id, created_at")
        .in("profile_id", ids)
        .order("created_at", { ascending: false })
        .limit(500),
    ],
  );
  const stateOf = new Map((regions ?? []).map((r) => [r.id, r.state_code]));
  const pending = new Map<string, number>();
  for (const d of drafts ?? []) pending.set(d.profile_id, (pending.get(d.profile_id) ?? 0) + 1);
  const lastBy = new Map<string, string>();
  for (const r of recent ?? [])
    if (!lastBy.has(r.profile_id)) lastBy.set(r.profile_id, r.created_at);

  return (profiles ?? []).map((p) => {
    const heldCount = matchOccasions(
      {
        region_ids: p.region_ids,
        state_codes: [
          ...new Set(
            p.region_ids.map((r) => stateOf.get(r)).filter((x): x is string => Boolean(x)),
          ),
        ],
        occasion_categories: p.occasion_categories,
      },
      (held ?? []).map((h) => ({ ...h, status: "verified" as const })),
      [],
      today,
    ).length;
    return {
      id: p.id,
      name_hi: p.name_hi,
      name_en: p.name_en,
      designation_en: p.designation_en,
      constituency_hi: p.constituency_hi,
      constituency_en: p.constituency_en,
      onboarding_step: p.onboarding_step,
      active: p.active,
      pendingToday: pending.get(p.id) ?? 0,
      held: heldCount,
      lastActivity: lastBy.get(p.id) ?? null,
    };
  });
}
