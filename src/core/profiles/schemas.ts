import { z } from "zod";

// FR1 onboarding input (docs/04): everything is Zod-validated at the route.

export const ONBOARDING_STEPS = [
  "basics",
  "regions",
  "photos",
  "style",
  "whatsapp",
  "review",
  "done",
] as const;
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

const text = (max = 120) => z.string().trim().min(1).max(max);
const optionalText = (max = 120) => z.string().trim().max(max).nullable().optional();
export const e164 = z
  .string()
  .regex(/^\+[1-9][0-9]{7,14}$/, "use international format, e.g. +919876543210");
const hhmm = z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/, "HH:MM");
const lang = z.enum(["hi", "en"]);
const category = z.enum([
  "festival",
  "national",
  "commemoration",
  "local",
  "condolence",
  "congratulation",
  "vrat",
]);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const profileCreate = z.object({
  orgId: z.string().uuid().optional(),
  name_hi: text(),
  name_en: text(),
  designation_hi: optionalText(),
  designation_en: optionalText(),
  constituency_hi: optionalText(),
  constituency_en: optionalText(),
  primary_lang: lang.default("hi"),
  brief_time: hhmm.default("06:30"),
  region_ids: z.array(z.string().min(1)).default([]),
});
export type ProfileCreate = z.infer<typeof profileCreate>;

export const profilePatch = z
  .object({
    name_hi: text(),
    name_en: text(),
    designation_hi: optionalText(),
    designation_en: optionalText(),
    constituency_hi: optionalText(),
    constituency_en: optionalText(),
    primary_lang: lang,
    caption_langs: z.array(lang).min(1),
    brief_time: hhmm,
    region_ids: z.array(z.string().min(1)).min(1),
    occasion_categories: z.array(category).min(1),
    election_mode_from: date.nullable(),
    election_mode_to: date.nullable(),
    whatsapp_e164: e164.nullable(),
    active: z.boolean(),
    ai_budget_paise: z.number().int().min(0).max(1_000_000),
    /** Furthest step the editor has reached (never moves backwards). */
    step: z.enum(ONBOARDING_STEPS),
  })
  .partial()
  .refine(
    (p) =>
      !(p.election_mode_from && p.election_mode_to) || p.election_mode_from <= p.election_mode_to,
    "election mode end is before its start",
  );
export type ProfilePatch = z.infer<typeof profilePatch>;

export const stepIndex = (s: string) => Math.max(0, ONBOARDING_STEPS.indexOf(s as OnboardingStep));

/** The resumable step only advances (FR1: resumable wizard, editors can go back and edit without losing progress). */
export const advanceStep = (current: string, requested: OnboardingStep): OnboardingStep =>
  stepIndex(requested) > stepIndex(current) ? requested : (current as OnboardingStep);

/** What is still missing before a profile can be marked done. */
export function missingForDone(p: {
  name_hi: string;
  name_en: string;
  region_ids: string[];
  brief_time: string;
  caption_langs: string[];
  primary_lang: string;
}): string[] {
  const missing: string[] = [];
  if (!p.name_hi.trim()) missing.push("name_hi");
  if (!p.name_en.trim()) missing.push("name_en");
  if (!p.region_ids.length) missing.push("region_ids");
  if (!p.brief_time) missing.push("brief_time");
  if (!p.caption_langs.includes(p.primary_lang)) missing.push("caption_langs");
  return missing;
}

export const memberInvite = z.object({
  email: z.string().trim().toLowerCase().email().max(200),
  role: z.enum(["editor", "approver"]),
  canApprove: z.boolean().default(false),
});

export const styleSamples = z.object({
  samples: z.array(z.string().trim().min(10).max(2000)).min(1).max(20),
});
