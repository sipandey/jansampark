import type { Db } from "@/lib/db/service";
import type { Json } from "@/lib/db/types";
import { systemClock, type Clock } from "@/lib/clock";
import { parseOccasionCsv, type OccasionCandidate } from "./csv";
import { planImport, type ImportPlan } from "./import";
import { holdPatch, isMaterialChange, retirePatch, verifyPatch } from "./status";
import {
  CalendarError,
  occasionInput,
  sourcesOf,
  type OccasionInput,
  type OccasionRow,
} from "./types";
import { scopeMatches } from "./match";

export async function getOccasion(db: Db, id: string): Promise<OccasionRow> {
  const { data } = await db.from("occasions").select("*").eq("id", id).maybeSingle();
  if (!data) throw new CalendarError(404, "not_found", "Occasion not found");
  return data;
}

export async function listOccasions(
  db: Db,
  q: {
    from?: string;
    to?: string;
    status?: OccasionRow["status"];
    regionId?: string;
    stateCode?: string;
  },
): Promise<OccasionRow[]> {
  let query = db.from("occasions").select("*").order("observed_on").order("slug").limit(1000);
  if (q.from) query = query.gte("observed_on", q.from);
  if (q.to) query = query.lte("observed_on", q.to);
  if (q.status) query = query.eq("status", q.status);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  const rows = data ?? [];
  if (!q.regionId) return rows;
  const state = q.stateCode ?? /^IN-([A-Z]{2})-/.exec(q.regionId)?.[1] ?? "";
  return rows.filter((o) =>
    scopeMatches(o, { region_ids: [q.regionId!], state_codes: [state], occasion_categories: [] }),
  );
}

export async function createOccasion(db: Db, input: OccasionInput): Promise<OccasionRow> {
  const { data, error } = await db
    .from("occasions")
    .insert({
      ...input,
      sources: input.sources as NonNullable<Json>,
      caption_facts: input.caption_facts as NonNullable<Json>,
      status: "draft",
    })
    .select("*")
    .single();
  if (error?.code === "23505")
    throw new CalendarError(409, "duplicate", "That occasion already exists for this date");
  if (error || !data) throw new Error(error?.message ?? "insert failed");
  return data;
}

/** Marks unshared drafts of an occasion `skipped` and notes why (docs/09). M4 must revive these on re-verify. */
export async function skipDraftsForOccasion(
  db: Db,
  occasionId: string,
  reason: string,
): Promise<number> {
  const { data: posts } = await db
    .from("posts")
    .select("id, current_revision_id")
    .eq("occasion_id", occasionId)
    .in("status", ["draft", "approved"]);
  if (!posts?.length) return 0;
  const { error } = await db
    .from("posts")
    .update({ status: "skipped" })
    .in(
      "id",
      posts.map((p) => p.id),
    );
  if (error) throw new Error(error.message);
  const events = posts
    .filter((p) => p.current_revision_id)
    .map((p) => ({
      revision_id: p.current_revision_id!,
      event: "skipped_occasion_changed",
      details: { reason },
    }));
  if (events.length) await db.from("compliance_events").insert(events);
  return posts.length;
}

async function liveSiblings(db: Db, o: OccasionRow): Promise<OccasionRow[]> {
  const y = o.observed_on.slice(0, 4);
  const { data } = await db
    .from("occasions")
    .select("*")
    .eq("slug", o.slug)
    .gte("observed_on", `${y}-01-01`)
    .lte("observed_on", `${y}-12-31`)
    .neq("status", "retired")
    .neq("id", o.id);
  return (data ?? []).filter((s) => s.observed_on !== o.observed_on);
}

async function save(db: Db, o: OccasionRow, patch: Partial<OccasionRow>): Promise<OccasionRow> {
  // Compare-and-set on status so two reviewers cannot silently overwrite each other.
  const { data, error } = await db
    .from("occasions")
    .update(patch)
    .eq("id", o.id)
    .eq("status", o.status)
    .select("*")
    .maybeSingle();
  if (error?.code === "23505")
    throw new CalendarError(409, "duplicate", "That occasion already exists for this date");
  if (error) throw new Error(error.message);
  if (!data) throw new CalendarError(409, "stale", "The occasion changed; reload and retry");
  return data;
}

