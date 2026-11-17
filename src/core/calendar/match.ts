import { addDays } from "@/lib/clock";
import type { OccasionRow } from "./types";

// FR2 / AC4: only verified occasions are ever matched. Matching rules: docs/09-calendar.md.

export interface MatchProfile {
  region_ids: string[];
  /** State codes of the profile's regions (from the regions table). */
  state_codes: string[];
  occasion_categories: string[];
}

export interface Override {
  occasion_id: string;
  include: boolean;
}

export interface Match {
  occasion: OccasionRow;
  /** Audit trail stored in revisions.ai_meta.match (docs/09). */
  audit: {
    rule_version: number;
    scope_state_codes: string[] | null;
    scope_region_ids: string[] | null;
    via_override: boolean;
  };
}

/** Condolence and congratulation occasions are same-day only; everything else looks 2 days ahead. */
const SAME_DAY_ONLY = new Set(["condolence", "congratulation"]);
export const LOOKAHEAD_DAYS = 2;

const intersects = (a: readonly string[], b: readonly string[]) => a.some((x) => b.includes(x));

/** null = everywhere; a non-null list must intersect (an empty list matches nothing — fail safe). */
export function scopeMatches(
  o: Pick<OccasionRow, "scope_state_codes" | "scope_region_ids">,
  p: MatchProfile,
): boolean {
  const stateOk = o.scope_state_codes === null || intersects(o.scope_state_codes, p.state_codes);
  const regionOk = o.scope_region_ids === null || intersects(o.scope_region_ids, p.region_ids);
  return stateOk && regionOk;
}

export function matchOccasions(
  profile: MatchProfile,
  occasions: readonly OccasionRow[],
  overrides: readonly Override[],
  localDate: string,
): Match[] {
  const last = addDays(localDate, LOOKAHEAD_DAYS);
  const byOccasion = new Map(overrides.map((o) => [o.occasion_id, o.include]));
  const out: Match[] = [];

  for (const o of occasions) {
    if (o.status !== "verified") continue; // FR2, AC4
    const inWindow = SAME_DAY_ONLY.has(o.category)
      ? o.observed_on === localDate
      : o.observed_on >= localDate && o.observed_on <= last;
    if (!inWindow) continue;

    const override = byOccasion.get(o.id);
    if (override === false) continue; // explicit exclude always wins
    const viaOverride = override === true;
    // An explicit include may add an occasion that is out of category/scope for this profile.
    if (
      !viaOverride &&
      !(profile.occasion_categories.includes(o.category) && scopeMatches(o, profile))
    )
      continue;

    out.push({
      occasion: o,
      audit: {
        rule_version: o.rule_version,
        scope_state_codes: o.scope_state_codes,
        scope_region_ids: o.scope_region_ids,
        via_override:
          viaOverride &&
          !(profile.occasion_categories.includes(o.category) && scopeMatches(o, profile)),
      },
    });
  }
  return out.sort(
    (a, b) =>
      a.occasion.observed_on.localeCompare(b.occasion.observed_on) ||
      a.occasion.slug.localeCompare(b.occasion.slug),
  );
}
