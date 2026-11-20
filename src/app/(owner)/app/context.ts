import { cookies } from "next/headers";
import { cache } from "react";
import { createCookieClient, sessionUser } from "@/lib/db/server";
import type { Database } from "@/lib/db/types";
import { getLocale } from "@/lib/i18n/server";
import { ensureBridged } from "@/lib/auth/clerk";

type ProfileRow = Pick<
  Database["public"]["Tables"]["profiles"]["Row"],
  | "id"
  | "name_hi"
  | "name_en"
  | "designation_hi"
  | "designation_en"
  | "constituency_hi"
  | "constituency_en"
  | "brief_time"
  | "primary_lang"
>;

export const PROFILE_COOKIE = "js_profile";

/**
 * Session + profile for owner screens, once per request (React `cache`: the layout and the page share it). Everything is read through the caller's RLS-scoped client, so a profile
 * the user cannot access simply does not exist here (AC1). Returns null when nobody is signed in.
 */
export const loadOwnerContext = cache(async function loadOwnerContext() {
  const db = await createCookieClient();
  const { data } = await sessionUser();
  await ensureBridged(Boolean(data.user)); // D-027: Clerk sign-in, then a Supabase session for the same person
  if (!data.user) return null;
  const locale = await getLocale();
  const { data: mine } = await db.rpc("my_profiles");
  const profiles = mine ?? [];
  const wanted = (await cookies()).get(PROFILE_COOKIE)?.value;
  const chosen = profiles.find((p) => p.id === wanted) ?? profiles[0] ?? null;
  let profile: ProfileRow | null = null;
  if (chosen) {
    const { data: row } = await db
      .from("profiles")
      .select(
        "id, name_hi, name_en, designation_hi, designation_en, constituency_hi, constituency_en, brief_time, primary_lang",
      )
      .eq("id", chosen.id)
      .single();
    profile = row;
  }
  return { db, user: data.user, locale, profiles, profile };
});
