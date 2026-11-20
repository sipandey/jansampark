import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { cache } from "react";
import { getConfig } from "@/lib/config";
import type { Db } from "./service";
import type { Database } from "./types";

function publicKeys() {
  const cfg = getConfig();
  const key = cfg.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!key) throw new Error("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY is not set");
  return { url: cfg.NEXT_PUBLIC_SUPABASE_URL, key };
}

/** Session client backed by the request cookies (browser/PWA callers). RLS applies. */
export async function createCookieClient(): Promise<Db> {
  const { url, key } = publicKeys();
  const store = await cookies();
  return createServerClient<Database>(url, key, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list) store.set(name, value, options);
        } catch {
          // Called from a context that cannot set cookies; refresh happens on the next route handler.
        }
      },
    },
  });
}

/** Client acting as the bearer-token user (API clients, tests). RLS applies. */
export function createBearerClient(authorization: string): Db {
  const { url, key } = publicKeys();
  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: authorization } },
  });
}

/**
 * The signed-in Supabase user, verified once per request (React `cache`): layouts and pages ask for it separately,
 * and each `getUser()` is a network round trip to Supabase Auth.
 */
export const sessionUser = cache(async () => (await createCookieClient()).auth.getUser());
