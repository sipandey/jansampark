import { CalendarError, sourcesOf, type OccasionRow, type OccasionStatus } from "./types";

// Status machine (docs/09-calendar.md):
//   draft -> verify (>=1 source URL) -> verified -> retire -> retired
//   any -> hold (reason) -> held -> verify -> verified

export interface StatusPatch {
  status: OccasionStatus;
  hold_reason: string | null;
  verified_by: string | null;
  verified_at: string | null;
  rule_version?: number;
}

export const hasSourceUrl = (o: Pick<OccasionRow, "sources">) =>
  sourcesOf(o).some((s) => Boolean(s.url));

export function verifyPatch(o: OccasionRow, actorId: string, now: Date): StatusPatch {
  if (o.status === "retired")
    throw new CalendarError(409, "retired", "A retired occasion cannot be verified");
  if (o.status === "verified") throw new CalendarError(409, "already_verified", "Already verified");
  if (!hasSourceUrl(o)) {
    throw new CalendarError(
      400,
      "source_required",
      "Add at least one source with a URL before verifying",
    );
  }
  return {
    status: "verified",
    hold_reason: null,
    verified_by: actorId,
    verified_at: now.toISOString(),
  };
}

export function holdPatch(o: OccasionRow, reason: string): StatusPatch {
  if (o.status === "retired")
    throw new CalendarError(409, "retired", "A retired occasion cannot be held");
  const trimmed = reason.trim();
  if (!trimmed) throw new CalendarError(400, "reason_required", "A hold reason is required");
  return {
    status: "held",
    hold_reason: trimmed,
    verified_by: null,
    verified_at: null,
    ...(o.status === "verified" ? { rule_version: o.rule_version + 1 } : {}),
  };
}

export function retirePatch(o: OccasionRow): StatusPatch {
  if (o.status === "retired") throw new CalendarError(409, "retired", "Already retired");
  return { status: "retired", hold_reason: null, verified_by: null, verified_at: null };
}

const sameSet = (a: string[] | null, b: string[] | null) =>
  a === b || (a !== null && b !== null && a.length === b.length && a.every((x) => b.includes(x)));

/** Changing the date or the scope of a verified occasion changes who gets which greeting on which day. */
export function isMaterialChange(
  o: OccasionRow,
  patch: {
    observed_on?: string;
    scope_state_codes?: string[] | null;
    scope_region_ids?: string[] | null;
  },
): boolean {
  return (
    (patch.observed_on !== undefined && patch.observed_on !== o.observed_on) ||
    (patch.scope_state_codes !== undefined &&
      !sameSet(patch.scope_state_codes, o.scope_state_codes)) ||
    (patch.scope_region_ids !== undefined && !sameSet(patch.scope_region_ids, o.scope_region_ids))
  );
}
