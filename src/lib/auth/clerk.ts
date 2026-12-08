import { auth } from "@clerk/nextjs/server";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";

// D-027: Clerk signs people in; the app keeps working on a Supabase session for the same person (RLS, audit rows).
// The bridge (/auth/bridge) links the two and sets `js_clerk` to the Clerk user it bridged, so a page can tell whether
// the Supabase session belongs to the person Clerk says is signed in.

/**
 * D-036: local only. `DEV_SKIP_CLERK=1` under `pnpm dev` turns Clerk off, so the app runs on Supabase sessions alone and
 * a device link (`pnpm dev:link`) signs you in as that profile, still under RLS. Ignored by production builds
 * (`NODE_ENV` is "production" in `next build`/`next start`), on Vercel (any `VERCEL_ENV`) and in tests.
 */
export const devSkipClerk = () =>
  process.env.DEV_SKIP_CLERK === "1" &&
  process.env.NODE_ENV === "development" &&
  !process.env.VERCEL_ENV;

/** Clerk is on when both keys are configured. Without them (local tests) the app runs on Supabase sessions alone. */
export const clerkEnabled = () =>
  !devSkipClerk() &&
  Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY);

export const BRIDGE_COOKIE = "js_clerk";
export const PATH_HEADER = "x-js-path";

/** Only same-site relative paths are followed after sign-in. */
export function safeNext(next: string | null | undefined, fallback = "/app"): string {
  return next && /^\/(?!\/)[\w\-./?=&%]*$/.test(next) ? next : fallback;
}

/**
 * Page guard for the signed-in areas (owner app, console, admin): every page calls it through its loader.
 * Signed out of Clerk -> Clerk sign-in, then back here. Signed in, but no Supabase session for this Clerk user yet ->
 * the bridge, then back here. Does nothing when Clerk is not configured.
 */
export async function ensureBridged(hasSupabaseUser: boolean): Promise<void> {
  if (!clerkEnabled()) return;
  const here = safeNext((await headers()).get(PATH_HEADER), "/app");
  const { isAuthenticated, userId, redirectToSignIn } = await auth();
  if (!isAuthenticated) redirectToSignIn({ returnBackUrl: here });
  const bridged = (await cookies()).get(BRIDGE_COOKIE)?.value;
  if (!hasSupabaseUser || bridged !== userId)
    redirect(`/auth/bridge?next=${encodeURIComponent(here)}`);
}
