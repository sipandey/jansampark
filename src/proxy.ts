import { clerkMiddleware } from "@clerk/nextjs/server";
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { BRIDGE_COOKIE, clerkEnabled, PATH_HEADER } from "@/lib/auth/clerk";
import { getConfig } from "@/lib/config";

const SIGNED_IN_AREAS = /^\/(app|console|admin)(\/|$)/;

/**
 * Keeps Supabase sessions alive for server-rendered pages. Access tokens last about an hour; refresh-token rotation
 * means the refreshed cookies MUST be written back, and server components cannot set cookies, so this runs first
 * (CH5: long-lived device sessions, AC5). With Clerk on (D-027), a browser that is signed out of Clerk also loses its
 * Supabase session, so signing out in one place signs out everywhere. Which pages need a sign-in is decided by each
 * page (`ensureBridged`), not here.
 */
async function handle(request: NextRequest, clerkSignedIn: boolean | null): Promise<NextResponse> {
  const path = request.nextUrl.pathname;
  const headers = new Headers(request.headers);
  headers.set(PATH_HEADER, path + request.nextUrl.search);
  const sbCookies = request.cookies.getAll().filter((c) => c.name.startsWith("sb-"));

  if (clerkSignedIn === false && sbCookies.length) {
    // Drop the stale session for this request too, so the page renders as signed out.
    for (const c of sbCookies) request.cookies.delete(c.name);
    request.cookies.delete(BRIDGE_COOKIE);
    headers.set("cookie", request.cookies.toString());
    const res = NextResponse.next({ request: { headers } });
    for (const c of sbCookies) res.cookies.delete(c.name);
    res.cookies.delete(BRIDGE_COOKIE);
    return res;
  }

  const cfg = getConfig();
  if (!sbCookies.length || !SIGNED_IN_AREAS.test(path) || !cfg.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
    return NextResponse.next({ request: { headers } });

  let response = NextResponse.next({ request: { headers } });
  const supabase = createServerClient(
    cfg.NEXT_PUBLIC_SUPABASE_URL,
    cfg.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list) => {
          for (const { name, value } of list) request.cookies.set(name, value);
          response = NextResponse.next({ request: { headers } });
          for (const { name, value, options } of list) response.cookies.set(name, value, options);
        },
      },
    },
  );
  await supabase.auth.getUser();
  response.headers.set("cache-control", "private, no-store");
  return response;
}

export default clerkEnabled()
  ? clerkMiddleware(async (auth, request) => {
      // Webhook, cron and Bearer-token API calls carry no browser session: never touch their cookies.
      // API fetches too: a page without Clerk's browser code can hold an expired Clerk token until the next page
      // load refreshes it, and the Supabase session (RLS) still guards the data. Sign-out applies on the next page.
      const machine =
        request.nextUrl.pathname.startsWith("/api/") || request.headers.has("authorization");
      const { isAuthenticated } = await auth();
      return handle(request, machine ? null : isAuthenticated);
    })
  : (request: NextRequest) => handle(request, null);

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
