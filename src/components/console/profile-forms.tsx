"use client";
import { ct } from "@/lib/i18n/console";
import { cn } from "@/lib/utils";
import { Field, field } from "./ui";

export interface BasicsValue {
  name_hi: string;
  name_en: string;
  designation_hi: string;
  designation_en: string;
  constituency_hi: string;
  constituency_en: string;
  primary_lang: "hi" | "en";
  brief_time: string;
}
export interface RegionsValue {
  region_ids: string[];
  occasion_categories: string[];
  election_mode_from: string;
  election_mode_to: string;
}
export interface RegionOption {
  id: string;
  name_en: string;
  name_hi: string;
  state_code: string;
}

export const CATEGORIES = [
  "festival",
  "national",
  "commemoration",
  "local",
  "condolence",
  "congratulation",
  "vrat",
] as const;

/** Basics (wireframe 15): names in both scripts, designation, constituency, primary language, brief time. */
export function BasicsFields({
  value,
  onChange,
}: {
  value: BasicsValue;
  onChange: (v: BasicsValue) => void;
}) {
  const set = <K extends keyof BasicsValue>(k: K, v: BasicsValue[K]) =>
    onChange({ ...value, [k]: v });
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <Field label={ct("field.nameHi")}>
        <input
          className={field}
          lang="hi"
          required
          value={value.name_hi}
          onChange={(e) => set("name_hi", e.target.value)}
          data-testid="name-hi"
        />
      </Field>
      <Field label={ct("field.nameEn")}>
        <input
          className={field}
          required
          value={value.name_en}
          onChange={(e) => set("name_en", e.target.value)}
          data-testid="name-en"
        />
      </Field>
      <Field label={ct("field.designationHi")}>
        <input
          className={field}
          lang="hi"
          value={value.designation_hi}
          onChange={(e) => set("designation_hi", e.target.value)}
        />
      </Field>
      <Field label={ct("field.designation")}>
        <input
          className={field}
          value={value.designation_en}
          onChange={(e) => set("designation_en", e.target.value)}
          data-testid="designation-en"
        />
      </Field>
      <Field label={ct("field.constituencyHi")}>
        <input
          className={field}
          lang="hi"
          value={value.constituency_hi}
          onChange={(e) => set("constituency_hi", e.target.value)}
        />
      </Field>
      <Field label={ct("field.constituency")}>
        <input
          className={field}
          value={value.constituency_en}
          onChange={(e) => set("constituency_en", e.target.value)}
          data-testid="constituency-en"
        />
      </Field>
      <Field label={ct("field.language")}>
        <select
          className={field}
          value={value.primary_lang}
          onChange={(e) => set("primary_lang", e.target.value as "hi" | "en")}
          data-testid="primary-lang"
        >
          <option value="hi">{ct("field.hindi")}</option>
          <option value="en">{ct("field.english")}</option>
        </select>
      </Field>
      <Field label={ct("field.briefTime")}>
        <input
          className={field}
          type="time"
          required
          value={value.brief_time}
          onChange={(e) => set("brief_time", e.target.value)}
          data-testid="brief-time"
        />
      </Field>
    </div>
  );
}

/** Region & calendar: which districts drive the calendar, which occasion categories are on, optional election mode. */
export function RegionsFields({
  value,
  regions,
  onChange,
}: {
  value: RegionsValue;
  regions: RegionOption[];
  onChange: (v: RegionsValue) => void;
}) {
  const toggle = (list: string[], item: string) =>
    list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
  const chip = (on: boolean) =>
    cn(
      "min-h-12 rounded-full border px-4 text-base",
      on ? "border-[var(--accent)] bg-[var(--accent)] text-white" : "border-neutral-400 bg-white",
    );
  return (
    <div className="flex flex-col gap-6">
      <fieldset>
        <legend className="mb-2 text-sm font-semibold">{ct("field.regions")}</legend>
        <div className="flex flex-wrap gap-2" data-testid="regions">
          {regions.map((r) => (
            <button
              type="button"
              key={r.id}
              aria-pressed={value.region_ids.includes(r.id)}
              className={chip(value.region_ids.includes(r.id))}
              onClick={() => onChange({ ...value, region_ids: toggle(value.region_ids, r.id) })}
            >
              {r.name_en} ({r.state_code})
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-2 text-sm font-semibold">{ct("field.categories")}</legend>
        <div className="flex flex-wrap gap-2">
          {CATEGORIES.map((c) => (
            <button
              type="button"
              key={c}
              aria-pressed={value.occasion_categories.includes(c)}
              className={chip(value.occasion_categories.includes(c))}
              onClick={() =>
                onChange({ ...value, occasion_categories: toggle(value.occasion_categories, c) })
              }
            >
              {c}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={ct("field.electionFrom")}>
          <input
            className={field}
            type="date"
            value={value.election_mode_from}
            onChange={(e) => onChange({ ...value, election_mode_from: e.target.value })}
          />
        </Field>
        <Field label={ct("field.electionTo")}>
          <input
            className={field}
            type="date"
            value={value.election_mode_to}
            onChange={(e) => onChange({ ...value, election_mode_to: e.target.value })}
          />
        </Field>
      </div>
    </div>
  );
}
