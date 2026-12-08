import { createHash } from "node:crypto";
import { parseTemplate, type TemplateSpec } from "@/core/rendering/spec";

export interface TemplateRow {
  id: string;
  version: number;
  spec: unknown;
  active: boolean;
  background_ai_generated: boolean;
}
export interface OccasionBrief {
  slug: string;
  category: string;
  tone: string;
}
export interface ChosenTemplate {
  id: string;
  version: number;
  spec: TemplateSpec;
  backgroundAiGenerated: boolean;
}

/**
 * Template for an occasion post: must be active and allowed for occasions (recap covers never are),
 * and match by category. A slug match beats a category match; a tone match breaks ties; remaining ties are
 * broken by a stable hash so different occasions and profiles get variety but a rerun picks the same one.
 */
export function chooseTemplate(
  rows: readonly TemplateRow[],
  occasion: OccasionBrief,
  seed: string,
): ChosenTemplate | null {
  const scored: { row: TemplateRow; spec: TemplateSpec; score: number }[] = [];
  for (const row of rows) {
    if (!row.active) continue;
    let spec: TemplateSpec;
    try {
      spec = parseTemplate(row.spec);
    } catch {
      continue; // unparseable specs are never chosen
    }
    if (!spec.kinds.includes("occasion")) continue;
    // An exact slug beats a `*-suffix` pattern (D-032), which beats a category match.
    const slugs = spec.occasionSlugs ?? [];
    const slugMatch = slugs.includes(occasion.slug);
    const patternMatch = slugs.some(
      (p) =>
        p.startsWith("*-") && occasion.slug.endsWith(p.slice(1)) && occasion.slug !== p.slice(2),
    );
    const categoryMatch = spec.categories.includes(
      occasion.category as TemplateSpec["categories"][number],
    );
    if (!slugMatch && !patternMatch && !categoryMatch) continue;
    scored.push({
      row,
      spec,
      score:
        (slugMatch ? 8 : patternMatch ? 4 : 0) +
        (categoryMatch ? 2 : 0) +
        (spec.tone === occasion.tone ? 1 : 0),
    });
  }
  if (!scored.length) return null;
  const best = Math.max(...scored.map((s) => s.score));
  const tied = scored
    .filter((s) => s.score === best)
    .sort((a, b) => a.row.id.localeCompare(b.row.id));
  const pick = tied[createHash("sha256").update(seed).digest().readUInt32BE(0) % tied.length]!;
  return {
    id: pick.row.id,
    version: pick.row.version,
    spec: pick.spec,
    backgroundAiGenerated: pick.row.background_ai_generated,
  };
}
