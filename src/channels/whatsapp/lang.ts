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

export async function profileLang(db: Db, profileId: string | null | undefined): Promise<Lang> {
  if (!profileId) return "hi";
  const { data } = await db
    .from("profiles")
    .select("primary_lang")
    .eq("id", profileId)
    .maybeSingle();
  return data?.primary_lang === "en" ? "en" : "hi";
}

/** Run `fn` in the language of this profile (jobs that message the owner). */
export async function withProfileLang<T>(
  db: Db,
  profileId: string | null | undefined,
  fn: () => Promise<T>,
): Promise<T> {
  return runWithLang(await profileLang(db, profileId), fn);
}
