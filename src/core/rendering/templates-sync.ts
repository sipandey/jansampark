import type { Db } from "@/lib/db/service";
import type { Json } from "@/lib/db/types";
import { formatsOf, parseTemplate, type TemplateSpec } from "./spec";

// `pnpm templates:sync`: mirror assets/templates/*.json into the templates table (docs/10 M3).
// Rule: any spec change needs a version bump, so old revisions keep pointing at a known template version.

type Row = { id: string; version: number; spec: unknown };

const canonical = (v: unknown): string =>
  JSON.stringify(v, (_k, val) =>
    val && typeof val === "object" && !Array.isArray(val)
      ? Object.fromEntries(
          Object.entries(val as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)),
        )
      : val,
  );

function normalised(spec: unknown): string | null {
  try {
    return canonical(parseTemplate(spec));
  } catch {
    return null; // stored spec no longer parses: counts as different
  }
}

export type SyncAction =
  | { type: "insert"; template: TemplateSpec }
  | { type: "update"; template: TemplateSpec }
  | { type: "unchanged"; id: string }
  | { type: "error"; id: string; message: string };

export function planTemplateSync(
  existing: readonly Row[],
  templates: readonly TemplateSpec[],
): SyncAction[] {
  const byId = new Map(existing.map((r) => [r.id, r]));
  return templates.map((t): SyncAction => {
    const row = byId.get(t.id);
    if (!row) return { type: "insert", template: t };
    if (normalised(row.spec) === canonical(t) && row.version === t.version)
      return { type: "unchanged", id: t.id };
    if (t.version <= row.version) {
      return {
        type: "error",
        id: t.id,
        message: `spec changed but version is ${t.version} (database has ${row.version}); bump "version"`,
      };
    }
    return { type: "update", template: t };
  });
}

const toRow = (t: TemplateSpec) => ({
  id: t.id,
  version: t.version,
  categories: t.categories,
  occasion_slugs: t.occasionSlugs ?? null,
  tone: t.tone,
  formats: formatsOf(t),
  spec: t as unknown as NonNullable<Json>,
  background_ai_generated: t.backgroundAiGenerated,
  active: true,
});

export async function syncTemplates(
  db: Db,
  templates: readonly TemplateSpec[],
): Promise<SyncAction[]> {
  const { data } = await db
    .from("templates")
    .select("id, version, spec")
    .in(
      "id",
      templates.map((t) => t.id),
    );
  const actions = planTemplateSync(data ?? [], templates);
  if (actions.some((a) => a.type === "error")) return actions; // all-or-nothing
  for (const a of actions) {
    if (a.type === "insert" || a.type === "update") {
      const { error } = await db.from("templates").upsert(toRow(a.template));
      if (error) throw new Error(`${a.template.id}: ${error.message}`);
    }
  }
  return actions;
}
