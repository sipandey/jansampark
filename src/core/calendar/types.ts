import { z } from "zod";
import type { Database } from "@/lib/db/types";
import { HttpError } from "@/lib/errors";
import { isIsoDate } from "@/lib/clock";

export type OccasionRow = Database["public"]["Tables"]["occasions"]["Row"];
export type OccasionStatus = Database["public"]["Enums"]["occasion_status"];
export type OccasionCategory = Database["public"]["Enums"]["occasion_category"];

export const CATEGORIES = [
  "festival",
  "national",
  "commemoration",
  "local",
  "condolence",
  "congratulation",
  "vrat", // D-032: tithi observances (Ekadashi, Purnima, Amavasya)
] as const;
export const TONES = ["celebratory", "solemn", "respectful"] as const;

export const isoDate = z.string().refine(isIsoDate, "must be a valid YYYY-MM-DD date");

export const sourceSchema = z.object({
  name: z.string().min(1),
  url: z
    .string()
    .url()
    .regex(/^https?:\/\//)
    .nullish(),
  observed_on: isoDate.nullish(),
  checked_at: z.string().nullish(),
});
export type Source = z.infer<typeof sourceSchema>;

// Empty arrays are rejected: null means "everywhere", [] would silently match nothing.
const scope = z.array(z.string().min(1)).min(1).nullable();

export const occasionInput = z.object({
  slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "lowercase letters, digits and hyphens"),
  category: z.enum(CATEGORIES),
  name_hi: z.string().min(1),
  name_en: z.string().min(1),
  observed_on: isoDate,
  scope_state_codes: scope.default(null),
  scope_region_ids: scope.default(null),
  sources: z.array(sourceSchema).default([]),
  tone: z.enum(TONES).default("celebratory"),
  caption_facts: z.record(z.string(), z.unknown()).default({}),
});
export type OccasionInput = z.infer<typeof occasionInput>;

export const sourcesOf = (row: Pick<OccasionRow, "sources">): Source[] => {
  const parsed = z.array(sourceSchema).safeParse(row.sources);
  return parsed.success ? parsed.data : [];
};

export class CalendarError extends HttpError {
  constructor(status: 400 | 404 | 409, code: string, message?: string) {
    super(status, code, message);
  }
}
