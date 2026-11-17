import type { Db } from "@/lib/db/service";
import { addDays } from "@/lib/clock";
import { LOOKAHEAD_DAYS, matchOccasions, type Match } from "./match";

/** Occasions a profile should get drafts for on `localDate` (IST). Used by prepare_drafts in M4. */
export async function findCandidates(
  db: Db,
  profileId: string,
  localDate: string,
): Promise<Match[]> {
  const { data: profile } = await db
    .from("profiles")
    .select("region_ids, occasion_categories")
    .eq("id", profileId)
    .maybeSingle();
  if (!profile) return [];
  const [{ data: regions }, { data: occasions }, { data: overrides }] = await Promise.all([
    db.from("regions").select("state_code").in("id", profile.region_ids),
    db
      .from("occasions")
      .select("*")
      .eq("status", "verified")
      .gte("observed_on", localDate)
      .lte("observed_on", addDays(localDate, LOOKAHEAD_DAYS)),
    db
      .from("profile_occasion_overrides")
      .select("occasion_id, include")
      .eq("profile_id", profileId),
  ]);
  return matchOccasions(
    {
      region_ids: profile.region_ids,
      state_codes: [...new Set((regions ?? []).map((r) => r.state_code))],
      occasion_categories: profile.occasion_categories,
    },
    occasions ?? [],
    overrides ?? [],
    localDate,
  );
}
