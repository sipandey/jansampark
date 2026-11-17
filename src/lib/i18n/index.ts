import hi from "./hi.json";
import en from "./en.json";

export const LOCALES = ["hi", "en"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "hi";

export type MessageKey = keyof typeof hi;
const dictionaries: Record<Locale, Record<MessageKey, string>> = { hi, en };

/** All UI copy goes through here; never hard-code strings in components (docs/08). */
export function t(key: MessageKey, locale: Locale = DEFAULT_LOCALE): string {
  return dictionaries[locale][key] ?? dictionaries[DEFAULT_LOCALE][key] ?? key;
}
