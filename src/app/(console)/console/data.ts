import { getConfig } from "@/lib/config";
import { createServiceClient } from "@/lib/db/service";
import type { RegionOption } from "@/components/console/profile-forms";

/** Public Supabase settings for browser uploads (never the secret key). */
export function publicSupabase() {
  const cfg = getConfig();
  return { url: cfg.NEXT_PUBLIC_SUPABASE_URL, key: cfg.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "" };
}

export async function loadRegions(): Promise<RegionOption[]> {
  const { data } = await createServiceClient()
    .from("regions")
    .select("id, name_en, name_hi, state_code")
    .order("name_en");
  return data ?? [];
}
