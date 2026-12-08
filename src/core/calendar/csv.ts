import { z } from "zod";
import { CATEGORIES, TONES, isoDate } from "./types";

// CSV import format (docs/09): slug,category,name_hi,name_en,observed_on,scope_state_codes,scope_region_ids,
// tone,source_name,source_url  — list columns are pipe-separated (UP|DL).

/** Minimal RFC 4180 parser: quoted fields, escaped quotes, CRLF, BOM. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const src = text.replace(/^﻿/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      if (row.some((f) => f.trim() !== "")) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((f) => f.trim() !== "")) rows.push(row);
  return rows;
}

const list = (v: string) => {
  const items = v
    .split("|")
    .map((s) => s.trim())
    .filter(Boolean);
  return items.length ? items : null;
};

const rowSchema = z.object({
  slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
  category: z.enum(CATEGORIES),
  name_hi: z.string().min(1),
  name_en: z.string().min(1),
  observed_on: isoDate,
  scope_state_codes: z.string().transform(list),
  scope_region_ids: z.string().transform(list),
  tone: z
    .string()
    .transform((v) => v.trim() || "celebratory")
    .pipe(z.enum(TONES)),
  source_name: z.string().min(1, "source_name is required"),
  source_url: z
    .string()
    .url("source_url must be a URL")
    .regex(/^https?:\/\//, "source_url must be http(s)"),
});

export interface OccasionCandidate {
  slug: string;
  category: (typeof CATEGORIES)[number];
  name_hi: string;
  name_en: string;
  observed_on: string;
  scope_state_codes: string[] | null;
  scope_region_ids: string[] | null;
  tone: (typeof TONES)[number];
  source: { name: string; url: string | null };
  /** D-032: a computed day that traditions disagree on enters held with this reason. */
  hold_reason?: string | null;
  /** D-032: verified-to-be facts the AI may use (set on new and draft rows only). */
  caption_facts?: Record<string, string>;
}

export interface ParsedCsv {
  candidates: OccasionCandidate[];
  errors: { line: number; message: string }[];
}

const HEADER = [
  "slug",
  "category",
  "name_hi",
  "name_en",
  "observed_on",
  "scope_state_codes",
  "scope_region_ids",
  "tone",
  "source_name",
  "source_url",
];

export function parseOccasionCsv(text: string): ParsedCsv {
  const rows = parseCsv(text);
  const [header, ...body] = rows;
  const errors: ParsedCsv["errors"] = [];
  if (!header || HEADER.some((h, i) => header[i]?.trim() !== h)) {
    return {
      candidates: [],
      errors: [{ line: 1, message: `header must be: ${HEADER.join(",")}` }],
    };
  }
  const candidates: OccasionCandidate[] = [];
  body.forEach((cols, idx) => {
    const line = idx + 2;
    const rec = Object.fromEntries(HEADER.map((h, i) => [h, (cols[i] ?? "").trim()]));
    const parsed = rowSchema.safeParse(rec);
    if (!parsed.success) {
      errors.push({
        line,
        message: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "),
      });
      return;
    }
    const { source_name, source_url, ...rest } = parsed.data;
    candidates.push({ ...rest, source: { name: source_name, url: source_url } });
  });
  return { candidates, errors };
}
