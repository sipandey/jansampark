import type { OccasionRow } from "@/core/calendar/types";

let n = 0;
export function occasion(over: Partial<OccasionRow> = {}): OccasionRow {
  n++;
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    slug: `occ-${n}`,
    category: "festival",
    name_hi: "अवसर",
    name_en: "Occasion",
    observed_on: "2026-11-17",
    scope_state_codes: null,
    scope_region_ids: null,
    sources: [{ name: "Source A", url: "https://example.org/a" }],
    status: "verified",
    hold_reason: null,
    verified_by: "00000000-0000-4000-8000-0000000000aa",
    verified_at: "2026-11-01T00:00:00Z",
    rule_version: 1,
    tone: "celebratory",
    caption_facts: {},
    created_at: "2026-11-01T00:00:00Z",
    ...over,
  };
}
