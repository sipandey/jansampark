import { AsyncLocalStorage } from "node:async_hooks";
import type { Db } from "@/lib/db/service";

// WhatsApp speaks the profile's language (hi or en). The language rides along the async call chain, so `copy.x` and
// `pick()` resolve it without threading a parameter through every function. No context = Hindi (the default).
export type Lang = "hi" | "en";
const store = new AsyncLocalStorage<Lang>();

export const currentLang = (): Lang => store.getStore() ?? "hi";
export const runWithLang = <T>(lang: Lang, fn: () => T): T => store.run(lang, fn);

/** A value in the active language, falling back to Hindi when the English one is missing. */
export const pick = <T>(hi: T, en: T | null | undefined): T =>
  currentLang() === "en" && en ? en : hi;

/** Hindi (Devanagari) or English (Latin letters) from a message; null when it is only digits or symbols. */
export function detectLang(text: string | null | undefined): Lang | null {
  const t = text ?? "";
  if (/[\u0900-\u097F]/.test(t)) return "hi";
  if (/[A-Za-z]/.test(t)) return "en";
  return null;
}

/**
 * The language the owner is chatting in (D-025): the language of their last message, remembered in the conversation
 * state, else the profile's post language. It is independent of the post language (`profiles.primary_lang`).
 */
export async function profileLang(db: Db, profileId: string | null | undefined): Promise<Lang> {
  if (!profileId) return "hi";
  const { data: p } = await db
    .from("profiles")
    .select("primary_lang, whatsapp_e164")
    .eq("id", profileId)
    .maybeSingle();
  if (p?.whatsapp_e164) {
    const { data: c } = await db
      .from("wa_contacts")
      .select("state_context")
      .eq("e164", p.whatsapp_e164)
      .maybeSingle();
    const l = (c?.state_context as { ui_lang?: string } | null)?.ui_lang;
    if (l === "en" || l === "hi") return l;
  }
  return p?.primary_lang === "en" ? "en" : "hi";
}

/** Run `fn` in the chat language of this profile's owner (jobs that message them). */
export async function withProfileLang<T>(
  db: Db,
  profileId: string | null | undefined,
  fn: () => Promise<T>,
): Promise<T> {
  return runWithLang(await profileLang(db, profileId), fn);
}