export async function verifyOccasion(
  db: Db,
  id: string,
  actorId: string,
  clock: Clock = systemClock,
): Promise<OccasionRow> {
  const o = await getOccasion(db, id);
  const patch = verifyPatch(o, actorId, clock());
  const conflicts = await liveSiblings(db, o);
  if (conflicts.length) {
    throw new CalendarError(
      409,
      "date_conflict",
      `Another live entry has a different date (${conflicts.map((c) => c.observed_on).join(", ")}). Retire the wrong one first.`,
    );
  }
  return save(db, o, patch);
}

export async function holdOccasion(db: Db, id: string, reason: string): Promise<OccasionRow> {
  const o = await getOccasion(db, id);
  const patch = holdPatch(o, reason);
  const saved = await save(db, o, patch);
  await skipDraftsForOccasion(db, id, `occasion held: ${patch.hold_reason}`);
  return saved;
}

export async function retireOccasion(db: Db, id: string): Promise<OccasionRow> {
  const o = await getOccasion(db, id);
  const saved = await save(db, o, retirePatch(o));
  await skipDraftsForOccasion(db, id, "occasion retired");
  return saved;
}

export type OccasionPatch = Partial<
  Pick<
    OccasionInput,
    | "name_hi"
    | "name_en"
    | "observed_on"
    | "scope_state_codes"
    | "scope_region_ids"
    | "sources"
    | "tone"
    | "category"
    | "caption_facts"
  >
>;

/** Editing the date or scope of a verified occasion puts it back on hold and bumps rule_version (docs/09). */
export async function updateOccasion(
  db: Db,
  id: string,
  input: OccasionPatch,
): Promise<OccasionRow> {
  const o = await getOccasion(db, id);
  if (o.status === "retired")
    throw new CalendarError(409, "retired", "A retired occasion cannot be edited");
  const { sources, caption_facts, ...rest } = input;
  const patch: Partial<OccasionRow> = { ...rest };
  if (sources) patch.sources = sources as NonNullable<Json>;
  if (caption_facts) patch.caption_facts = caption_facts as NonNullable<Json>;

  const material = o.status === "verified" && isMaterialChange(o, rest);
  if (material) {
    Object.assign(patch, {
      status: "held",
      hold_reason: "date or scope changed after verification; re-verify",
      verified_by: null,
      verified_at: null,
      rule_version: o.rule_version + 1,
    });
  }
  const saved = await save(db, o, patch);
  if (material) await skipDraftsForOccasion(db, id, "occasion date or scope changed");
  return saved;
}

export async function applyImportPlan(db: Db, plan: ImportPlan): Promise<void> {
  for (const a of plan.actions) {
    if (a.type === "insert") {
      const { sources, ...row } = a.row;
      const { error } = await db
        .from("occasions")
        .insert({ ...row, sources: sources as NonNullable<Json> });
      if (error) throw new Error(`insert ${row.slug} ${row.observed_on}: ${error.message}`);
    } else {
      const { sources, ...rest } = a.patch;
      const patch = {
        ...rest,
        ...(sources ? { sources: sources as NonNullable<Json> } : {}),
        // held rows must not keep a verification stamp
        ...(rest.status === "held" ? { verified_by: null, verified_at: null } : {}),
      };
      const { error } = await db.from("occasions").update(patch).eq("id", a.id);
      if (error) throw new Error(`update ${a.id}: ${error.message}`);
      if (a.skipDrafts) await skipDraftsForOccasion(db, a.id, "occasion date conflict from import");
    }
  }
}

/** CSV or candidate import: plan against what exists, then apply. Safe to re-run (idempotent). */
export async function importCandidates(
  db: Db,
  candidates: OccasionCandidate[],
  opts: { dryRun?: boolean } = {},
): Promise<ImportPlan> {
  const slugs = [...new Set(candidates.map((c) => c.slug))];
  const existing: OccasionRow[] = [];
  for (let i = 0; i < slugs.length; i += 100) {
    const { data } = await db
      .from("occasions")
      .select("*")
      .in("slug", slugs.slice(i, i + 100));
    existing.push(...(data ?? []));
  }
  const plan = planImport(existing, candidates);
  if (!opts.dryRun) await applyImportPlan(db, plan);
  return plan;
}

export async function importCsv(db: Db, text: string, opts: { dryRun?: boolean } = {}) {
  const { candidates, errors } = parseOccasionCsv(text);
  if (errors.length) return { errors, plan: null };
  return { errors, plan: await importCandidates(db, candidates, opts) };
}

export { occasionInput, sourcesOf };
