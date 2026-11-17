import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { ASSETS_DIR } from "@/core/rendering/fonts";

// Reviewed template captions (docs/06): assets/templates/captions/{occasion_slug|category}.{lang}.json.
// 👤 Wording needs a human review (docs/progress.md). The AI only rewrites these, never invents facts.

export const PLACEHOLDERS = ["name", "designation", "constituency", "occasion"] as const;

export const captionFileSchema = z.object({
  variants: z
    .array(
      z.object({
        id: z.string().min(1),
        headline: z
          .string()
          .min(1)
          .refine((h) => [...h].length <= 40, "headline must be at most 40 characters"),
        caption: z.string().min(1).max(600),
      }),
    )
    .min(3)
    .max(5),
});
export type CaptionVariant = z.infer<typeof captionFileSchema>["variants"][number];

export interface CaptionSet {
  key: string; // the file stem actually used: occasion slug, or category
  source: "occasion" | "category";
  variants: CaptionVariant[];
}

export function loadCaptionSet(
  slug: string,
  category: string,
  lang: "hi" | "en",
  assetsDir: string = ASSETS_DIR,
): CaptionSet {
  for (const [key, source] of [
    [slug, "occasion"],
    [category, "category"],
  ] as const) {
    try {
      const raw = readFileSync(
        path.join(assetsDir, "templates", "captions", `${key}.${lang}.json`),
        "utf8",
      );
      return { key, source, variants: captionFileSchema.parse(JSON.parse(raw)).variants };
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    }
  }
  throw new Error(`no caption file for ${slug}/${category}.${lang}`);
}

const hashInt = (seed: string) => createHash("sha256").update(seed).digest().readUInt32BE(0);

/** A variant this profile has not used for the same occasion in the last 3 years; deterministic per seed. */
export function chooseVariant(
  variants: readonly CaptionVariant[],
  usedIds: ReadonlySet<string>,
  seed: string,
): CaptionVariant {
  const fresh = variants.filter((v) => !usedIds.has(v.id));
  const pool = fresh.length ? fresh : variants; // all used: start over rather than fail
  return pool[hashInt(seed) % pool.length]!;
}

export function fillTemplate(
  text: string,
  values: Partial<Record<(typeof PLACEHOLDERS)[number], string>>,
): string {
  return text
    .replace(
      /\{(name|designation|constituency|occasion)\}/g,
      (_m, k: (typeof PLACEHOLDERS)[number]) => (values[k] ?? "").trim(),
    )
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\s+([,.।])/g, "$1");
}
