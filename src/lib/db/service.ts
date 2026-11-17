import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getConfig } from "@/lib/config";
import type { Database } from "./types";

export type Db = SupabaseClient<Database>;

/**
 * Service-role client: bypasses RLS. Only for jobs, webhooks, device links and admin code that has
 * already authorised the caller. Never import from client components.
 */
export function createServiceClient(): Db {
  const cfg = getConfig();
  if (!cfg.SUPABASE_SERVICE_ROLE_KEY) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set");
  return createClient<Database>(cfg.NEXT_PUBLIC_SUPABASE_URL, cfg.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
