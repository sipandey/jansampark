import type { OccasionCandidate } from "./csv";
import { sourcesOf, type OccasionRow, type Source } from "./types";

// Import planning (docs/09, AC4): create/update draft rows; a different date for the same slug and
// year, from any source, puts every affected row on hold so nothing is drafted until a human decides.

export type ImportAction =
  | { type: "insert"; row: ImportRow }
  | { type: "update"; id: string; patch: Partial<ImportRow>; skipDrafts: boolean };

export type ImportRow = Pick<
  OccasionRow,
  | "slug"
  | "category"
  | "name_hi"
  | "name_en"
  | "observed_on"
  | "scope_state_codes"
  | "scope_region_ids"
  | "tone"
  | "status"
  | "hold_reason"
  | "rule_version"
> & { sources: Source[]; caption_facts?: Record<string, string> };

export interface ImportPlan {
  actions: ImportAction[];
  summary: {
    inserted: number;
    updated: number;
    held: number;
    skippedRetired: number;
    unchanged: number;
  };
}

const year = (d: string) => d.slice(0, 4);
const dayDiff = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86400000;
const sameOccurrence = (a: string, b: string) => year(a) === year(b) && dayDiff(a, b) < 180;
/** null scope means everywhere. */
const overlaps = (a: string[] | null, b: string[] | null) =>
  a === null || b === null || a.some((x) => b.includes(x));
const sameSource = (a: Source, b: Source) =>
  a.name === b.name && (a.url ?? null) === (b.url ?? null);

const sortKeys = (o: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(o)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => [k, Array.isArray(v) ? [...v].sort() : v]),
  );
const pick = (row: ImportRow, like: Record<string, unknown>) =>
  Object.fromEntries(Object.keys(like).map((k) => [k, (row as Record<string, unknown>)[k]]));

type Work = {
  id: string | null;
  row: ImportRow;
  wasVerified: boolean;
  dirty: boolean;
  isNew: boolean;
};

export function planImport(
  existing: readonly OccasionRow[],
  candidates: readonly OccasionCandidate[],
): ImportPlan {
  const work: Work[] = existing.map((e) => ({
    id: e.id,
    wasVerified: e.status === "verified",
    dirty: false,
    isNew: false,
    row: {
      slug: e.slug,
      category: e.category,
      name_hi: e.name_hi,
      name_en: e.name_en,
      observed_on: e.observed_on,
      scope_state_codes: e.scope_state_codes,
      scope_region_ids: e.scope_region_ids,
      tone: e.tone,
      status: e.status,
      hold_reason: e.hold_reason,
      rule_version: e.rule_version,
      sources: sourcesOf(e),
      caption_facts: (e.caption_facts ?? {}) as Record<string, string>,
    },
  }));
  let skippedRetired = 0;

  for (const c of candidates) {
    const source: Source = { name: c.source.name, url: c.source.url, observed_on: c.observed_on };
    const exact = work.find((w) => w.row.slug === c.slug && w.row.observed_on === c.observed_on);
    if (exact?.row.status === "retired") {
      skippedRetired++; // a human retired this date; never resurrect it
      continue;
    }
    let target = exact;
    if (target) {
      if (!target.row.sources.some((s) => sameSource(s, source))) {
        target.row.sources = [...target.row.sources, source];
        target.dirty = true;
      }
      if (target.row.status === "draft") {
        const next = {
          category: c.category,
          name_hi: c.name_hi,
          name_en: c.name_en,
          tone: c.tone,
          scope_state_codes: c.scope_state_codes,
          scope_region_ids: c.scope_region_ids,
        };
        if (JSON.stringify(sortKeys(next)) !== JSON.stringify(sortKeys(pick(target.row, next)))) {
          Object.assign(target.row, next);
          target.dirty = true;
        }
        if (
          c.caption_facts &&
          JSON.stringify(sortKeys(c.caption_facts)) !==
            JSON.stringify(sortKeys(target.row.caption_facts ?? {}))
        ) {
          target.row.caption_facts = c.caption_facts;
          target.dirty = true;
        }
        if (c.hold_reason) {
          target.row.status = "held";
          target.row.hold_reason = c.hold_reason;
          target.dirty = true;
        }
      }
    } else {
      target = {
        id: null,
        wasVerified: false,
        dirty: true,
        isNew: true,
        row: {
          slug: c.slug,
          category: c.category,
          name_hi: c.name_hi,
          name_en: c.name_en,
          observed_on: c.observed_on,
          scope_state_codes: c.scope_state_codes,
          scope_region_ids: c.scope_region_ids,
          tone: c.tone,
          status: c.hold_reason ? "held" : "draft",
          hold_reason: c.hold_reason ?? null,
          rule_version: 1,
          sources: [source],
          ...(c.caption_facts ? { caption_facts: c.caption_facts } : {}),
        },
      };
      work.push(target);
    }

    // Conflict: another live row for the same slug, the same occurrence (same year, or for lunar observances that
    // recur within a Gregorian year, within 180 days) and an overlapping scope carries a different date. Two states
    // that observe on different days (D-032) are not a conflict.
    const siblings = work.filter(
      (w) =>
        w.row.slug === c.slug &&
        sameOccurrence(w.row.observed_on, c.observed_on) &&
        overlaps(w.row.scope_state_codes, c.scope_state_codes) &&
        w.row.status !== "retired",
    );
    if (siblings.some((s) => s.row.observed_on !== c.observed_on)) {
      const detail = siblings
        .map(
          (s) =>
            `${s.row.observed_on} (${[...new Set(s.row.sources.map((x) => x.name))].join(", ") || "no source"})`,
        )
        .sort()
        .join(" vs ");
      const reason = `conflicting dates: ${detail}`;
      for (const s of siblings) {
        if (s.row.status === "held" && s.row.hold_reason === reason) continue; // already recorded: idempotent
        if (s.row.status === "verified") s.row.rule_version += 1;
        s.row.status = "held";
        s.row.hold_reason = reason;
        s.dirty = true;
      }
    }
  }

  const actions: ImportAction[] = [];
  const summary = { inserted: 0, updated: 0, held: 0, skippedRetired, unchanged: 0 };
  for (const w of work) {
    if (!w.dirty) continue;
    if (w.isNew) {
      actions.push({ type: "insert", row: w.row });
      summary.inserted++;
    } else {
      const { slug: _s, ...patch } = w.row;
      void _s;
      actions.push({
        type: "update",
        id: w.id!,
        patch,
        skipDrafts: w.wasVerified && w.row.status === "held",
      });
      summary.updated++;
    }
    if (w.row.status === "held") summary.held++;
  }
  summary.unchanged = work.filter((w) => !w.dirty && !w.isNew).length;
  return { actions, summary };
}
