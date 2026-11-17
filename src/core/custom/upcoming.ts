import { scopeMatches } from "@/core/calendar/match";
import { addDays } from "@/lib/clock";
import type { Db } from "@/lib/db/service";

export const UPCOMING_DAYS = 30;
export const UPCOMING_MAX = 8;

export interface UpcomingOccasion {
  id: string;
  name_hi: string;
  name_en: string;
  observed_on: string;
}

/**
 * Verified occasions from the calendar that apply to this profile's region, today and the next 30 days, soonest first.
 * Unlike the morning brief this ignores the profile's category switches: on demand, the owner may post for anything.
 * Unverified occasions never appear (FR2, AC4).
 */
export async function upcomingOccasions(
  db: Db,
  profileId: string,
  today: string,
): Promise<UpcomingOccasion[]> {
  const { data: profile } = await db
    .from("profiles")
    .select("region_ids")
    .eq("id", profileId)
    .maybeSingle();
  if (!profile) return [];
  const [{ data: regions }, { data: occasions }] = await Promise.all([
    db.from("regions").select("state_code").in("id", profile.region_ids),
    db
      .from("occasions")
      .select("id, name_hi, name_en, observed_on, scope_state_codes, scope_region_ids")
      .eq("status", "verified")
      .gte("observed_on", today)
      .lte("observed_on", addDays(today, UPCOMING_DAYS))
      .order("observed_on")
      .limit(60),
  ]);
  const p = {
    region_ids: profile.region_ids,
    state_codes: [...new Set((regions ?? []).map((r) => r.state_code))],
    occasion_categories: [],
  };
  return (occasions ?? [])
    .filter((o) => scopeMatches(o, p))
    .slice(0, UPCOMING_MAX)
    .map((o) => ({ id: o.id, name_hi: o.name_hi, name_en: o.name_en, observed_on: o.observed_on }));
}
