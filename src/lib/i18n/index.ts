import hi from "./hi.json";
import en from "./en.json";

export const LOCALES = ["hi", "en"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "hi";
export const LOCALE_COOKIE = "js_lang";

export type MessageKey = keyof typeof hi;
const dictionaries: Record<Locale, Record<MessageKey, string>> = { hi, en };

export const isLocale = (v: unknown): v is Locale => v === "hi" || v === "en";

/** All UI copy goes through here; never hard-code strings in components (docs/08). `{n}`-style vars are filled in. */
export function t(
  key: MessageKey,
  locale: Locale = DEFAULT_LOCALE,
  vars?: Record<string, string | number>,
): string {
  const raw = dictionaries[locale][key] ?? dictionaries[DEFAULT_LOCALE][key] ?? key;
  return vars
    ? raw.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m))
    : raw;
}
