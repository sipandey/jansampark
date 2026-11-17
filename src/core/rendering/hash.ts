import { createHash } from "node:crypto";

/** Bump when renderer output changes for the same inputs, so cached posters are not reused. */
export const RENDERER_VERSION = 1;

export interface RenderInputs {
  templateId: string;
  templateVersion: number;
  photoId: string | null;
  headline: string | null;
  occasionName: string;
  name: string;
  designation: string;
  lang: "hi" | "en";
  aiLabel: boolean;
  /** D-024: generated background in the assets bucket; omitted from the hash when absent (keeps old hashes valid). */
  backgroundPath?: string | null;
}

/**
 * hash(template, version, photo, headline, name, designation, label, ...) (docs/07, FR6).
 * The caption is deliberately NOT an input: caption-only edits never re-render.
 */
export function renderInputsHash(i: RenderInputs): string {
  const canonical = JSON.stringify({
    v: RENDERER_VERSION,
    t: i.templateId,
    tv: i.templateVersion,
    p: i.photoId,
    h: i.headline ?? "",
    o: i.occasionName,
    n: i.name,
    d: i.designation,
    l: i.lang,
    ai: i.aiLabel,
    ...(i.backgroundPath ? { bg: i.backgroundPath } : {}),
  });
  return createHash("sha256").update(canonical).digest("hex");
}
