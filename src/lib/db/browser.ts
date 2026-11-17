"use client";
import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "./types";

// URL and key are passed in by a server component (reads src/lib/config.ts), never from process.env here.
export function createBrowserDb(url: string, key: string) {
  return createBrowserClient<Database>(url, key);
}
